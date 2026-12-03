"""Tests for the plain-Python reference model. Expected values are hand arithmetic, never model helpers."""
import math

import pytest

from build.inputs import inputs_dict
from build.model_ref import (
    compute, cost_per_answer, delay, payback_factor, payout_lag_months, sg_tax_sgd, store_price, tax_by_year, trace,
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


def _band_vat(inp, band):
    num = sum(inp[f"muslim_pop_m_{c}"] * (inp[f"vat_rate_{c}"] if inp[f"store_collects_vat_{c}"] else 0)
              for c in ISO if inp[f"band_{c}"] == band)
    den = sum(inp[f"muslim_pop_m_{c}"] for c in ISO if inp[f"band_{c}"] == band)
    return num / den


def test_price_never_below_cost_after_fees(inp, out):
    # Ruling 1: net of VAT and fees, every monthly price reaches the target margin.
    fee = max(inp["apple_fee_small_business"], inp["google_fee_subscription"]) + inp["revenuecat_fee_pct"]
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
    assert t["base"]["costs"][0] >= inp["store_accounts_usd"] + inp["legal_setup_usd"]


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


def test_output_names_exact(out):
    want = {"cost_answer_sonnet55", "cost_answer_haiku55", "cost_answer_mixed",
            "cost_free_user_m", "cost_plus_sub_m", "cost_premium_sub_m", "cost_plus_sub_at_cap_m",
            "wf_gross", "wf_vat", "wf_store_fee", "wf_cost", "wf_tax", "wf_profit",
            "api_price_per_1k", "api_y1_revenue", "storage_cost_m12", "country_scores", "waves"}
    want |= {f"price_{t}_{p}_{b}" for t in ["plus", "premium"] for p in "my" for b in ["hi", "mid", "low"]}
    want |= {f"margin_{t}_{p}_{b}" for t in ["plus", "premium"] for p in "my" for b in ["hi", "mid", "low"]}
    want |= {f"price_{t}_m_{b}_haiku" for t in ["plus", "premium"] for b in ["hi", "mid", "low"]}
    for lvl in LEVELS:
        want |= {f"peak_cash_{lvl}", f"breakeven_month_{lvl}", f"y1_revenue_{lvl}",
                 f"y1_profit_pre_tax_{lvl}", f"y1_tax_{lvl}", f"y1_profit_after_tax_{lvl}"}
    want |= {f"series_{s}_base" for s in ["revenue", "costs", "profit", "cum_cash", "subs", "mau"]}
    want |= {f"scen_cost_m12_{s}" for s in ["replit_sonnet", "haiku", "mixed", "aws_credits", "aws_nocredits"]}
    assert set(out) == want


def test_waves(inp, out):
    waves = out["waves"]
    assert sorted(waves) == sorted(ISO)
    assert [list(waves.values()).count(w) for w in (1, 2, 3)] == [5, 5, 5]
    ranked = sorted(out["country_scores"], key=lambda r: -r["score"])
    assert {r["iso2"] for r in ranked[:5]} == {c for c, w in waves.items() if w == 1}
    # hand-check one score: Indonesia
    cpi = {c: inp[f"ios_share_{c}"] * inp[f"cpi_ios_{c}"] + (1 - inp[f"ios_share_{c}"]) * inp[f"cpi_android_{c}"]
           for c in ISO}
    mx = lambda f: max(f(c) for c in ISO)  # noqa: E731
    s_id = (inp["w_muslim_pop"] * inp["muslim_pop_m_id"] / mx(lambda c: inp[f"muslim_pop_m_{c}"])
            + inp["w_smartphone"] * inp["smartphone_pen_id"] / mx(lambda c: inp[f"smartphone_pen_{c}"])
            + inp["w_ppp"] * inp["gdp_ppp_pc_id"] / mx(lambda c: inp[f"gdp_ppp_pc_{c}"])
            + inp["w_inv_cpi"] * (1 / cpi["id"]) / mx(lambda c: 1 / cpi[c]))
    got = next(r["score"] for r in out["country_scores"] if r["iso2"] == "id")
    assert got == pytest.approx(s_id)


def test_api(inp, out):
    raw = inp["cost_per_answer_measured"] * 1000 / (1 - inp["target_margin"]) / (1 - inp["stripe_fee_pct"])
    assert out["api_price_per_1k"] == math.ceil(raw)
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
    fee = max(inp["apple_fee_small_business"], inp["google_fee_subscription"]) + inp["revenuecat_fee_pct"]
    return cost / (1 - inp["target_margin"]) / (1 - fee) * (1 + _band_vat(inp, band))


def _up99(p):
    return math.ceil(round(p, 6) + 0.01) - 0.01


def test_prices_are_floor_times_band_multiplier(inp, out):
    assert inp["price_covers_free_users"] is True
    assert [inp[f"price_mult_{b}"] for b in ("hi", "mid", "low")] == [1.4, 1.2, 1.0]
    off = compute(dict(inp, price_covers_free_users=False))
    for tier in ["plus", "premium"]:
        for band in ["hi", "mid", "low"]:
            direct = out[f"cost_{tier}_sub_m"]
            floor = _floor(inp, band, direct + _load(inp, band, out["cost_free_user_m"]))
            price = out[f"price_{tier}_m_{band}"]
            assert price == pytest.approx(_up99(floor * inp[f"price_mult_{band}"]))
            assert price >= floor
            assert off[f"price_{tier}_m_{band}"] == pytest.approx(
                _up99(_floor(inp, band, direct) * inp[f"price_mult_{band}"]))
        assert out[f"price_{tier}_m_low"] == pytest.approx(
            _up99(_floor(inp, "low", out[f"cost_{tier}_sub_m"] + _load(inp, "low", out["cost_free_user_m"]))))
        assert out[f"price_{tier}_m_hi"] >= out[f"price_{tier}_m_mid"] >= out[f"price_{tier}_m_low"]


def test_margins(inp, out):
    fee = max(inp["apple_fee_small_business"], inp["google_fee_subscription"]) + inp["revenuecat_fee_pct"]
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


def test_payback_rule_uses_band_conversion_and_full_cost(inp, out):
    t, b = trace(inp)["base"], "low"
    vat, ps = t["band"][b]["vat"][13], inp["premium_share_of_subs"]
    fee = max(inp["apple_fee_small_business"], inp["google_fee_subscription"]) + inp["revenuecat_fee_pct"]
    price = (1 - ps) * out["price_plus_m_low"] + ps * out["price_premium_m_low"]
    cost = ((1 - ps) * out["cost_plus_sub_m"] + ps * out["cost_premium_sub_m"]
            + _load(inp, b, out["cost_free_user_m"]))
    life = sum(0.88**k for k in range(6))
    want = 0.05 * 0.5 * (price / (1 + vat) * (1 - fee) - cost) * life
    assert t["band"][b]["max_cpi"][13] == pytest.approx(want)


def test_funnel_uses_band_conversion(inp):
    t = trace(inp)["base"]["band"]
    for b, conv in (("hi", 0.05), ("mid", 0.04), ("low", 0.025)):
        assert t[b]["new"][13] == pytest.approx(t[b]["installs"][13] * conv)
    sim = trace(inp)["base"]
    assert sim["free"][2] == pytest.approx(sum(t[b]["installs"][2] * (1 - c)
                                               for b, c in (("hi", 0.05), ("mid", 0.04), ("low", 0.025))))


def test_web_sales_bear_the_same_vat(inp):
    # with every fee at zero, the sales channel must make no difference to revenue
    free = dict(inp, apple_fee_small_business=0, google_fee_subscription=0, revenuecat_fee_pct=0, stripe_fee_pct=0,
                stripe_intl_card_extra_pct=0, stripe_fx_fee_pct=0, stripe_fee_fixed_usd=0)
    store = compute(dict(free, web_share_of_subs=0))["series_revenue_base"]
    web = compute(dict(free, web_share_of_subs=1))["series_revenue_base"]
    assert store == pytest.approx(web)
    assert sum(store) > 0


def test_haiku_prices(inp, out):
    tf = 1.3
    ans = (((7400 - 1500) * tf * inp["anthropic_haiku55_in"] + 1500 * tf * inp["anthropic_haiku55_cache_read"]
            + (800 * tf + 150) * inp["anthropic_haiku55_out"]) / 1e6 + 0.3 * 0.0005)
    host = 20 * (18 + 2 * 2) * 0.6 / 1e6 + 20 * 0.4 / 1e6 + 0.5 / 1024 * 0.05
    plus = 3 * 30.4 * (ans + host)
    prem = (4 * 30.4 * (ans + host) + 60 * (0.003 + 0.015)
            + 20 * (3000 * tf * inp["anthropic_haiku55_in"] / 1e6 + 2 / 1024 * 0.015 * 12))
    free = 0.4 * 30.4 * (ans + host)
    for band in ["hi", "mid", "low"]:
        for tier, cost in (("plus", plus), ("premium", prem)):
            want = _up99(_floor(inp, band, cost + _load(inp, band, free)) * inp[f"price_mult_{band}"])
            assert out[f"price_{tier}_m_{band}_haiku"] == pytest.approx(want)
