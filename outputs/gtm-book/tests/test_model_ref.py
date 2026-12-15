"""Tests for the plain-Python reference model. Expected values are hand arithmetic, never model helpers."""
import math

import pytest

from build.inputs import inputs_dict, load_inputs
from build.model_ref import (
    breakeven_subs, compute, compute_case, cost_per_answer, delay, payback_factor, payout_lag_months, sg_tax_sgd, store_price,
    sustained_month, tax_by_year, trace,
)

ISO = ["id", "pk", "bd", "eg", "tr", "my", "sa", "ae", "ng", "gb", "us", "de", "fr", "ca", "sg"]
LEVELS = ["lean", "base", "push"]


@pytest.fixture(scope="module")
def inp():
    return inputs_dict()


@pytest.fixture(scope="module")
def out(inp):
    return compute(inp)


def test_cost_answer_sonnet55_formula():
    got = cost_per_answer(in_tok=7400, out_tok=800, cache_tok=1500, tf=1.3, think=150,
                          p_in=2, p_out=10, p_cache=0.1, non_english_share=0, keyword_call_cost=0.0005)
    want = ((7400 * 1.3 - 1500 * 1.3) * 2 + 1500 * 1.3 * 0.1 + (800 * 1.3 + 150) * 10) / 1e6
    assert abs(got - want) < 1e-9


def test_price_rounds_up_to_99():
    # unrounded: 1/0.7 / (0.85/1.09) = 1.8323...
    assert store_price(1.00, 0.30, 0.15, 0.09) == 1.99
    assert store_price(1.00, 0.30, 0.15, 0.0) == 1.99   # 1.6807 -> 1.99
    assert store_price(2.00 * 0.7 * 0.85, 0.30, 0.15, 0.0) == 2.99  # exactly 2.00 -> next x.99 is 2.99


def _fee(inp):
    """Share of the ex-VAT price lost to the store, RevenueCat, refunds and payout FX."""
    return 1 - (1 - 0.035) * ((1 - 0.15) * (1 - 0.01) - 0.01)


def _band_vat(inp, band):
    num = sum(inp[f"muslim_pop_m_{c}"] * (inp[f"vat_rate_{c}"] if inp[f"store_collects_vat_{c}"] else 0)
              for c in ISO if inp[f"band_{c}"] == band)
    den = sum(inp[f"muslim_pop_m_{c}"] for c in ISO if inp[f"band_{c}"] == band)
    return num / den


def test_price_never_below_cost_after_fees(inp, out):
    # Ruling 1: net of VAT and fees, every monthly price reaches the target margin.
    fee = _fee(inp)
    m = inp["target_margin"]
    for band in ["hi", "mid", "low"]:
        vat = _band_vat(inp, band)
        for tier in ["plus", "premium"]:
            cost = out[f"cost_{tier}_sub_m"]
            p_m = out[f"price_{tier}_m_{band}"]
            assert p_m / (1 + vat) * (1 - fee) >= cost / (1 - m), (tier, band)
            # annual plan: 12 months of service for annual_months_charged months of price -> covers cost,
            # but at a margin below target (reported as a concern); it must never lose money.
            p_y = out[f"price_{tier}_y_{band}"]
            assert p_y / (1 + vat) * (1 - fee) >= 12 * cost, (tier, band)


def test_annual_price_rule(out, inp):
    for band in ["hi", "mid", "low"]:
        for tier in ["plus", "premium"]:
            raw = out[f"price_{tier}_m_{band}"] * inp["annual_months_charged"]
            want = math.ceil(round(raw, 6) + 0.01) - 0.01
            assert out[f"price_{tier}_y_{band}"] == pytest.approx(want, abs=1e-9)


def test_payout_lag_delays_cash():
    assert payout_lag_months(60) == 2
    assert payout_lag_months(45) == 2   # Excel ROUND(1.5) = 2
    assert payout_lag_months(15) == 1   # Excel ROUND(0.5) = 1 (not banker's 0)
    sale = [0.0] * 14
    sale[2] = 100.0                      # index 2 = M1
    cash = delay(sale, payout_lag_months(60))
    assert cash[2] == 0 and cash[3] == 0  # none in M1, M2
    assert cash[4] == 100.0               # M3
    assert sum(cash) == 100.0


def test_peak_cash_includes_prelaunch(inp):
    zero = dict(inp, free_to_paid_conv=0)
    o = compute(zero)
    assert all(r == 0 for r in o["series_revenue_base"])
    assert o["peak_cash_base"] == pytest.approx(sum(o["series_costs_base"]), rel=1e-12)
    # one-offs land at M-1
    t = trace(zero)
    assert t["base"]["costs"][0] >= 99 + 25 + inp["legal_setup_usd"]


def test_cap_sensitivity_exceeds_average(out):
    assert out["cost_plus_sub_at_cap_m"] > out["cost_plus_sub_m"]


def test_startup_exemption_tiers(inp):
    ch = 150_000
    c1, p1 = inp["startup_exemption_tier1_cap_sgd"], inp["startup_exemption_tier1_pct"]
    c2, p2 = inp["startup_exemption_tier2_cap_sgd"], inp["startup_exemption_tier2_pct"]
    exempt = p1 * min(ch, c1) + p2 * min(max(ch - c1, 0), c2)
    want = inp["cit_rate"] * (ch - exempt)
    assert sg_tax_sgd(ch, inp, ya_index=1) == pytest.approx(want)
    # year 4+ uses the partial exemption
    q1, r1 = inp["partial_exemption_tier1_cap_sgd"], inp["partial_exemption_tier1_pct"]
    q2, r2 = inp["partial_exemption_tier2_cap_sgd"], inp["partial_exemption_tier2_pct"]
    exempt4 = r1 * min(ch, q1) + r2 * min(max(ch - q1, 0), q2)
    assert sg_tax_sgd(ch, inp, ya_index=4) == pytest.approx(inp["cit_rate"] * (ch - exempt4))
    assert sg_tax_sgd(-5, inp, ya_index=1) == 0


def test_tax_by_financial_year(inp):
    # Ruling 6: FY2026 = index 0, FY2027 = index 1..12 with FY2026 loss carried forward,
    # index 13 at FY2027's effective rate.
    profit = [-1000.0] + [1000.0] * 12 + [500.0]
    t = tax_by_year(profit, inp)
    assert t["tax_fy2026"] == 0
    ch_sgd = (12000 - 1000) * inp["usd_sgd"]          # 14,236 SGD, inside tier 1
    tax27_sgd = inp["cit_rate"] * (ch_sgd - inp["startup_exemption_tier1_pct"] * ch_sgd)
    tax27 = tax27_sgd / inp["usd_sgd"]
    assert t["tax_fy2027"] == pytest.approx(tax27)
    assert t["tax_m12"] == pytest.approx(500 * tax27 / 12000)
    assert t["total"] == pytest.approx(tax27 + 500 * tax27 / 12000)
    assert tax_by_year([-10.0] * 14, inp)["total"] == 0


def test_spend_levels_ordered(out):
    assert out["peak_cash_lean"] <= out["peak_cash_base"] <= out["peak_cash_push"]


def test_series_lengths(out):
    names = [k for k in out if k.startswith("series_")]
    assert len(names) == 6
    for k in names:
        assert len(out[k]) == 14, k


def test_api(inp, out):
    hosting = 20 * (18 + 2 * 2) * 0.6 / 1e6 + 20 * 0.4 / 1e6 + 0.5 / 1024 * 0.05
    sonnet = max(inp["cost_per_answer_measured"], out["cost_answer_sonnet55"])  # API answers run on Sonnet
    raw = (sonnet + hosting) * 1000 / (1 - 0.3) / (1 - 0.034 - 0.005 - 0.02)
    assert out["api_floor_per_1k"] == math.ceil(raw)
    assert out["api_price_per_1k"] == 249.99                                       # list price, above the cost floor
    assert compute(dict(inp, api_list_price_per_1k=1))["api_price_per_1k"] == math.ceil(raw)  # never below the floor
    start, n = inp["api_start_month"], inp["api_customers_by_m12"]
    cust_months = sum(n * (m - start + 1) / (12 - start + 1) for m in range(start, 13))
    assert out["api_y1_revenue"] == pytest.approx(
        cust_months * inp["api_answers_per_customer_month"] * out["api_price_per_1k"] / 1000)


def test_storage_cost_m12(inp, out):
    # GiB grows by the initial rate in M0 and M1, then the steady rate for M2..M12 (11 months)
    extra = 2 * inp["storage_growth_gb_month_initial"] + 11 * inp["storage_growth_gb_month_steady"]
    want = inp["replit_90d_storage"] / 3 + extra * inp["replit_pg_storage_per_gib_month"]
    assert out["storage_cost_m12"] == pytest.approx(want)


def test_waterfall_adds_up(out):
    parts = out["wf_vat"] + out["wf_store_fee"] + out["wf_cost"] + out["wf_tax"] + out["wf_profit"]
    assert parts == pytest.approx(out["wf_gross"])
    assert out["wf_gross"] == out["price_plus_m_hi"]


def test_cum_cash_and_peak(out):
    cum, run = out["series_cum_cash_base"], 0.0
    assert out["peak_cash_base"] == pytest.approx(-min(0.0, min(cum)))
    assert out["series_profit_base"] == pytest.approx(
        [r - c for r, c in zip(out["series_revenue_base"], out["series_costs_base"])])
    for lvl in LEVELS:
        assert 0 <= out[f"breakeven_month_{lvl}"] <= 12
        assert out[f"y1_profit_after_tax_{lvl}"] == pytest.approx(
            out[f"y1_profit_pre_tax_{lvl}"] - out[f"y1_tax_{lvl}"])
        assert out[f"y1_tax_{lvl}"] >= 0
    assert out["y1_revenue_base"] == pytest.approx(sum(out["series_revenue_base"]))



def _load(inp, band, cost_free):
    """Free-user cost carried by one subscriber-month, with the band's own conversion."""
    c = inp["free_to_paid_conv"] * inp[f"conv_mult_{band}"]
    return cost_free * (1 - c) / c / (1 - inp["free_user_monthly_retention"]) * inp["monthly_churn"]


def _floor(inp, band, cost):
    fee = _fee(inp)
    return cost / (1 - inp["target_margin"]) / (1 - fee) * (1 + _band_vat(inp, band))


def _up99(p):
    return math.ceil(round(p, 6) + 0.01) - 0.01


def test_margins(inp, out):
    fee = _fee(inp)
    for tier in ["plus", "premium"]:
        for band in ["hi", "mid", "low"]:
            cost = out[f"cost_{tier}_sub_m"] + _load(inp, band, out["cost_free_user_m"])
            for plan, months in (("m", 1), ("y", 12)):
                net = out[f"price_{tier}_{plan}_{band}"] / (1 + _band_vat(inp, band)) * (1 - fee)
                assert out[f"margin_{tier}_{plan}_{band}"] == pytest.approx((net - months * cost) / net)
            assert out[f"margin_{tier}_m_{band}"] >= inp["target_margin"]


def test_payback_factor():
    assert payback_factor(6, 0.12) == pytest.approx(1 + 0.88 + 0.88**2 + 0.88**3 + 0.88**4 + 0.88**5)
    assert payback_factor(6, 0) == 6


def test_web_sales_bear_the_same_vat(inp):
    # with every fee at zero, the sales channel must make no difference to revenue
    free = dict(inp, apple_fee_small_business=0, google_fee_subscription=0, revenuecat_fee_pct=0, stripe_fee_pct=0,
                stripe_intl_card_extra_pct=0, stripe_fx_fee_pct=0, stripe_fee_fixed_usd=0)
    store = compute(dict(free, web_share_of_subs=0))["series_revenue_base"]
    web = compute(dict(free, web_share_of_subs=1))["series_revenue_base"]
    assert store == pytest.approx(web)
    assert sum(store) > 0


CASES = ["sonnet", "mixed", "haiku"]
BANDS = ["hi", "mid", "low"]


def _case_costs(inp, case):
    """Free, Plus and Premium monthly cost for a case, by hand from the inputs."""
    tf, hp = 1.3, inp["anthropic_haiku55_in"]
    haiku = ((5900 * tf * hp + 1500 * tf * inp["anthropic_haiku55_cache_read"]
              + (800 * tf + 150) * inp["anthropic_haiku55_out"]) / 1e6 + 0.3 * 0.0005)
    share = {"sonnet": 0, "mixed": 0.7, "haiku": 1}[case]
    ans = share * haiku + (1 - share) * 0.0245
    p_in = share * hp + (1 - share) * 2
    each = ans + 20 * (18 + 2 * 2) * 0.6 / 1e6 + 20 * 0.4 / 1e6 + 0.5 / 1024 * 0.05
    prem = 4 * 30.4 * each + 60 * (0.003 + 0.015) + 20 * (3000 * tf * p_in / 1e6 + 2 / 1024 * 0.015 * 12)
    return 0.4 * 30.4 * each, {"plus": 3 * 30.4 * each, "premium": prem}


def _floor99(inp, case, tier, band):
    free, cost = _case_costs(inp, case)
    return _up99(_floor(inp, band, cost[tier] + _load(inp, band, free)))


@pytest.mark.parametrize("at_market", [True, False])
@pytest.mark.parametrize("case", CASES)
def test_price_rule_and_sellable_flags(inp, case, at_market):
    assert inp["price_at_market"] is True
    o = compute_case(dict(inp, price_at_market=at_market), case)
    for b in BANDS:
        fl = {t: _floor99(inp, case, t, b) for t in ("plus", "premium")}
        sell = fl["plus"] <= inp[f"price_ceiling_plus_{b}"] + 1e-9
        psell = sell and fl["premium"] <= inp[f"price_ceiling_premium_{b}"] + 1e-9
        assert (o[f"sellable_{b}"], o[f"premium_sellable_{b}"]) == (int(sell), int(psell)), b
        for t, ok in (("plus", sell), ("premium", psell)):
            price, ceiling = o[f"price_{t}_m_{b}"], inp[f"price_ceiling_{t}_{b}"]
            assert price >= fl[t] - 1e-9
            if ok:
                assert price <= ceiling
                assert price == pytest.approx(ceiling if at_market else min(max(fl[t], _up99(fl[t] * inp[f"price_mult_{b}"])), ceiling))
            else:
                assert price == pytest.approx(fl[t])


def test_floor_falls_with_cheaper_models(inp):
    floors = {c: trace(inp, c)["pricing"] for c in CASES}
    for t in ("plus", "premium"):
        for b in BANDS:
            got = [floors[c][f"floor_{t}_m_{b}"] for c in CASES]
            assert got == pytest.approx([_floor99(inp, c, t, b) for c in CASES])
            assert got[2] < got[1] < got[0]


def test_unsellable_band_is_not_launched(inp):
    blocked = dict(inp, price_ceiling_plus_hi=0.5, price_ceiling_plus_mid=0.5, price_ceiling_plus_low=0.5)
    for case in CASES:
        t = trace(inp, case)
        for b in BANDS:
            if not t["pricing"][f"sellable_{b}"]:
                assert sum(t["base"]["band"][b]["installs"]) == 0 and sum(t["base"]["band"][b]["subs"]) == 0
        n = trace(blocked, case)["base"]
        assert sum(n["free"]) == 0 and sum(n["subs"]) == 0 and sum(n["revenue"]) == 0


@pytest.mark.parametrize("case", CASES)
def test_waves_only_in_sellable_bands(inp, case):
    o = compute_case(inp, case)
    ranked = [r["iso2"] for r in sorted(o["country_scores"], key=lambda r: -r["score"])
              if o[f"sellable_{r['band']}"]]
    want = {c: 0 for c in ISO} | {c: min(i // 5, 2) + 1 for i, c in enumerate(ranked)}
    assert o["waves"] == want


def test_country_score_indonesia(inp, out):
    cpi = {c: inp[f"ios_share_{c}"] * inp[f"cpi_ios_{c}"] + (1 - inp[f"ios_share_{c}"]) * inp[f"cpi_android_{c}"]
           for c in ISO}
    want = (0.4 * 1 + 0.2 * inp["smartphone_pen_id"] / 1.0 + 0.25 * inp["gdp_ppp_pc_id"] / inp["gdp_ppp_pc_sg"]
            + 0.15 * min(cpi.values()) / cpi["id"])
    assert next(r["score"] for r in out["country_scores"] if r["iso2"] == "id") == pytest.approx(want)


def test_premium_not_offered_goes_to_plus(inp):
    none = compute(dict(inp, price_ceiling_premium_hi=1, price_ceiling_premium_mid=1, price_ceiling_premium_low=1))
    zero = compute(dict(inp, premium_share_of_subs=0))
    assert none["series_profit_base"] == pytest.approx(zero["series_profit_base"])
    assert sum(none["series_subs_base"]) > 0


def test_funnel_and_organic_weights(inp):
    s = trace(inp, "haiku")["lean"]                          # Lean buys no ads
    for b, weight, conv in (("hi", 0.3, 0.021), ("mid", 0.1, 0.0168), ("low", 0.6, 0.0105)):
        B = s["band"][b]
        assert B["installs"][13] == pytest.approx(1500 * weight)  # every country live by M12
        assert B["new"][13] == pytest.approx(B["installs"][13] * conv)
    assert sum(s["installs"]) > 0


def _ad_limit(inp, c, case="haiku"):
    """Most an install may cost in country c, by hand."""
    b = inp[f"band_{c}"]
    free, cost = _case_costs(inp, case)
    pr = trace(inp, case)["pricing"]
    ps = 0.25 * pr[f"premium_sellable_{b}"]
    vat = inp[f"vat_rate_{c}"] if inp[f"store_collects_vat_{c}"] else 0
    net = ((1 - ps) * pr[f"price_plus_m_{b}"] + ps * pr[f"price_premium_m_{b}"]) / (1 + vat) * (1 - _fee(inp))
    full = (1 - ps) * cost["plus"] + ps * cost["premium"] + _load(inp, b, free)
    return inp["free_to_paid_conv"] * inp[f"conv_mult_{b}"] * (net - full) * sum(0.88**k for k in range(6))


def test_conversion_is_the_researched_freemium_median(inp):
    i = next(i for i in load_inputs() if i.key == "free_to_paid_conv")
    assert i.value == inp["conv_freemium"] == 0.021 and i.kind == "sourced"


@pytest.mark.parametrize("conv", [0.021, 0.05])
def test_ads_pass_or_fail_per_country(inp, conv):
    inp = dict(inp, free_to_paid_conv=conv)
    rows = {r["iso2"]: r for r in trace(inp)["countries"]["rows"]}
    for c, r in rows.items():
        assert r["ad_limit"] == pytest.approx(_ad_limit(inp, c))
        assert r["ad_pass"] == int(r["wave"] > 0 and r["blended_cpi"] <= r["ad_limit"])
    if conv == 0.05:                                          # the reviewer's example
        assert rows["my"]["ad_pass"] == 0 and rows["bd"]["ad_pass"] == 1


def test_ad_limit_uses_the_countrys_store_mix(inp):
    """A lower Apple fee raises a country's limit in proportion to its iPhone share."""
    limit = lambda i: {r["iso2"]: r["ad_limit"] for r in trace(i)["countries"]["rows"]}
    rise = limit(dict(inp, apple_fee_small_business=0.14))["ca"] - limit(inp)["ca"]
    price = 0.75 * 9.99 + 0.25 * 14.99
    want = 0.021 * price / 1.05 * 0.965 * 0.99 * 0.6475 * 0.01 * sum(0.88**k for k in range(6))
    assert rise == pytest.approx(want)


def test_wave_ad_budget_goes_only_to_passing_countries(inp):
    inp = dict(inp, free_to_paid_conv=0.05)
    t = trace(inp)
    won = [r for r in t["countries"]["rows"] if r["ad_pass"] and r["wave"] == 1]
    per_install = sum(r["muslim_pop_m"] * r["blended_cpi"] for r in won) / sum(r["muslim_pop_m"] for r in won)
    extra = sum(t["base"]["installs"][2:3]) - sum(t["lean"]["installs"][2:3])
    assert won and extra == pytest.approx(inp["ad_budget_wave1_usd_month"] / per_install)
    assert t["base"]["marketing"][2] == pytest.approx(inp["ad_budget_wave1_usd_month"])


def test_spend_levels(inp):
    """Lean: no ads. Base: countries that pass, plus a test budget in M3. Push: Base plus forced ads from M4."""
    for case in CASES:
        t = trace(inp, case)
        sold = any(r["wave"] for r in t["countries"]["rows"])
        none_pass = not any(r["ad_pass"] for r in t["countries"]["rows"])
        assert sum(t["lean"]["marketing"]) == 0
        if none_pass:
            assert t["base"]["marketing"] == pytest.approx([0] * 4 + [500 * sold] + [0] * 9)
            assert t["push"]["marketing"] == pytest.approx([0] * 4 + [500 * sold] + [1500 * sold] * 9)
            assert t["base"]["installs"] == pytest.approx(t["lean"]["installs"])   # the test credits no installs
    t = trace(inp)
    live = [r for r in t["countries"]["rows"] if r["wave"] == 3 or r["wave"] in (1, 2)]
    best = max(live, key=lambda r: r["ad_limit"] / r["blended_cpi"])
    assert t["push"]["installs"][13] - t["base"]["installs"][13] == pytest.approx(1500 / best["blended_cpi"])


def test_sold_nowhere_is_not_an_error(inp):
    o = compute(dict(inp, price_ceiling_plus_hi=0.5, price_ceiling_plus_mid=0.5, price_ceiling_plus_low=0.5))
    assert o["y1_revenue_push"] == 0 and set(o["waves"].values()) == {0}


def test_case_drives_team_and_free_costs(inp):
    for case in CASES:
        free, cost = _case_costs(inp, case)
        t = trace(inp, case)
        assert t["base"]["lines"]["team"][13] == pytest.approx(20 * cost["premium"])
        assert t["unit"]["cost_free_user_m"] == pytest.approx(free)


def test_output_names_exact(out, inp):
    prices = {f"price_{t}_{p}_{b}" for t in ["plus", "premium"] for p in "my" for b in BANDS}
    flags = {f"{k}_{b}" for k in ("sellable", "premium_sellable") for b in BANDS}
    series = {f"series_{s}_base" for s in ["revenue", "costs", "profit", "cum_cash", "subs", "mau"]}
    floors = {f"floor_{t}_m_{b}" for t in ["plus", "premium"] for b in BANDS}
    per_case = prices | floors | flags | series | {f"{k}_{lvl}" for lvl in LEVELS for k in
                                          ("peak_cash", "breakeven_month", "cum_cash_positive_month",
                                           "y1_revenue", "y1_profit_after_tax")}
    want = per_case | {f"{c}_{k}" for c in ("mixed", "sonnet") for k in per_case}
    want |= {f"{k}_{lvl}" for lvl in LEVELS for k in ("y1_profit_pre_tax", "y1_tax")}
    want |= {p.replace("price", "margin") for p in prices}
    want |= {"cost_answer_sonnet55", "cost_answer_haiku55", "cost_answer_mixed", "cost_free_user_m",
             "cost_plus_sub_m", "cost_premium_sub_m", "cost_plus_sub_at_cap_m", "wf_gross", "wf_vat",
             "wf_store_fee", "wf_cost", "wf_tax", "wf_profit", "api_price_per_1k", "api_floor_per_1k", "api_y1_revenue",
             "storage_cost_m12", "country_scores", "waves"}
    want |= {"aws_credits_runout_month"}
    want |= {f"be_{k}_{c}" for k in ("fixed", "income", "variable", "left", "subs") for c in ("normal", "fee", "busy", "worst")}
    want |= {"be_costs_month", "be_subs_month", "be_gap_month", "be_worst_costs_month", "be_worst_subs_month",
             "be_premium_low_left", "be_sonnet_left", "be_pay_step", "be_subs_busy_free", "be_subs_worst_free", "be_subs_worst_eor",
             "be_subs_gst", "be_gst_month", "be_subs_m24", "be_subs_m60", "be_subs_limit"}
    want |= {f"be_reach_{c}" for c in ("normal", "fee", "busy", "worst")}
    want |= {f"scen_cost_{w}_{s}" for w in ["m12", "y1"] for s in ["replit_sonnet", "haiku", "mixed", "aws_credits", "aws_nocredits"]}
    pkgs = ["plus_m", "plus_y", "premium_m", "premium_y"]
    want |= {"wc_conv", "wc_gst_factor", "wc_api_card"} | {f"wc_mix_{k}" for k in pkgs}
    want |= {f"wc_{k}_{r}" for k in pkgs for r in ("price", "vat", "store", "refund", "arrives", "bank", "rcat")}
    for m in ("sonnet", "haiku"):
        want |= {f"wc_answer_cost_{m}", f"wc_{m}_fixed", f"wc_{m}_mix_left", f"wc_{m}_mix_subs", f"wc_{m}_free_load"}
        want |= {f"wc_{m}_cost_{t}" for t in ("plus", "premium", "free")}
        want |= {f"wc_{m}_{k}_{r}" for k in pkgs for r in ("users", "free", "left", "subs", "price0")}
        want |= {f"wc_{m}_fix_{x}" for x in ("team", "webnow", "platform", "db", "storage", "credit", "resend", "ads", "apple", "gst",
                                             "admin", "people", "plan", "inward")}
        want |= {f"wc_{m}_api_{x}" for x in ("cost", "left", "customers", "price0")}
        want |= {f"wc_{m}_ex_{x}" for x in ("pay", "arrives", "running", "profit", "sg_tax", "left", "send", "bd_tax", "bd")}
    assert set(out) == want
    for c in ("mixed", "sonnet"):
        alone = compute_case(inp, c)
        assert all(out[f"{c}_{k}"] == alone[k] for k in per_case)


def test_database_compute_from_launch_and_swapped_out_on_aws(inp, out):
    base = trace(inp)["base"]
    assert base["lines"].get("db_compute") == pytest.approx([0, 0] + [730 * 0.16] * 12)
    asleep = compute(dict(inp, db_active_hours_month=0))
    assert out["scen_cost_m12_replit_sonnet"] - asleep["scen_cost_m12_replit_sonnet"] == pytest.approx(116.8)
    assert out["scen_cost_m12_aws_nocredits"] == pytest.approx(asleep["scen_cost_m12_aws_nocredits"])


def test_monthly_plan_churn(inp):
    B = trace(inp)["base"]["band"]["hi"]
    assert B["mon"][3] == pytest.approx(B["mon"][2] * (1 - 0.19) + B["new"][3] * 0.65)


def test_organic_installs_scale_with_live_population(inp):
    t = trace(inp)
    waves = t["countries"]["waves"]
    hi = [c for c in ISO if inp[f"band_{c}"] == "hi"]
    share = sum(inp[f"muslim_pop_m_{c}"] for c in hi if waves[c] == 1) / sum(inp[f"muslim_pop_m_{c}"] for c in hi)
    assert 0 < share < 1
    assert t["lean"]["band"]["hi"]["installs"][2] == pytest.approx(1500 * 0.3 * share)


def test_sustained_month():
    m = list(range(-1, 13))
    dips = [-5, -5, 3, 4, -1, -1, 2, 0, 5, 5, 5, 5, 5, 5]
    assert sustained_month(dips, m) == 5          # M1-M2 are positive, but M3-M4 lose money again
    assert sustained_month([1] * 13 + [-1], m) == 0
    assert sustained_month([1] * 14, m) == 1


def test_cash_positive_month_is_separate_from_breakeven(inp):
    for case in CASES:
        t, o = trace(inp, case), compute_case(inp, case)
        for lvl in LEVELS:
            cum = t[lvl]["cum_cash"]
            want = next((k for k in range(1, 13) if min(cum[k + 1:]) >= 0), 0)
            assert o.get(f"cum_cash_positive_month_{lvl}") == want


def test_replit_credits(inp):
    none = trace(inp)["base"]
    ten = trace(dict(inp, replit_credits_available_to_iqra=10))["base"]
    assert [a - b for a, b in zip(none["costs"], ten["costs"])] == pytest.approx([10] * 14)
    lots = trace(dict(inp, replit_credits_available_to_iqra=1e9))["base"]
    # at M-1 the bill is the measured baseline: hosting + traffic + storage, plus 496/3 answers of hosting
    per_answer = 20 * 22 * 0.6 / 1e6 + 20 * 0.4 / 1e6 + 0.5 / 1024 * 0.05
    assert none["costs"][0] - lots["costs"][0] == pytest.approx((3.92 + 0.62 + 84.11) / 3 + 496 / 3 * per_answer)


def test_store_account_fees(inp):
    one_off = trace(inp)["base"]["lines"]["one_off"]
    assert one_off == pytest.approx([99 + 25 + 1500] + [0] * 11 + [99, 0])


def test_aws_credits_runout_and_year_totals(inp, out):
    costs = out["series_costs_base"]
    assert out.get("scen_cost_y1_haiku") == pytest.approx(sum(costs[2:]))      # Haiku is the plan (Ruling 26)
    assert compute(dict(inp, aws_credits_usd_scenario=1)).get("aws_credits_runout_month") == 1
    plenty = compute(dict(inp, aws_credits_usd_scenario=1e9))
    assert plenty["aws_credits_runout_month"] == 0
    if out["aws_credits_runout_month"]:
        assert out["scen_cost_y1_aws_nocredits"] - out["scen_cost_y1_aws_credits"] == pytest.approx(5000)
    assert out["scen_cost_y1_haiku"] < out["scen_cost_y1_mixed"] < out["scen_cost_y1_replit_sonnet"]


def test_unprefixed_outputs_are_the_haiku_plan(inp, out):
    """Ruling 26: the main plan runs on Haiku; Sonnet and the mix are comparisons."""
    plan = compute_case(inp, "haiku")
    assert all(out[k] == v for k, v in plan.items())
    free, cost = _case_costs(inp, "haiku")
    assert out["cost_free_user_m"] == pytest.approx(free)
    assert out["wf_gross"] == plan["price_plus_m_hi"]
    ex = out["wf_gross"] / (1 + _band_vat(inp, "hi"))
    assert out["wf_cost"] == pytest.approx(cost["plus"] + _load(inp, "hi", free) + ex * (_fee(inp) - 0.15))


def test_scenarios_swap_only_the_ai_and_host_at_the_plans_volumes(inp, out):
    b = trace(inp, "haiku")["base"]
    haiku = (5900 * 1.3 * 0.1 + 1500 * 1.3 * 0.01 + (800 * 1.3 + 150) * 0.5) / 1e6 + 0.3 * 0.0005
    reading = 20 * 3000 * 1.3 / 1e6                                           # attachment tokens (M) per Premium user
    gap = b["answers"][13] * (0.0245 - haiku) + (b["prem_subs"][13] + b["team"][13]) * reading * (2 - 0.1)
    assert out["scen_cost_m12_replit_sonnet"] - out["scen_cost_m12_haiku"] == pytest.approx(gap)
    # AWS runs Haiku on Bedrock, so only Bedrock's Haiku prices move it
    dear = compute(dict(inp, bedrock_haiku55_out=1.5))
    more = b["answers"][13] * (800 * 1.3 + 150) * 1.0 / 1e6
    assert dear["scen_cost_m12_aws_nocredits"] - out["scen_cost_m12_aws_nocredits"] == pytest.approx(more)
    assert compute(dict(inp, bedrock_sonnet55_out=99)) == out


# ------------------------------------------------------------------------------- subscribers that cover the costs

def test_breakeven_subscribers_are_the_agreed_figures(out):
    """Ruling 39: the forecast's own month-12 mix."""
    cases = ("normal", "fee", "busy", "worst")
    assert [out[f"be_subs_{c}"] for c in cases] == [149, 184, 238, 568]
    assert [out[f"be_left_{c}"] for c in cases] == pytest.approx([2.97, 2.40, 1.97, 1.96], abs=0.01)
    assert [out[f"be_fixed_{c}"] for c in cases] == pytest.approx([442, 442, 468, 1111], abs=1)


FEE30 = dict(apple_fee_small_business=0.3, google_fee_subscription=0.3)


@pytest.mark.parametrize("case,changes", [
    ("normal", {}), ("fee", FEE30),
    # a lower margin target only stops the price rule from dropping Premium; list prices stay the same
    ("busy", {**FEE30, "q_per_day_plus": 2, "q_per_day_premium": 2, "voice_min_per_month_premium": 2, "target_margin": 0,
              "price_covers_free_users": False}),
])
def test_forecast_breaks_even_at_that_many_subscribers(inp, out, case, changes):
    """Independent check: run the whole forecast with enough installs for that many subscribers in the last month."""
    changes = {k: v * inp[k] if case == "busy" and k.startswith(("q_per", "voice")) else v for k, v in changes.items()}
    n = out[f"be_subs_{case}"]
    installs = inp["organic_installs_month"] * n / trace(inp)["base"]["subs"][13]
    b = trace(inp | changes | {"organic_installs_month": installs})["base"]
    assert b["subs"][13] == pytest.approx(n)
    profit = b["profit"][13] - inp["apple_dev_usd_year"] / 12     # the yearly Apple fee is paid in another month
    assert -0.1 < profit < out[f"be_left_{case}"] + 0.5


def test_breakeven_profit_target_is_after_full_tax(inp):
    t = trace(inp)
    need = lambda **k: breakeven_subs(inp, t, 0.15, **k)
    zero, some = need(), need(profit=1000)
    assert some["fixed"] == zero["fixed"]
    per_sub = some["left"] + 2 * inp["sg_bank_inward_tt_fee_sgd"] / inp["usd_sgd"] / some["subs"]
    target = 1000 / (1 - 0.17) + some["fixed"] + 2 * inp["sg_bank_inward_tt_fee_sgd"] / inp["usd_sgd"]
    assert some["subs"] == math.ceil(target / per_sub)


def test_breakeven_by_month(inp, out):
    assert len(out["be_subs_month"]) == 14 and out["be_subs_month"][-1] == out["be_subs_normal"]
    assert out["be_worst_subs_month"][-1] == out["be_subs_worst"]
    assert out["be_costs_month"][-1] == pytest.approx(out["be_fixed_normal"])
    assert out["be_gap_month"][-1] == 136 - 149
    b = trace(inp)["base"]
    # month 3 holds the one-off ad test, which is left out
    assert b["lines"]["marketing"][4] == 500 and out["be_costs_month"][4] < 450


def test_no_number_of_subscribers_is_enough_when_each_one_loses_money(inp, out):
    assert out["be_sonnet_left"] < 0
    assert breakeven_subs(inp, trace(inp), 0.15, use=40)["subs"] == 0
    none = compute(dict(inp, free_to_paid_conv=0))
    assert none["be_subs_normal"] == 0


@pytest.mark.parametrize("changes", [{"free_to_paid_conv": 0.002}, {"voice_min_per_month_premium": 300}, {"free_to_paid_conv": 0.001}])
def test_month_by_month_never_shows_zero_for_impossible(inp, changes):
    """A month where no number of subscribers is enough says so, and the gap is not worked out from it."""
    from build.model_ref import NEVER
    o = compute(dict(inp, **changes))
    for subs, gap in ((o["be_subs_month"], o["be_gap_month"]), (o["be_worst_subs_month"], None)):
        assert 0 not in subs and all(x == NEVER or x > 0 for x in subs)
        if gap:
            assert [g == NEVER for g in gap] == [x == NEVER for x in subs]
    if changes == {"free_to_paid_conv": 0.001}:       # normal still possible, worst case not
        assert o["be_subs_normal"] > 0 and o["be_subs_worst"] == 0
        assert o["be_worst_subs_month"][-1] == NEVER and o["be_subs_month"][-1] == o["be_subs_normal"]


def test_yearly_premium_in_lower_income_countries_loses_money_when_use_doubles(out):
    assert out["be_premium_low_left"] == pytest.approx(1.77 - 2.62, abs=0.01)


# ------------------------------------------------------------------- what the plan leaves out (Ruling 40)

def test_what_the_plan_leaves_out(out):
    assert 300 <= out["be_pay_step"] <= 350                      # about 325 more subscribers per $1,000 a month of pay
    assert out["be_subs_busy_free"] == pytest.approx(296, abs=3) and out["be_subs_worst_free"] == pytest.approx(712, abs=5)
    assert out["be_subs_worst_eor"] == pytest.approx(869, abs=5)
    assert out["be_gst_month"] == pytest.approx(30, abs=3) and out["be_subs_gst"] == pytest.approx(159, abs=3)
    assert [round(out[k]) for k in ("be_subs_m24", "be_subs_m60")] == [206, 279]
    assert out["be_subs_m24"] < out["be_subs_m60"] < out["be_subs_limit"] < out["be_subs_worst"]
    assert 12 < out["be_reach_normal"] <= 60 and out["be_reach_worst"] == 0


def test_after_the_forecast_matches_a_longer_run(inp):
    """Run the forecast's own subscriber sums for 60 months with the last month's new subscribers held steady."""
    from build.model_ref import after_forecast
    t = trace(inp)
    ext = after_forecast(inp, t)
    assert ext["subs"][0] == pytest.approx(t["base"]["subs"][-1])
    assert all(b >= a for a, b in zip(ext["subs"], ext["subs"][1:]))


def test_free_use_gst_and_pay_move_the_count(inp):
    t = trace(inp)
    base = breakeven_subs(inp, t, 0.15)
    assert breakeven_subs(inp, t, 0.15, free_use=2)["subs"] > base["subs"]
    assert breakeven_subs(inp, t, 0.15, gst=0.09)["fixed"] > base["fixed"]
    assert breakeven_subs(inp, t, 0.15, pay=1000)["fixed"] == base["fixed"]
