"""The worst case (Task 8): one world price, store-only, Sonnet against Haiku. Expected values are worked out here from the
inputs by hand, never with the model's helpers."""
import math

import pytest

from build.inputs import inputs_dict
from build.model_ref import N, compute, trace, worst_case

PACKAGES = {"plus_m": ("wc_price_plus_m", 1, "plus"), "plus_y": ("wc_price_plus_y", 12, "plus"),
            "premium_m": ("wc_price_premium_m", 1, "premium"), "premium_y": ("wc_price_premium_y", 12, "premium")}


@pytest.fixture(scope="module")
def inp():
    return inputs_dict()


@pytest.fixture(scope="module")
def tr(inp):
    return trace(inp)


@pytest.fixture(scope="module")
def wc(inp, tr):
    return worst_case(inp, tr)


def answer_cost(inp, model):
    """Cost of one answer from token counts and list prices (USD)."""
    p = {"sonnet": ("anthropic_sonnet55_in", "anthropic_sonnet55_cache_read", "anthropic_sonnet55_out"),
         "haiku": ("anthropic_haiku55_in", "anthropic_haiku55_cache_read", "anthropic_haiku55_out")}[model]
    tf = inp["tokenizer_factor_5x"]
    fresh = (inp["tokens_in_per_answer"] - inp["tokens_cached_per_answer"]) * tf
    tokens = (fresh * inp[p[0]] + inp["tokens_cached_per_answer"] * tf * inp[p[1]]
              + (inp["tokens_out_per_answer"] * tf + inp["tokens_thinking_per_answer"]) * inp[p[2]]) / 1e6
    worked_out = tokens + inp["non_english_share"] * inp["keyword_call_cost"]
    return max(worked_out, inp["cost_per_answer_measured"]) if model == "sonnet" else worked_out


def hosting(inp):
    return (inp["hosting_active_seconds_per_answer"] * (inp["hosting_instance_vcpu"] * inp["replit_cu_per_vcpu_second"]
            + inp["hosting_instance_ram_gib"] * inp["replit_cu_per_gib_second"]) * inp["replit_compute_unit_price_per_million"] / 1e6
            + inp["requests_per_answer"] * inp["replit_request_price_per_million"] / 1e6
            + inp["data_per_answer_mb"] / 1024 * inp["replit_egress_per_gib"])


def by_hand(inp, tr, model):
    """The whole worst case for one model, written out step by step."""
    gst = 1 + inp["gst_rate"]                     # wc_include_gst is TRUE
    one = answer_cost(inp, model) + hosting(inp)
    month = inp["days_per_month"]
    p_in = inp["anthropic_sonnet55_in" if model == "sonnet" else "anthropic_haiku55_in"]
    voice = inp["voice_min_per_month_premium"] * (inp["stt_vendor1_usd_per_min"] + inp["tts_vendor2_usd_per_min"])
    files = inp["attachments_per_month_premium"] * (inp["attachment_extra_input_tokens"] * inp["tokenizer_factor_5x"] * p_in / 1e6
                                                    + inp["attachment_size_mb"] / 1024 * inp["replit_object_storage_per_gib_month"]
                                                    * inp["attachment_retention_months"])
    user = {"plus": inp["q_per_day_plus"] * month * one, "premium": inp["q_per_day_premium"] * month * one + voice + files}
    conv = inp["free_to_paid_conv"] * inp["conv_mult_low"]
    free_user = inp["q_per_day_free_active"] * month * one
    # free users a subscriber brings: new free users per new subscriber, times how long a free user stays,
    # times how often a subscriber is replaced
    load = free_user * (1 - conv) / conv / (1 - inp["free_user_monthly_retention"]) * inp["monthly_churn"]

    b, z = tr["base"], N - 1
    overseas = (inp["team_premium_accounts"] * user["premium"] + inp["replit_90d_answers"] / 3 * one
                + sum(b["lines"][k][z] for k in ("platform", "db_compute", "storage", "replit_credit", "resend", "marketing"))
                - b["ad_test"][z] + inp["apple_dev_usd_year"] / 12)
    fixed = (overseas * gst + b["lines"]["admin"][z] + b["lines"]["people"][z]
             + inp["airwallex_plan_explore_monthly_fee_sgd"] / inp["usd_sgd"]
             + 2 * inp["wc_airwallex_inward_fee_sgd"] / inp["usd_sgd"])

    rows = {}
    for k, (price, months, tier) in PACKAGES.items():
        P = inp[price] / months
        before_vat = P / (1 + inp["wc_vat"])
        after_store = before_vat * (1 - inp["wc_store_fee"])
        arrives = after_store * (1 - inp["refund_rate"])
        left = (arrives * (1 - inp["airwallex_fx_margin_usd_sgd_pct"] - inp["airwallex_receive_usd_sgd_global_account_fee_pct"])
                - inp["revenuecat_fee_pct"] * before_vat * (1 - inp["refund_rate"]) - user[tier] * gst - load * gst)
        rows[k] = {"arrives": arrives, "left": left, "subs": math.ceil(fixed / left) if left > 0 else 0}
    return {"fixed": fixed, "rows": rows, "user": user, "load": load, "one": one}


@pytest.mark.parametrize("model", ["sonnet", "haiku"])
def test_every_package_matches_the_hand_working(inp, tr, wc, model):
    want = by_hand(inp, tr, model)
    assert wc[f"wc_{model}_fixed"] == pytest.approx(want["fixed"], rel=1e-9)
    assert wc[f"wc_{model}_free_load"] == pytest.approx(want["load"], rel=1e-9)
    for k, row in want["rows"].items():
        assert wc[f"wc_{k}_arrives"] == pytest.approx(row["arrives"], rel=1e-9), k
        assert wc[f"wc_{model}_{k}_left"] == pytest.approx(row["left"], rel=1e-9), k
        assert wc[f"wc_{model}_{k}_subs"] == row["subs"], k


def test_the_rows_of_one_payment_add_up(wc):
    for k in PACKAGES:
        r = lambda x: wc[f"wc_{k}_{x}"]
        assert r("price") - r("vat") - r("store") - r("refund") == pytest.approx(r("arrives"))
        assert r("vat") == pytest.approx(r("price") * 0.2 / 1.2)            # 20% VAT is inside the price
        assert r("store") == pytest.approx(0.3 * (r("price") - r("vat")))   # 30% of the price before VAT
        for m in ("sonnet", "haiku"):
            left = r("arrives") - r("bank") - r("rcat") - wc[f"wc_{m}_{k}_users"] - wc[f"wc_{m}_{k}_free"]
            assert wc[f"wc_{m}_{k}_left"] == pytest.approx(left)


def test_sonnet_answer_cost_is_the_dearer_of_measured_and_worked_out(inp, wc, tr):
    assert wc["wc_answer_cost_sonnet"] == pytest.approx(max(inp["cost_per_answer_measured"], tr["unit"]["cost_answer_sonnet55"]))
    assert wc["wc_answer_cost_sonnet"] == pytest.approx(0.0276, abs=5e-5)
    assert wc["wc_answer_cost_haiku"] == pytest.approx(0.0015, abs=5e-5)
    assert wc["wc_conv"] == pytest.approx(0.021 * 0.5)


def test_subscribers_needed_is_the_smallest_whole_number_that_covers_the_costs(wc):
    for m in ("sonnet", "haiku"):
        for k in [*PACKAGES, "mix"]:
            subs, left, fixed = wc[f"wc_{m}_{k}_subs"], wc[f"wc_{m}_{k}_left"], wc[f"wc_{m}_fixed"]
            if left > 0:
                assert (subs - 1) * left < fixed <= subs * left, (m, k)
            else:
                assert subs == 0, (m, k)


def test_the_agreed_worst_case_figures(wc):
    """Sonnet subscriptions never pay at one world price; Haiku does with a few hundred subscribers at most.
    At its Sonnet price, one API customer covers the fixed costs on either model."""
    assert [wc[f"wc_sonnet_{k}_subs"] for k in PACKAGES] == [0, 0, 0, 0]
    assert wc["wc_sonnet_mix_subs"] == 0 and wc["wc_sonnet_api_customers"] == 1
    assert [wc[f"wc_sonnet_{k}_price0"] for k in PACKAGES] == [17.99, 211.99, 21.99, 260.99]
    assert wc["wc_sonnet_api_price0"] == 33
    assert [wc[f"wc_haiku_{k}_subs"] for k in PACKAGES] == [97, 182, 74, 160]
    assert wc["wc_haiku_mix_subs"] == 122 and wc["wc_haiku_api_customers"] == 1
    assert wc["wc_sonnet_fixed"] == pytest.approx(546.85, abs=0.01) and wc["wc_haiku_fixed"] == pytest.approx(469.86, abs=0.01)


def test_never_gives_the_price_at_which_a_subscriber_pays_their_own_way(inp, tr, wc):
    """At the break-even price a subscriber leaves at least nothing; a dollar less and they lose money."""
    for k, (price, months, _) in PACKAGES.items():
        p0 = wc[f"wc_sonnet_{k}_price0"]
        assert round(p0 * 100) % 100 == 99, k
        at = lambda p: worst_case(inp | {price: p}, tr)[f"wc_sonnet_{k}_left"]
        assert at(p0) >= 0 > at(p0 - 1), k
        assert worst_case(inp | {price: p0}, tr)[f"wc_sonnet_{k}_subs"] > 0, k


def test_haiku_can_also_reach_never(inp, tr):
    low = worst_case(inp | {"wc_price_plus_m": 0.99}, tr)
    assert low["wc_haiku_plus_m_left"] < 0 and low["wc_haiku_plus_m_subs"] == 0
    assert low["wc_haiku_plus_m_price0"] == 1.99


def test_api_per_thousand_answers(inp, wc):
    stripe = inp["stripe_fee_pct"] + inp["stripe_intl_card_extra_pct"] + inp["stripe_fx_fee_pct"]
    price = inp["wc_api_price_per_1k"]
    card = price * stripe + inp["stripe_fee_fixed_usd"] * 1000 / inp["api_answers_per_customer_month"]
    assert wc["wc_api_card"] == pytest.approx(card)
    for m in ("sonnet", "haiku"):
        cost = (wc[f"wc_answer_cost_{m}"] + hosting(inp)) * 1000 * (1 + inp["gst_rate"])
        left = price - card - cost
        assert wc[f"wc_{m}_api_left"] == pytest.approx(left)
        each = left * inp["api_answers_per_customer_month"] / 1000
        assert wc[f"wc_{m}_api_customers"] == (math.ceil(wc[f"wc_{m}_fixed"] / each) if left > 0 else 0)


def test_one_month_at_a_thousand_subscribers(inp, wc):
    for m in ("sonnet", "haiku"):
        e = lambda x: wc[f"wc_{m}_ex_{x}"]
        assert e("profit") == pytest.approx(e("arrives") - e("running"))
        assert e("sg_tax") == pytest.approx(max(0, e("profit")) * 0.17)
        assert e("left") == pytest.approx(e("profit") - e("sg_tax"))
        if e("left") > 0:
            fees = (e("left") * inp["airwallex_fx_margin_usd_bdt_pct"] + inp["airwallex_bdt_local_payout_fee_sgd"] / inp["usd_sgd"]
                    + 1000 / inp["usd_bdt"])
            assert e("send") == pytest.approx(fees)
            assert e("bd_tax") == pytest.approx((e("left") - fees) * 0.30)
            assert e("bd") == pytest.approx((e("left") - fees) * 0.70)
        else:
            assert e("send") == e("bd_tax") == e("bd") == 0
    assert wc["wc_sonnet_ex_left"] < 0 < wc["wc_haiku_ex_bd"]


def test_the_mix_is_the_planned_last_month(tr, wc):
    b, z = tr["base"], N - 1
    premium = b["prem_subs"][z] / b["subs"][z]
    yearly = sum(b["band"][x]["ann"][z] for x in ("hi", "mid", "low")) / b["subs"][z]
    assert wc["wc_mix_premium_y"] == pytest.approx(premium * yearly)
    assert sum(wc[f"wc_mix_{k}"] for k in PACKAGES) == pytest.approx(1)


def test_the_planned_case_does_not_move(inp):
    out = compute(inp)
    assert [out[f"be_subs_{c}"] for c in ("normal", "fee", "busy", "worst")] == [149, 184, 238, 568]
    assert round(out["peak_cash_base"]) == 4971 and round(-out["y1_profit_after_tax_base"]) == 5717
