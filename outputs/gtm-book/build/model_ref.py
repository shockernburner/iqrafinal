"""Plain-Python reference model for the IQRA GTM book.

`compute(inputs_dict())` is the single source of truth: the Excel workbook (Task 4) must reproduce it
formula for formula, and the Word book and HTML one-pager quote its values. Every block below is a small
pure function whose docstring states its formulas using input keys; only + - x /, MIN/MAX, IF, ROUND,
ROUNDUP/CEILING, sums and INDEX/MATCH-style lookups are used, so each line transcribes to Excel.

Timeline: 14 monthly columns, index t = 0..13 = calendar months 2026-12 .. 2028-01 (MONTHS).
launch index L = position of `launch_month` in MONTHS (Excel: MATCH(launch_month, month_row, 0) - 1).
Model month number m(t) = t - L + 1, so with launch 2027-02: t=0 -> M-1, t=1 -> M0, t=2 -> M1, t=13 -> M12.

"y1_*" outputs cover all 14 columns (M-1..M12), including the two pre-launch months.

Money conventions (USD unless named _sgd):
- gross = what customers pay, VAT-inclusive, in the month of sale (annual plans are billed in full at sale).
- revenue = net proceeds that belong to Vantward: gross - VAT (store and web sales) - store commission -
  Stripe fees, after refunds. Monthly plans are booked in the month of sale; annual plans are paid
  (cash) in full at sale but booked as revenue evenly over their 12 months of service.
- costs = every operating cost (AI, hosting, storage, tools, banking, team, marketing, one-offs),
  booked in the month it is paid. Store commission and VAT are netted in revenue, not costs.
- profit = revenue - costs (pre-tax). cash flow = cash receipts (store payouts delayed) - costs.
  Corporate tax is not in the cash flow: it is paid after the financial year closes, outside the window.
"""
import math

ISO = ["id", "pk", "bd", "eg", "tr", "my", "sa", "ae", "ng", "gb", "us", "de", "fr", "ca", "sg"]
BANDS = ["hi", "mid", "low"]
TIERS = ["plus", "premium"]
LEVELS = ["lean", "base", "push"]
CASES = ["haiku", "mixed", "sonnet"]  # which model answers; "haiku" is the plan (Ruling 26), the others are comparisons
N = 14
MONTHS = [f"{2026 + (11 + i) // 12}-{(11 + i) % 12 + 1:02d}" for i in range(N)]  # 2026-12 .. 2028-01

_PER_COUNTRY = ["muslim_pop_m", "smartphone_pen", "gdp_ppp_pc", "ios_share", "cpi_android", "cpi_ios",
                "store_collects_vat", "vat_rate", "band"]

REQUIRED_KEYS: set[str] = {f"{p}_{c}" for p in _PER_COUNTRY for c in ISO} | {
    # timeline / usage
    "launch_month", "fye", "days_per_month", "q_per_day_free_active", "q_per_day_plus", "q_per_day_premium",
    "fair_use_cap_per_day",
    # AI
    "tokens_in_per_answer", "tokens_out_per_answer", "tokens_cached_per_answer", "tokens_thinking_per_answer",
    "tokenizer_factor_5x", "anthropic_sonnet55_in", "anthropic_sonnet55_out", "anthropic_sonnet55_cache_read",
    "anthropic_haiku55_in", "anthropic_haiku55_out", "anthropic_haiku55_cache_read",
    "bedrock_haiku55_in", "bedrock_haiku55_out",
    "cost_per_answer_measured", "non_english_share", "keyword_call_cost", "haiku_share_mixed",
    # voice & attachments
    "voice_min_per_month_premium", "stt_vendor1_usd_per_min", "tts_vendor2_usd_per_min",
    "attachments_per_month_premium", "attachment_extra_input_tokens", "attachment_size_mb",
    "attachment_retention_months", "replit_object_storage_per_gib_month",
    # hosting
    "hosting_active_seconds_per_answer", "hosting_instance_vcpu", "hosting_instance_ram_gib",
    "replit_cu_per_vcpu_second", "replit_cu_per_gib_second", "replit_compute_unit_price_per_million",
    "requests_per_answer", "replit_request_price_per_million", "data_per_answer_mb", "replit_egress_per_gib",
    "replit_core_monthly", "replit_90d_hosting", "replit_90d_traffic", "replit_90d_storage", "replit_90d_answers",
    "current_users", "storage_gib_now", "storage_growth_gb_month_initial", "storage_growth_gb_month_steady",
    "replit_pg_storage_per_gib_month", "resend_pro_monthly", "resend_free_emails_month", "emails_per_mau_month",
    # AWS scenario
    "aws_fargate_tasks", "aws_task_vcpu", "aws_task_mem_gb", "aws_hours_month", "aws_fargate_vcpu_hour",
    "aws_fargate_gb_hour", "aws_rds_pg_db_t4g_medium_hour", "aws_rds_gp3_per_gb_month", "aws_s3_gb",
    "aws_s3_standard_per_gb_month", "aws_egress_per_gb", "aws_credits_usd_scenario",
    "aws_activate_credit_validity_months", "aws_bedrock_credit_eligible",
    # stores & payments
    "target_margin", "annual_months_charged", "apple_fee_small_business", "google_fee_subscription",
    "revenuecat_fee_pct", "revenuecat_free_threshold_usd", "apple_payout_lag_days", "google_payout_lag_days",
    "stripe_fee_pct", "stripe_intl_card_extra_pct", "stripe_fx_fee_pct", "stripe_fee_fixed_usd",
    "monthly_plan_churn", "db_active_hours_month", "replit_pg_compute_per_hour", "replit_credits_available_to_iqra",
    "web_share_of_subs", "annual_share_of_subs", "refund_rate", "price_covers_free_users", "price_at_market",
    "legal_setup_usd", "apple_dev_usd_year", "google_play_usd_once",
    # marketing & funnel
    "free_to_paid_conv", "conv_mult_hi", "conv_mult_mid", "conv_mult_low",
    "price_mult_hi", "price_mult_mid", "price_mult_low", "monthly_churn",
    "price_ceiling_plus_hi", "price_ceiling_plus_mid", "price_ceiling_plus_low",
    "price_ceiling_premium_hi", "price_ceiling_premium_mid", "price_ceiling_premium_low",
    "organic_weight_hi", "organic_weight_mid", "organic_weight_low", "payback_months_target",
    "ad_budget_wave1_usd_month", "ad_budget_wave2_usd_month", "ad_budget_wave3_usd_month", "ad_test_budget_usd",
    "push_ad_budget_usd_month",
    "organic_installs_month", "premium_share_of_subs", "annual_renewal_rate", "free_user_monthly_retention",
    # countries
    "w_muslim_pop", "w_smartphone", "w_ppp", "w_inv_cpi", "wave_size", "wave2_start_month", "wave3_start_month",
    # team
    "team_premium_accounts", "hire_threshold_subs", "bd_hire_salary_usd_month", "sg_to_bd_swift_fee_sgd",
    "sg_to_bd_swift_agent_fee_usd", "scholar_review_usd_month", "founder_salary_usd_month",
    # banking & admin
    "usd_sgd", "sg_bank_inward_tt_fee_sgd", "sg_bank_fx_spread_pct", "sg_bank_business_account_monthly_fee_sgd",
    "acra_annual_return_fee_sgd", "corp_secretary_sgd_year", "accounting_tax_filing_sgd_year",
    # tax
    "cit_rate", "startup_exemption_tier1_cap_sgd", "startup_exemption_tier1_pct",
    "startup_exemption_tier2_cap_sgd", "startup_exemption_tier2_pct", "startup_exemption_years",
    "partial_exemption_tier1_cap_sgd", "partial_exemption_tier1_pct", "partial_exemption_tier2_cap_sgd",
    "partial_exemption_tier2_pct", "cit_rebate_ya2027", "cit_rebate_cap_sgd_ya2027",
    # API
    "worst_usage_multiplier", "apple_fee_standard", "pay_step_usd_month", "gst_rate", "eor_bd_monthly_fee_usd",
    "api_start_month", "api_customers_by_m12", "api_answers_per_customer_month", "api_list_price_per_1k",
    # worst case
    "wc_store_fee", "wc_vat", "wc_cit_rate", "wc_price_plus_m", "wc_price_plus_y", "wc_price_premium_m", "wc_price_premium_y",
    "wc_api_price_per_1k", "wc_include_gst", "wc_example_subs", "wc_store_payouts_month", "wc_airwallex_inward_fee_sgd",
    "wc_bd_transfers_month", "wc_bd_bank_inward_fee_bdt", "wc_bd_dividend_tax_pct", "usd_bdt",
    "airwallex_plan_explore_monthly_fee_sgd", "airwallex_receive_usd_sgd_global_account_fee_pct", "airwallex_fx_margin_usd_sgd_pct",
    "airwallex_fx_margin_usd_bdt_pct", "airwallex_bdt_local_payout_fee_sgd",
}


# ----------------------------------------------------------------------------------------------- helpers

def excel_round(x: float, digits: int = 0) -> float:
    """Excel ROUND: half away from zero (Python's round() is banker's rounding, so 0.5 -> 0)."""
    f = 10 ** digits
    return math.copysign(math.floor(abs(x) * f + 0.5), x) / f


def roundup_whole(x: float) -> float:
    """Excel ROUNDUP(ROUND(x,6),0) for x >= 0: next whole number (ROUND first strips float noise)."""
    return float(math.ceil(round(x, 6)))


def roundup_99(p: float) -> float:
    """Next price ending in .99 at or above p:  CEILING(ROUND(p,6) + 0.01, 1) - 0.01.
    1.8323 -> 1.99; 1.99 -> 1.99; 2.00 -> 2.99."""
    return round(math.ceil(round(p, 6) + 0.01) - 0.01, 2)


def delay(series: list, months: int) -> list:
    """Shift a monthly series later by `months` columns: out[t] = IF(t >= months, series[t - months], 0).
    Amounts pushed past the last column fall outside the window."""
    return [series[t - months] if t >= months else 0.0 for t in range(len(series))]


def payout_lag_months(days: float) -> int:
    """Store payout lag in whole months: ROUND(days / 30, 0) (Excel rounding: 45 d -> 2, 15 d -> 1)."""
    return int(excel_round(days / 30))


def sustained_month(series: list, m: list) -> int:
    """First model month (1..12) from which every later column is >= 0; 0 if there is none.
    Backward helper row: ok[last] = IF(series[last] >= 0, 1, 0); ok[t] = IF(AND(series[t] >= 0, ok[t+1] = 1), 1, 0)
    Result: MIN over months 1..12 of IF(ok[t] = 1, m[t], 99), shown as 0 when that is 99."""
    ok, first = 1, 99
    for x, month in zip(reversed(series), reversed(m)):
        ok = 1 if x >= 0 and ok == 1 else 0
        if ok and 1 <= month <= 12:
            first = month
    return 0 if first == 99 else first


def _wavg(weights: list, values: list) -> float:
    """SUMPRODUCT(w, v) / SUM(w), or 0 when SUM(w) = 0."""
    s = sum(weights)
    return sum(w * v for w, v in zip(weights, values)) / s if s > 0 else 0.0


def _num(x) -> float:
    """Flags (bool) become 1/0; numbers pass through."""
    return 1.0 if x is True else 0.0 if x is False else float(x)


# ------------------------------------------------------------------------------------------- timeline

def timeline(inp: dict) -> dict:
    """L = MATCH(launch_month, MONTHS, 0) - 1; m(t) = t - L + 1."""
    if inp["fye"] != "12-31":
        raise ValueError("model_ref assumes a 31-Dec financial year end (Ruling 6)")
    L = MONTHS.index(inp["launch_month"])
    return {"L": L, "m": [t - L + 1 for t in range(N)]}


# ----------------------------------------------------------------------------------------- unit costs

def cost_per_answer(in_tok, out_tok, cache_tok, tf, think, p_in, p_out, p_cache,
                    non_english_share, keyword_call_cost) -> float:
    """USD per answer:
    ((in_tok*tf - cache_tok*tf)*p_in + cache_tok*tf*p_cache + (out_tok*tf + think)*p_out) / 1e6
      + non_english_share * keyword_call_cost
    Token counts are Sonnet 4.6 tokens (x tf for Claude 5.x); thinking tokens are already 5.x tokens;
    prices are USD per million tokens."""
    return (((in_tok * tf - cache_tok * tf) * p_in + cache_tok * tf * p_cache + (out_tok * tf + think) * p_out)
            / 1e6 + non_english_share * keyword_call_cost)


def _answer_cost_for(inp: dict, p_in, p_out, p_cache) -> float:
    return cost_per_answer(inp["tokens_in_per_answer"], inp["tokens_out_per_answer"],
                           inp["tokens_cached_per_answer"], inp["tokenizer_factor_5x"],
                           inp["tokens_thinking_per_answer"], p_in, p_out, p_cache,
                           inp["non_english_share"], inp["keyword_call_cost"])


def unit_costs(inp: dict, case: str = "haiku") -> dict:
    """Unit costs (USD) for one case.
    Haiku's cost is MODELLED from token counts and list prices: nothing has been measured on it yet.
    Sonnet's is measured on IQRA's own usage.
    cost_answer_case = cost_per_answer_measured (sonnet), cost_answer_mixed or cost_answer_haiku55
    p_in_case (attachment reading) = anthropic_sonnet55_in, anthropic_haiku55_in, or for mixed
              haiku_share_mixed*anthropic_haiku55_in + (1-haiku_share_mixed)*anthropic_sonnet55_in
    sonnet55 (modelled, sensitivity) = cost_per_answer(anthropic_sonnet55_in/out/cache_read)
    haiku55                          = cost_per_answer(anthropic_haiku55_in/out/cache_read)
    base (Sonnet as measured)        = cost_per_answer_measured   (the earlier setup)
    mixed                            = haiku_share_mixed*haiku55 + (1-haiku_share_mixed)*base
    bedrock (Haiku on AWS Bedrock)   = cost_per_answer(bedrock_haiku55_in/out, cache = anthropic_haiku55_cache_read
              * bedrock_haiku55_in/anthropic_haiku55_in)
    hosting_per_answer = hosting_active_seconds_per_answer
                           * (hosting_instance_vcpu*replit_cu_per_vcpu_second
                              + hosting_instance_ram_gib*replit_cu_per_gib_second)
                           * replit_compute_unit_price_per_million/1e6
                         + requests_per_answer*replit_request_price_per_million/1e6
                         + data_per_answer_mb/1024*replit_egress_per_gib
    per_answer_all_in = cost_answer_case + hosting_per_answer
    voice_m  = voice_min_per_month_premium*(stt_vendor1_usd_per_min + tts_vendor2_usd_per_min)
    attach_m = attachments_per_month_premium*(attachment_extra_input_tokens*tokenizer_factor_5x
                 *p_in_case/1e6
               + attachment_size_mb/1024*replit_object_storage_per_gib_month*attachment_retention_months)
    cost_free_user_m       = q_per_day_free_active*days_per_month*per_answer_all_in
    cost_plus_sub_m        = q_per_day_plus*days_per_month*per_answer_all_in
    cost_premium_sub_m     = q_per_day_premium*days_per_month*per_answer_all_in + voice_m + attach_m
    cost_plus_sub_at_cap_m = fair_use_cap_per_day*days_per_month*per_answer_all_in
    RevenueCat is a share of revenue, so it is in the price's fee (see pricing), not in these costs."""
    sonnet = _answer_cost_for(inp, inp["anthropic_sonnet55_in"], inp["anthropic_sonnet55_out"],
                              inp["anthropic_sonnet55_cache_read"])
    haiku = _answer_cost_for(inp, inp["anthropic_haiku55_in"], inp["anthropic_haiku55_out"],
                             inp["anthropic_haiku55_cache_read"])
    base = inp["cost_per_answer_measured"]
    mixed = inp["haiku_share_mixed"] * haiku + (1 - inp["haiku_share_mixed"]) * base
    bedrock = _answer_cost_for(
        inp, inp["bedrock_haiku55_in"], inp["bedrock_haiku55_out"],
        inp["anthropic_haiku55_cache_read"] * inp["bedrock_haiku55_in"] / inp["anthropic_haiku55_in"])
    hosting = (inp["hosting_active_seconds_per_answer"]
               * (inp["hosting_instance_vcpu"] * inp["replit_cu_per_vcpu_second"]
                  + inp["hosting_instance_ram_gib"] * inp["replit_cu_per_gib_second"])
               * inp["replit_compute_unit_price_per_million"] / 1e6
               + inp["requests_per_answer"] * inp["replit_request_price_per_million"] / 1e6
               + inp["data_per_answer_mb"] / 1024 * inp["replit_egress_per_gib"])
    hs, s_in, h_in = inp["haiku_share_mixed"], inp["anthropic_sonnet55_in"], inp["anthropic_haiku55_in"]
    answer, p_in = {"sonnet": (base, s_in), "mixed": (mixed, hs * h_in + (1 - hs) * s_in), "haiku": (haiku, h_in)}[case]
    users = user_costs(inp, answer, hosting, p_in)
    return {
        "cost_answer_sonnet55": sonnet, "cost_answer_haiku55": haiku, "cost_answer_mixed": mixed,
        "cost_answer_base": base, "cost_answer_bedrock": bedrock, "hosting_per_answer": hosting,
        "cost_answer_case": answer, **users,
        "cost_plus_sub_at_cap_m": inp["fair_use_cap_per_day"] * inp["days_per_month"] * (answer + hosting),
    }


def attach_tokens_m(inp: dict, p_in: float) -> float:
    """Attachment reading cost per Premium user per month, at model input price p_in:
    attachments_per_month_premium*attachment_extra_input_tokens*tokenizer_factor_5x*p_in/1e6"""
    return (inp["attachments_per_month_premium"] * inp["attachment_extra_input_tokens"]
            * inp["tokenizer_factor_5x"] * p_in / 1e6)


def user_costs(inp: dict, answer_cost: float, hosting: float, p_in: float) -> dict:
    """Monthly cost per user when an answer costs `answer_cost` and the model's input price is p_in
    (formulas in unit_costs)."""
    per_answer, d = answer_cost + hosting, inp["days_per_month"]
    voice = inp["voice_min_per_month_premium"] * (inp["stt_vendor1_usd_per_min"] + inp["tts_vendor2_usd_per_min"])
    attach = attach_tokens_m(inp, p_in) + (
        inp["attachments_per_month_premium"] * inp["attachment_size_mb"] / 1024
        * inp["replit_object_storage_per_gib_month"] * inp["attachment_retention_months"])
    return {"voice_m": voice, "attach_m": attach,
            "cost_free_user_m": inp["q_per_day_free_active"] * d * per_answer,
            "cost_plus_sub_m": inp["q_per_day_plus"] * d * per_answer,
            "cost_premium_sub_m": inp["q_per_day_premium"] * d * per_answer + voice + attach}


# -------------------------------------------------------------------------------------------- pricing

def store_price(cost: float, margin: float, fee: float, vat: float) -> float:
    """VAT-inclusive cost-based price: cost/(1-margin) / ((1-fee)/(1+vat)), rounded up to x.99."""
    return roundup_99(cost / (1 - margin) / ((1 - fee) / (1 + vat)))


def countries(inp: dict) -> dict:
    """Country scores (Ruling 9).
    blended_cpi_c = ios_share_c*cpi_ios_c + (1-ios_share_c)*cpi_android_c
    score_c = w_muslim_pop*muslim_pop_m_c/MAX(muslim_pop_m) + w_smartphone*smartphone_pen_c/MAX(smartphone_pen)
            + w_ppp*gdp_ppp_pc_c/MAX(gdp_ppp_pc) + w_inv_cpi*(1/blended_cpi_c)/MAX(1/blended_cpi)
    rank_c = 1 + COUNT(score_j > score_c) + COUNT(j listed before c with score_j = score_c)   (all 15)
    Waves are assigned afterwards by launch_waves(), because they need the sellable flags.
    vat_eff_c = IF(store_collects_vat_c, vat_rate_c, 0)."""
    cpi = {c: inp[f"ios_share_{c}"] * inp[f"cpi_ios_{c}"] + (1 - inp[f"ios_share_{c}"]) * inp[f"cpi_android_{c}"]
           for c in ISO}
    mx = {k: max(inp[f"{k}_{c}"] for c in ISO) for k in ["muslim_pop_m", "smartphone_pen", "gdp_ppp_pc"]}
    mx_inv = max(1 / cpi[c] for c in ISO)
    score = {c: inp["w_muslim_pop"] * inp[f"muslim_pop_m_{c}"] / mx["muslim_pop_m"]
             + inp["w_smartphone"] * inp[f"smartphone_pen_{c}"] / mx["smartphone_pen"]
             + inp["w_ppp"] * inp[f"gdp_ppp_pc_{c}"] / mx["gdp_ppp_pc"]
             + inp["w_inv_cpi"] * (1 / cpi[c]) / mx_inv for c in ISO}
    rank = {c: 1 + sum(score[j] > score[c] for j in ISO)
            + sum(score[j] == score[c] for j in ISO[:ISO.index(c)]) for c in ISO}
    rows = [{"iso2": c, "band": inp[f"band_{c}"], "muslim_pop_m": inp[f"muslim_pop_m_{c}"],
             "blended_cpi": cpi[c], "vat_eff": inp[f"vat_rate_{c}"] if inp[f"store_collects_vat_{c}"] else 0.0,
             "ios_share": inp[f"ios_share_{c}"], "score": score[c], "rank": rank[c]} for c in ISO]
    return {"rows": rows}


def launch_waves(inp: dict, ctry: dict, pr: dict) -> dict:
    """Waves among countries in sellable bands only (Ruling 17); wave 0 = not launched in this case.
    order_c = 1 + COUNT(j in a sellable band with rank_j < rank_c)
    wave_c = IF(sellable_<band of c> = 0, 0, IF(order_c <= wave_size, 1, IF(order_c <= 2*wave_size, 2, 3)))
    live_month_c = INDEX({1, wave2_start_month, wave3_start_month}, wave_c); 0 when wave_c = 0."""
    ws = inp["wave_size"]
    start = {0: 0, 1: 1, 2: inp["wave2_start_month"], 3: inp["wave3_start_month"]}
    selling = [r for r in ctry["rows"] if pr[f"sellable_{r['band']}"]]
    rows = []
    for r in ctry["rows"]:
        order = 1 + sum(j["rank"] < r["rank"] for j in selling)
        wave = 0 if not pr[f"sellable_{r['band']}"] else 1 if order <= ws else 2 if order <= 2 * ws else 3
        rows.append({**r, "wave": wave, "live_month": start[wave]})
    return {"rows": rows, "waves": {r["iso2"]: r["wave"] for r in rows}}


def free_load(inp: dict, cost_free: float, conv: float) -> float:
    """Cost of the free users one subscriber brings along, per subscriber-month:
    IF(conv > 0, cost_free*(1-conv)/conv/(1-free_user_monthly_retention)*monthly_churn, 0)"""
    if conv <= 0:
        return 0.0
    return cost_free * (1 - conv) / conv / (1 - inp["free_user_monthly_retention"]) * inp["monthly_churn"]


def pricing(inp: dict, uc: dict, ctry: dict) -> dict:
    """Prices and margins per tier and band b.
    fee_store = MAX(apple_fee_small_business, google_fee_subscription)
    fee_price = 1 - (1-refund_rate)*((1-fee_store)*(1-sg_bank_fx_spread_pct) - revenuecat_fee_pct)
                (share of the ex-VAT price lost to commission, RevenueCat, refunds and payout FX)
    vat_band_b = SUMPRODUCT(muslim_pop_m, vat_eff) / SUM(muslim_pop_m) over all countries in band b
    conv_b = free_to_paid_conv*conv_mult_b
    load_b = free_load(cost_free_user_m, conv_b)
    full_cost_<tier>_b  = cost_<tier>_sub_m + load_b
    price_cost_<tier>_b = cost_<tier>_sub_m + IF(price_covers_free_users, load_b, 0)
    floor_<tier>_m_b = store_price(price_cost_<tier>_b, target_margin, fee_price, vat_band_b)
    sellable_b         = IF(floor_plus_m_b <= price_ceiling_plus_b, 1, 0)
    premium_sellable_b = IF(AND(sellable_b = 1, floor_premium_m_b <= price_ceiling_premium_b), 1, 0)
    price_<tier>_m_b = IF(tier sellable, IF(price_at_market, price_ceiling_<tier>_b,
                          MIN(MAX(floor, roundup_99(floor*price_mult_b)), price_ceiling_<tier>_b)), floor)
    Known limitation: conversion does not react to price, so a higher list price never loses a buyer here.
    premium_share_b = premium_share_of_subs*premium_sellable_b   (Premium not offered -> those buyers take Plus)
    price_<tier>_y_b = roundup_99(price_<tier>_m_b*annual_months_charged)
    net = price/(1+vat_band_b)*(1-fee_price)
    margin_<tier>_m_b = (net - full_cost)/net;  margin_<tier>_y_b = (net - 12*full_cost)/net"""
    fee_store = max(inp["apple_fee_small_business"], inp["google_fee_subscription"])
    fee_price = 1 - (1 - inp["refund_rate"]) * ((1 - fee_store) * (1 - inp["sg_bank_fx_spread_pct"])
                                                - inp["revenuecat_fee_pct"])
    rows = ctry["rows"]
    vat_band = {b: _wavg([r["muslim_pop_m"] for r in rows if r["band"] == b],
                         [r["vat_eff"] for r in rows if r["band"] == b]) for b in BANDS}
    conv = {b: inp["free_to_paid_conv"] * inp[f"conv_mult_{b}"] for b in BANDS}
    load = {b: free_load(inp, uc["cost_free_user_m"], conv[b]) for b in BANDS}
    covers = _num(inp["price_covers_free_users"])
    out = {"fee_store": fee_store, "fee_price": fee_price, "vat_band": vat_band, "conv": conv, "free_load": load}
    for b in BANDS:
        fl = {t: store_price(uc[f"cost_{t}_sub_m"] + covers * load[b], inp["target_margin"], fee_price, vat_band[b])
              for t in TIERS}
        sell = int(fl["plus"] <= inp[f"price_ceiling_plus_{b}"])
        psell = int(sell and fl["premium"] <= inp[f"price_ceiling_premium_{b}"])
        out[f"sellable_{b}"], out[f"premium_sellable_{b}"] = sell, psell
        out[f"premium_share_{b}"] = inp["premium_share_of_subs"] * psell
        for tier, offered in (("plus", sell), ("premium", psell)):
            floor = fl[tier]
            full = uc[f"cost_{tier}_sub_m"] + load[b]
            ceiling = inp[f"price_ceiling_{tier}_{b}"]
            cost_led = min(max(floor, roundup_99(floor * inp[f"price_mult_{b}"])), ceiling)
            pm = floor if not offered else ceiling if _num(inp["price_at_market"]) else cost_led
            py = roundup_99(pm * inp["annual_months_charged"])
            out[f"floor_{tier}_m_{b}"], out[f"full_cost_{tier}_{b}"] = floor, full
            out[f"price_{tier}_m_{b}"], out[f"price_{tier}_y_{b}"] = pm, py
            for plan, p, months in (("m", pm, 1), ("y", py, 12)):
                net = p / (1 + vat_band[b]) * (1 - fee_price)
                out[f"margin_{tier}_{plan}_{b}"] = (net - months * full) / net
    return out


def payback_factor(months: int, churn: float) -> float:
    """Expected subscriber-months in the payback window: SUM_{k=0..months-1} (1-churn)^k
    = IF(churn > 0, (1-(1-churn)^months)/churn, months)"""
    return (1 - (1 - churn) ** months) / churn if churn > 0 else float(months)


def ad_plan(inp: dict, ctry: dict, pr: dict) -> dict:
    """Which countries ads pay back in (Ruling 30), from each country's own install cost, VAT and store mix.
    b = price group of c;  ps = premium_share_b;  pass needs wave_c > 0
    fee_c   = 1 - (1-refund_rate)*((1 - ios_share_c*apple_fee_small_business - (1-ios_share_c)*google_fee_subscription)
                                   *(1-sg_bank_fx_spread_pct) - revenuecat_fee_pct)
    net_c   = ((1-ps)*price_plus_m_b + ps*price_premium_m_b)/(1+vat_eff_c)*(1-fee_c)
    ad_limit_c = conv_b*(net_c - (1-ps)*full_cost_plus_b - ps*full_cost_premium_b)
                 *payback_factor(payback_months_target, monthly_churn)      (free users count as a cost)
    ad_pass_c  = IF(AND(wave_c > 0, blended_cpi_c <= ad_limit_c), 1, 0)
    A wave's monthly budget goes only to its passing countries, installs in proportion to Muslim population:
    ad_installs_c = IF(ad_pass_c = 1, ad_budget_wave<w>_usd_month*muslim_pop_m_c
                       /SUMPRODUCT(muslim_pop_m*blended_cpi over passing countries of wave w), 0)
    ad_spend_c    = ad_installs_c*blended_cpi_c"""
    payback = payback_factor(inp["payback_months_target"], inp["monthly_churn"])
    rows = []
    for r in ctry["rows"]:
        b, ios = r["band"], r["ios_share"]
        ps = pr[f"premium_share_{b}"]
        fee_store = ios * inp["apple_fee_small_business"] + (1 - ios) * inp["google_fee_subscription"]
        fee = 1 - (1 - inp["refund_rate"]) * ((1 - fee_store) * (1 - inp["sg_bank_fx_spread_pct"])
                                              - inp["revenuecat_fee_pct"])
        net = ((1 - ps) * pr[f"price_plus_m_{b}"] + ps * pr[f"price_premium_m_{b}"]) / (1 + r["vat_eff"]) * (1 - fee)
        limit = pr["conv"][b] * (net - (1 - ps) * pr[f"full_cost_plus_{b}"] - ps * pr[f"full_cost_premium_{b}"]) * payback
        rows.append({**r, "ad_limit": limit, "ad_pass": int(r["wave"] > 0 and r["blended_cpi"] <= limit)})
    for r in rows:
        won = [j for j in rows if j["ad_pass"] and j["wave"] == r["wave"]]
        r["ad_installs"] = (inp[f"ad_budget_wave{r['wave']}_usd_month"] * r["muslim_pop_m"]
                            / sum(j["muslim_pop_m"] * j["blended_cpi"] for j in won)) if r["ad_pass"] else 0.0
        r["ad_spend"] = r["ad_installs"] * r["blended_cpi"]
    return {**ctry, "rows": rows}


def waterfall(inp: dict, uc: dict, pr: dict) -> dict:
    """One Plus monthly subscriber in the hi band (v = vat_band_hi, P = price_plus_m_hi):
    wf_gross = P;  wf_vat = P - P/(1+v);  wf_store_fee = P/(1+v)*fee_store
    wf_cost  = full_cost_plus_hi + P/(1+v)*(fee_price - fee_store)   (free users, RevenueCat, refunds, payout FX)
    pre_tax  = P/(1+v) - wf_store_fee - wf_cost
    wf_tax   = MAX(0, pre_tax)*cit_rate   (headline 17%, before start-up exemption)
    wf_profit = pre_tax - wf_tax"""
    P, v = pr["price_plus_m_hi"], pr["vat_band"]["hi"]
    ex = P / (1 + v)
    fee = ex * pr["fee_store"]
    cost = pr["full_cost_plus_hi"] + ex * (pr["fee_price"] - pr["fee_store"])
    pre = ex - fee - cost
    tax = max(0.0, pre) * inp["cit_rate"]
    return {"wf_gross": P, "wf_vat": P - ex, "wf_store_fee": fee, "wf_cost": cost, "wf_tax": tax,
            "wf_profit": pre - tax}


# ------------------------------------------------------------------------------------------- storage

def storage(inp: dict, tl: dict) -> dict:
    """Database storage (Ruling 2).
    gib[0] = storage_gib_now;  gib[t] = gib[t-1] + IF(t <= L, storage_growth_gb_month_initial,
                                                        storage_growth_gb_month_steady)
    (growth during M0 and M1 at the initial rate, M2 onwards at the steady rate)
    cost[t] = replit_90d_storage/3 + (gib[t] - storage_gib_now)*replit_pg_storage_per_gib_month"""
    gib = [float(inp["storage_gib_now"])]
    for t in range(1, N):
        g = inp["storage_growth_gb_month_initial"] if t <= tl["L"] else inp["storage_growth_gb_month_steady"]
        gib.append(gib[-1] + g)
    cost = [inp["replit_90d_storage"] / 3 + (x - inp["storage_gib_now"]) * inp["replit_pg_storage_per_gib_month"]
            for x in gib]
    return {"gib": gib, "cost": cost}


# ------------------------------------------------------------------------------------- funnel & P&L

def simulate(inp: dict, level: str, tl: dict, uc: dict, pr: dict, ctry: dict, st: dict) -> dict:
    """Monthly P&L and cash for one spend level (lean, base or push).

    Live countries and band blends, per band b and month t:
      live_c[t] = AND(wave_c > 0, m[t] >= live_month_c);  pop_b[t] = SUM(muslim_pop_m_c * live_c[t]) over band b
      vat_b[t], ios_b[t] = pop-weighted averages of vat_eff_c, ios_share_c over live countries of b (0 if none live)
    Advertising (Ruling 30; per-country figures from ad_plan):
      lean: none
      base: spend_b[t] = SUM(ad_spend_c*live_c[t]) over band b, installs likewise from ad_installs_c, plus
            test[t] = IF(AND(m[t] = 3, any country live), ad_test_budget_usd, 0)   (no installs credited)
      push: as base, plus from M4 push_ad_budget_usd_month in the one live country with the highest
            ad_limit_c/blended_cpi_c, whether or not it passes; its installs = budget/blended_cpi_c
    Funnel:
      organic_b[t] = organic_installs_month*organic_weight_b*pop_b[t]/pop_total_b   (pop_total_b = all countries of band b)
      installs_b[t] = ad installs_b[t] + organic_b[t]    (0 before M1)
      new_b[t] = installs_b[t]*conv_b
      mon_b[t] = mon_b[t-1]*(1-monthly_plan_churn) + new_b[t]*(1-annual_share_of_subs)
      annsale_b[t] = new_b[t]*annual_share_of_subs + IF(t >= 12, annsale_b[t-12]*annual_renewal_rate, 0)
      ann_b[t] = SUM(annsale_b[t-11..t]);  subs_b[t] = mon_b[t] + ann_b[t];  subs[t] = SUM_b subs_b[t]
      free[t] = free[t-1]*free_user_monthly_retention + SUM_b installs_b[t]*(1-conv_b)
      team[t] = IF(m[t] >= 1, team_premium_accounts, 0)
      mau[t] = subs[t] + free[t] + team[t] + current_users
    Sales (w = web_share_of_subs; pm_b/py_b = (1-ps)*plus + ps*premium monthly/annual price), computed
    separately for plan = mon (gross = mon_b*pm_b, charges = mon_b) and plan = ann (gross = annsale_b*py_b,
    charges = annsale_b):
      store = (1-w)*gross;  web = w*gross
      vat_amt = gross*vat_b/(1+vat_b)      (web sales bear the same VAT as store sales)
      commission = (store - (1-w)*vat_amt)*fee_store
      stripe = web*(stripe_fee_pct + stripe_intl_card_extra_pct + stripe_fx_fee_pct) + stripe_fee_fixed_usd*w*charges
      store_net = (store - (1-w)*vat_amt - commission)*(1-refund_rate)
      web_net = (web - w*vat_amt)*(1-refund_rate) - stripe
      net_<plan>[t] = SUM_b (store_net + web_net);  mtr[t] = SUM_b SUM_plan (gross - vat_amt)*(1-refund_rate)
    Revenue (P&L): monthly plans in the month of sale; annual plans spread evenly over 12 months of service:
      revenue[t] = net_mon[t] + SUM(net_ann[MAX(0,t-11)..t])/12
      (deferred revenue left at the end of the window is reported in trace, not in y1 revenue)
    Cash receipts:
      apple_sale[t] = SUM_b SUM_plan store_net*ios_b;  google_sale[t] = SUM_b SUM_plan store_net*(1-ios_b)
      apple_cash = delay(apple_sale, payout_lag_months(apple_payout_lag_days)); google likewise
      receipts[t] = apple_cash + google_cash + SUM_b SUM_plan web_net   (annual plans: full price at sale;
                    Stripe settles in the same month)
    Costs:
      prem_subs[t] = SUM_b subs_b[t]*premium_share_b
      users[t] = (subs[t]-prem_subs[t])*cost_plus_sub_m + prem_subs[t]*cost_premium_sub_m + free[t]*cost_free_user_m
                 + replit_90d_answers/3*(cost_answer_case + hosting_per_answer)   (today's web users)
      team_cost[t] = team[t]*cost_premium_sub_m
      platform[t] = replit_core_monthly + (replit_90d_hosting + replit_90d_traffic)/3
      db_compute[t] = IF(m[t] >= 1, db_active_hours_month*replit_pg_compute_per_hour, 0)   (before launch: in platform)
      storage[t]  = storage cost (see storage())
      replit_credit[t] = -MIN(replit_credits_available_to_iqra, answers[t]*hosting_per_answer
                              + (replit_90d_hosting + replit_90d_traffic)/3 + db_compute[t] + storage[t])
      resend[t] = IF(mau[t]*emails_per_mau_month > resend_free_emails_month, resend_pro_monthly, 0)
      revenuecat[t] = IF(mtr[t] >= revenuecat_free_threshold_usd, revenuecat_fee_pct*mtr[t], 0)
      bank[t] = sg_bank_business_account_monthly_fee_sgd/usd_sgd
      admin[t] = (acra_annual_return_fee_sgd + corp_secretary_sgd_year + accounting_tax_filing_sgd_year)
                 /12/usd_sgd
      payout[t] = sg_bank_fx_spread_pct*(apple_cash + google_cash)
                  + sg_bank_inward_tt_fee_sgd/usd_sgd*(IF(apple_cash > 0,1,0) + IF(google_cash > 0,1,0))
      people[t] = scholar_review_usd_month + founder_salary_usd_month
      hired[t] = IF(OR(hired[t-1], subs[t] >= hire_threshold_subs), 1, 0)
      hire[t] = hired[t]*(bd_hire_salary_usd_month + sg_to_bd_swift_fee_sgd/usd_sgd
                          + sg_to_bd_swift_agent_fee_usd)
      marketing[t] = SUM_b spend_b[t] + test[t]
      one_off[t] = IF(t = 0, apple_dev_usd_year + google_play_usd_once + legal_setup_usd, 0)
                   + IF(t = 12, apple_dev_usd_year, 0)      (Dec 2027 renewal)
      costs[t] = sum of the lines above
    profit[t] = revenue[t] - costs[t];  cash_flow[t] = receipts[t] - costs[t];  cum_cash = running sum
    peak_cash = -MIN(0, MIN(cum_cash))
    breakeven_month = sustained_month(profit): first month from which every month through M12 is profitable
    cum_cash_positive_month = sustained_month(cum_cash): first month from which all cash put in is paid back
    (both 0 = not within the forecast)"""
    m, L = tl["m"], tl["L"]
    rows = ctry["rows"]
    w, a = inp["web_share_of_subs"], inp["annual_share_of_subs"]
    conv, refund = pr["conv"], inp["refund_rate"]
    fee_store = pr["fee_store"]
    cost_plus, cost_prem = uc["cost_plus_sub_m"], uc["cost_premium_sub_m"]
    stripe_pct = inp["stripe_fee_pct"] + inp["stripe_intl_card_extra_pct"] + inp["stripe_fx_fee_pct"]
    usd_sgd = inp["usd_sgd"]

    pop_total = {b: sum(r["muslim_pop_m"] for r in rows if r["band"] == b) for b in BANDS}

    S = {k: [0.0] * N for k in ["subs", "prem_subs", "free", "team", "mau", "revenue", "mtr", "apple_sale", "google_sale",
                                "web_net", "marketing", "installs", "gross",
                                "net_mon", "net_ann", "ex_mon", "ex_ann", "ad_test", "hired"]}
    band = {b: {k: [0.0] * N for k in ["pop", "vat", "ios", "spend", "paid", "installs", "new", "mon",
                                       "annsale", "ann", "subs"]} for b in BANDS}
    for t in range(N):
        for b in BANDS:
            live = [r for r in rows if r["band"] == b and r["wave"] > 0 and m[t] >= r["live_month"]]
            pops = [r["muslim_pop_m"] for r in live]
            B = band[b]
            B["pop"][t] = sum(pops)
            B["vat"][t] = _wavg(pops, [r["vat_eff"] for r in live])
            B["ios"][t] = _wavg(pops, [r["ios_share"] for r in live])
            if level != "lean":
                B["spend"][t] = sum(r["ad_spend"] for r in live)
                B["paid"][t] = sum(r["ad_installs"] for r in live)
        on_sale = [r for r in rows if r["wave"] > 0 and m[t] >= r["live_month"]]
        if level != "lean" and m[t] == 3 and on_sale:
            S["marketing"][t] += inp["ad_test_budget_usd"]
            S["ad_test"][t] = inp["ad_test_budget_usd"]
        if level == "push" and m[t] >= 4 and on_sale:
            best = max(on_sale, key=lambda r: r["ad_limit"] / r["blended_cpi"])  # first listed wins a tie
            band[best["band"]]["spend"][t] += inp["push_ad_budget_usd_month"]
            band[best["band"]]["paid"][t] += inp["push_ad_budget_usd_month"] / best["blended_cpi"]
        for b in BANDS:
            B, ps = band[b], pr[f"premium_share_{b}"]
            organic = inp["organic_installs_month"] * inp[f"organic_weight_{b}"] * B["pop"][t] / pop_total[b]
            B["installs"][t] = B["paid"][t] + organic
            B["new"][t] = B["installs"][t] * conv[b]
            prev_mon = B["mon"][t - 1] if t > 0 else 0.0
            B["mon"][t] = prev_mon * (1 - inp["monthly_plan_churn"]) + B["new"][t] * (1 - a)
            B["annsale"][t] = B["new"][t] * a + (B["annsale"][t - 12] * inp["annual_renewal_rate"] if t >= 12 else 0)
            B["ann"][t] = sum(B["annsale"][max(0, t - 11):t + 1])
            B["subs"][t] = B["mon"][t] + B["ann"][t]
            pm = (1 - ps) * pr[f"price_plus_m_{b}"] + ps * pr[f"price_premium_m_{b}"]
            py = (1 - ps) * pr[f"price_plus_y_{b}"] + ps * pr[f"price_premium_y_{b}"]
            vat = B["vat"][t]
            for plan, gross, charges in (("mon", B["mon"][t] * pm, B["mon"][t]),
                                         ("ann", B["annsale"][t] * py, B["annsale"][t])):
                store, web = (1 - w) * gross, w * gross
                vat_amt = gross * vat / (1 + vat)
                commission = (store - (1 - w) * vat_amt) * fee_store
                stripe = web * stripe_pct + inp["stripe_fee_fixed_usd"] * w * charges
                store_net = (store - (1 - w) * vat_amt - commission) * (1 - refund)
                web_net = (web - w * vat_amt) * (1 - refund) - stripe
                S["gross"][t] += gross
                S["mtr"][t] += (gross - vat_amt) * (1 - refund)
                S[f"ex_{plan}"][t] += gross - vat_amt
                S["apple_sale"][t] += store_net * B["ios"][t]
                S["google_sale"][t] += store_net * (1 - B["ios"][t])
                S["web_net"][t] += web_net
                S[f"net_{plan}"][t] += store_net + web_net
            S["marketing"][t] += B["spend"][t]
            S["installs"][t] += B["installs"][t]
            S["subs"][t] += B["subs"][t]
            S["prem_subs"][t] += B["subs"][t] * ps
        S["free"][t] = (S["free"][t - 1] if t > 0 else 0.0) * inp["free_user_monthly_retention"] \
            + sum(band[b]["installs"][t] * (1 - conv[b]) for b in BANDS)
        S["team"][t] = inp["team_premium_accounts"] if m[t] >= 1 else 0.0
        S["mau"][t] = S["subs"][t] + S["free"][t] + S["team"][t] + inp["current_users"]

    # annual plans: cash at sale, revenue recognised evenly over the 12 months of service
    S["revenue"] = [S["net_mon"][t] + sum(S["net_ann"][max(0, t - 11):t + 1]) / 12 for t in range(N)]
    S["deferred_revenue_end"] = sum(S["net_ann"][k] * (k + 12 - N) / 12 for k in range(N) if k + 12 > N)
    apple_cash = delay(S["apple_sale"], payout_lag_months(inp["apple_payout_lag_days"]))
    google_cash = delay(S["google_sale"], payout_lag_months(inp["google_payout_lag_days"]))
    receipts = [apple_cash[t] + google_cash[t] + S["web_net"][t] for t in range(N)]

    existing = inp["replit_90d_answers"] / 3 * (uc["cost_answer_case"] + uc["hosting_per_answer"])
    lines = {k: [0.0] * N for k in ["users", "team", "platform", "storage", "resend", "revenuecat", "bank",
                                    "admin", "payout", "people", "hire", "marketing", "one_off", "db_compute",
                                    "replit_credit"]}
    answers = [((S["subs"][t] - S["prem_subs"][t]) * inp["q_per_day_plus"] + S["prem_subs"][t] * inp["q_per_day_premium"]
                + S["free"][t] * inp["q_per_day_free_active"] + S["team"][t] * inp["q_per_day_premium"])
               * inp["days_per_month"] + inp["replit_90d_answers"] / 3 for t in range(N)]
    baseline = (inp["replit_90d_hosting"] + inp["replit_90d_traffic"]) / 3
    hired = 0
    for t in range(N):
        lines["users"][t] = ((S["subs"][t] - S["prem_subs"][t]) * cost_plus + S["prem_subs"][t] * cost_prem
                             + S["free"][t] * uc["cost_free_user_m"] + existing)
        lines["team"][t] = S["team"][t] * cost_prem
        lines["platform"][t] = inp["replit_core_monthly"] + baseline
        lines["storage"][t] = st["cost"][t]
        db = inp["db_active_hours_month"] * inp["replit_pg_compute_per_hour"] if m[t] >= 1 else 0.0
        lines["db_compute"][t] = db
        usage = answers[t] * uc["hosting_per_answer"] + baseline + db + st["cost"][t]
        lines["replit_credit"][t] = -min(inp["replit_credits_available_to_iqra"], usage)
        lines["resend"][t] = (inp["resend_pro_monthly"]
                              if S["mau"][t] * inp["emails_per_mau_month"] > inp["resend_free_emails_month"] else 0.0)
        lines["revenuecat"][t] = (inp["revenuecat_fee_pct"] * S["mtr"][t]
                                  if S["mtr"][t] >= inp["revenuecat_free_threshold_usd"] else 0.0)
        lines["bank"][t] = inp["sg_bank_business_account_monthly_fee_sgd"] / usd_sgd
        lines["admin"][t] = (inp["acra_annual_return_fee_sgd"] + inp["corp_secretary_sgd_year"]
                             + inp["accounting_tax_filing_sgd_year"]) / 12 / usd_sgd
        lines["payout"][t] = (inp["sg_bank_fx_spread_pct"] * (apple_cash[t] + google_cash[t])
                              + inp["sg_bank_inward_tt_fee_sgd"] / usd_sgd
                              * ((1 if apple_cash[t] > 0 else 0) + (1 if google_cash[t] > 0 else 0)))
        lines["people"][t] = inp["scholar_review_usd_month"] + inp["founder_salary_usd_month"]
        hired = 1 if (hired or S["subs"][t] >= inp["hire_threshold_subs"]) else 0
        S["hired"][t] = hired
        lines["hire"][t] = hired * (inp["bd_hire_salary_usd_month"] + inp["sg_to_bd_swift_fee_sgd"] / usd_sgd
                                    + inp["sg_to_bd_swift_agent_fee_usd"])
        lines["marketing"][t] = S["marketing"][t]
        lines["one_off"][t] = ((inp["apple_dev_usd_year"] + inp["google_play_usd_once"] + inp["legal_setup_usd"]
                                if t == 0 else 0.0) + (inp["apple_dev_usd_year"] if t == 12 else 0.0))
    costs = [sum(lines[k][t] for k in lines) for t in range(N)]
    profit = [S["revenue"][t] - costs[t] for t in range(N)]
    cash_flow = [receipts[t] - costs[t] for t in range(N)]
    cum, run = [], 0.0
    for x in cash_flow:
        run += x
        cum.append(run)
    return {**S, "band": band, "lines": lines, "costs": costs, "profit": profit, "receipts": receipts,
            "apple_cash": apple_cash, "google_cash": google_cash, "cash_flow": cash_flow, "cum_cash": cum,
            "peak_cash": -min(0.0, min(cum)), "breakeven_month": sustained_month(profit, m),
            "cum_cash_positive_month": sustained_month(cum, m), "answers": answers}


# ------------------------------------------------------------------- subscribers that cover the month's costs

BE_CASES = ["normal", "fee", "busy", "worst"]
NEVER = "No number is enough"   # month-by-month rows show this text where no number of subscribers covers the costs


def breakeven_subs(inp: dict, tr: dict, fee: float, use: float = 1, hires: float = 0, profit: float = 0,
                   free_use: float = 1, t: int = N - 1, gst: float = 0, pay: float = 0) -> dict:
    """The public answer: fixed costs, income, variable costs and what is left per subscriber, and subscribers needed."""
    return {k: v for k, v in _breakeven_parts(inp, tr, fee, use, hires, profit, free_use, t, gst, pay).items() if k in BE_KEYS}


BE_KEYS = ("fixed", "income", "variable", "left", "subs")


def _breakeven_parts(inp, tr, fee, use, hires, profit, free_use, t, gst, pay) -> dict:
    """Paying subscribers needed so that a month's income covers its costs (Ruling 39).
    fee = the stores' commission; use = times the planned questions and voice minutes of subscribers and of the free
    team accounts; hires = people paid in Bangladesh; profit = wanted profit a month, after full company tax;
    free_use = times the planned cost of the free users; gst = Singapore GST that overseas suppliers add (Ruling 40e);
    pay = extra monthly pay, added to the costs to cover.
    One subscriber is the average one in the forecast's last month z: same countries, plans, prices and free users.
      premium(use) = use*(cost_premium_sub_m - attach_m) + attach_m        (attachments are not multiplied)
      ex   = (ex_mon[z] + SUM(ex_ann[z-11..z])/12)/subs[z]                 (price before VAT, yearly plans spread)
      comm(f) = f*(1-web_share_of_subs)*ex
      card = ex - comm(fee_store) - refund_rate*(ex - comm(fee_store)) - revenue[z]/subs[z]      (website card fees)
      income = ex - comm(fee) - card
      users  = ((subs[z]-prem_subs[z])*use*cost_plus_sub_m + prem_subs[z]*premium(use))/subs[z]
      free   = free_use*free[z]*cost_free_user_m/subs[z]
      refund = refund_rate*(ex - comm(fee))
      fx     = sg_bank_fx_spread_pct*(apple_cash[z] + google_cash[z])/subs[z]*(1-fee)/(1-fee_store)
      tracked = mtr[z]/subs[z]                                             (sales RevenueCat counts)
      each   = income - users - free - refund - fx
    Fixed costs of month t, without one-off set-up costs and the ad test, Apple's yearly fee spread over 12 months:
      fixed = team[t]*premium(use) + replit_90d_answers/3*(cost_answer_case + hosting_per_answer) + platform + db_compute
              + storage + replit_credit + resend + bank + admin + people + (marketing - ad_test) + apple_dev_usd_year/12
              + hires*(bd_hire_salary_usd_month + sg_to_bd_swift_fee_sgd/usd_sgd + sg_to_bd_swift_agent_fee_usd)
    wires = 2*sg_bank_inward_tt_fee_sgd/usd_sgd   (one transfer from Apple, one from Google, shared by all subscribers)
    overseas = team[t]*premium(use) + today's web users + platform + db_compute + storage + replit_credit + resend
               + (marketing - ad_test) + apple_dev_usd_year/12      (bills from suppliers outside Singapore)
    with gst > 0: fixed += gst*overseas;  users and free *= 1 + gst
    need  = fixed + wires + pay + profit/(1-cit_rate)
    subs(e) = IF(e <= 0, 0, ROUNDUP(need/e, 0));  0 = no number of subscribers is enough
    rcat  = IF(subs(each)*tracked >= revenuecat_free_threshold_usd, revenuecat_fee_pct*tracked, 0)
    result = subs(each - rcat)
    variable = users + free + refund + fx + rcat + wires/result;  left = income - variable
    Prices stay the same in every case. Tax is on profit, so it is zero when profit = 0."""
    b, uc, z, w, refund = tr["base"], tr["unit"], N - 1, inp["web_share_of_subs"], inp["refund_rate"]
    n = b["subs"][z]
    per = lambda x: x / n if n > 0 else 0.0
    premium = use * (uc["cost_premium_sub_m"] - uc["attach_m"]) + uc["attach_m"]
    ex = per(b["ex_mon"][z] + sum(b["ex_ann"][z - 11:z + 1]) / 12)
    now = tr["pricing"]["fee_store"]
    comm, comm_now = fee * (1 - w) * ex, now * (1 - w) * ex
    card = (ex - comm_now) * (1 - refund) - per(b["revenue"][z])
    income = ex - comm - card
    users = per((n - b["prem_subs"][z]) * use * uc["cost_plus_sub_m"] + b["prem_subs"][z] * premium)
    free = per(b["free"][z] * uc["cost_free_user_m"]) * free_use
    fx = inp["sg_bank_fx_spread_pct"] * per(b["apple_cash"][z] + b["google_cash"][z]) * (1 - fee) / (1 - now)
    overseas = (b["team"][t] * premium
                + inp["replit_90d_answers"] / 3 * (uc["cost_answer_case"] + uc["hosting_per_answer"])
                + sum(b["lines"][k][t] for k in ("platform", "db_compute", "storage", "replit_credit", "resend", "marketing"))
                - b["ad_test"][t] + inp["apple_dev_usd_year"] / 12)
    overseas_each = users + free
    users, free = users * (1 + gst), free * (1 + gst)
    variable = users + free + refund * (ex - comm) + fx
    fixed = (overseas * (1 + gst) + sum(b["lines"][k][t] for k in ("bank", "admin", "people"))
             + hires * (inp["bd_hire_salary_usd_month"] + inp["sg_to_bd_swift_fee_sgd"] / inp["usd_sgd"]
                        + inp["sg_to_bd_swift_agent_fee_usd"]))
    wires = 2 * inp["sg_bank_inward_tt_fee_sgd"] / inp["usd_sgd"]
    need = fixed + wires + pay + profit / (1 - inp["cit_rate"])
    subs = lambda each: roundup_whole(need / each) if each > 0 else 0.0
    tracked = per(b["mtr"][z])
    if subs(income - variable) * tracked >= inp["revenuecat_free_threshold_usd"]:
        variable += inp["revenuecat_fee_pct"] * tracked
    needed = subs(income - variable)
    variable += wires / needed if needed else 0.0
    return {"fixed": fixed, "income": income, "variable": variable, "left": income - variable, "subs": needed,
            "overseas": overseas, "overseas_each": overseas_each}


AFTER = 60   # months after launch that the steady-installs extension runs to


def after_forecast(inp: dict, tr: dict) -> dict:
    """Paying subscribers after the forecast if each month brings as many new subscribers as its last month.
    Churn, the yearly share and renewals are the same in every price group, so the sums run on totals:
      new = SUM_b new_b[z];  mon[t] = mon[t-1]*(1-monthly_plan_churn) + new*(1-annual_share_of_subs)
      annsale[t] = new*annual_share_of_subs + annsale[t-12]*annual_renewal_rate;  subs[t] = mon[t] + SUM(annsale[t-11..t])
    subs[0] is month 12 (the forecast's last month), subs[AFTER-12] is month AFTER.
      limit = IF(OR(monthly_plan_churn <= 0, annual_renewal_rate >= 1), 0,
                 new*(1-annual_share_of_subs)/monthly_plan_churn + 12*new*annual_share_of_subs/(1-annual_renewal_rate))"""
    band, z = tr["base"]["band"], N - 1
    c, a, r = inp["monthly_plan_churn"], inp["annual_share_of_subs"], inp["annual_renewal_rate"]
    new = sum(band[b]["new"][z] for b in BANDS)
    mon = [sum(band[b]["mon"][z] for b in BANDS)]
    sale = [sum(band[b]["annsale"][t] for b in BANDS) for t in range(N)]
    for _ in range(AFTER - 12):
        mon.append(mon[-1] * (1 - c) + new * (1 - a))
        sale.append(new * a + sale[-12] * r)
    subs = [m + sum(sale[z + i - 11:z + i + 1]) for i, m in enumerate(mon)]
    limit = 0.0 if c <= 0 or r >= 1 else new * (1 - a) / c + 12 * new * a / (1 - r)
    return {"subs": subs, "limit": limit}


def breakeven(inp: dict, tr: dict) -> dict:
    """The four cases and the month-by-month rows (h[t] = 1 if the forecast already pays a hire in month t).
    normal: fee_store, planned use, h;  fee: apple_fee_standard for both stores;
    busy: the same with worst_usage_multiplier;  worst: the same with one more hire
    be_subs_month[t], be_worst_subs_month[t] = NEVER where no number of subscribers is enough
    be_gap_month[t] = IF(be_subs_month[t] = NEVER, NEVER, ROUND(subs[t], 0) - be_subs_month[t])
    be_premium_low_left = what one yearly Premium subscriber in lower-income countries leaves a month in the busy case:
        price_premium_y_low/12/(1+vat_band_low)*(1-refund_rate)*((1-apple_fee_standard)*(1-sg_bank_fx_spread_pct)
        - revenuecat_fee_pct) - premium(worst_usage_multiplier)       (its free users not counted)
    be_sonnet_left = normal income and variable costs per subscriber, with Sonnet's costs per user."""
    high, busy, hired = inp["apple_fee_standard"], inp["worst_usage_multiplier"], tr["base"]["hired"]
    case = {"normal": (tr["pricing"]["fee_store"], 1, 0), "fee": (high, 1, 0), "busy": (high, busy, 0), "worst": (high, busy, 1)}
    at = lambda c, t=N - 1: breakeven_subs(inp, tr, case[c][0], case[c][1], hired[t] + case[c][2], t=t)
    out = {f"be_{k}_{c}": v for c in BE_CASES for k, v in at(c).items()}
    normal, worst = [at("normal", t) for t in range(N)], [at("worst", t) for t in range(N)]
    say = lambda rows: [x["subs"] or NEVER for x in rows]
    out |= {"be_costs_month": [x["fixed"] for x in normal], "be_subs_month": say(normal),
            "be_worst_costs_month": [x["fixed"] for x in worst], "be_worst_subs_month": say(worst)}
    out["be_gap_month"] = [NEVER if x == NEVER else excel_round(n) - x for n, x in zip(tr["base"]["subs"], out["be_subs_month"])]
    uc, b = tr["unit"], tr["base"]
    out["be_premium_low_left"] = (
        tr["pricing"]["price_premium_y_low"] / 12 / (1 + tr["pricing"]["vat_band"]["low"]) * (1 - inp["refund_rate"])
        * ((1 - high) * (1 - inp["sg_bank_fx_spread_pct"]) - inp["revenuecat_fee_pct"])
        - busy * (uc["cost_premium_sub_m"] - uc["attach_m"]) - uc["attach_m"])
    s, n = unit_costs(inp, "sonnet"), b["subs"][N - 1]
    extra = ((n - b["prem_subs"][N - 1]) * (s["cost_plus_sub_m"] - uc["cost_plus_sub_m"])
             + b["prem_subs"][N - 1] * (s["cost_premium_sub_m"] - uc["cost_premium_sub_m"])
             + b["free"][N - 1] * (s["cost_free_user_m"] - uc["cost_free_user_m"]))
    out["be_sonnet_left"] = out["be_left_normal"] - (extra / n if n > 0 else 0.0)

    # what the plan leaves out (Ruling 40)
    more = lambda c, **k: breakeven_subs(inp, tr, case[c][0], case[c][1], hired[N - 1] + case[c][2], **k)["subs"]
    step = more("normal", pay=inp["pay_step_usd_month"])
    out["be_pay_step"] = step - out["be_subs_normal"] if step and out["be_subs_normal"] else 0.0
    out["be_subs_busy_free"], out["be_subs_worst_free"] = more("busy", free_use=busy), more("worst", free_use=busy)
    out["be_subs_worst_eor"] = more("worst", pay=(hired[N - 1] + 1) * inp["eor_bd_monthly_fee_usd"])
    out["be_subs_gst"] = more("normal", gst=inp["gst_rate"])
    p = _breakeven_parts(inp, tr, *case["normal"][:2], hired[N - 1], 0, 1, N - 1, 0, 0)
    out["be_gst_month"] = inp["gst_rate"] * (p["overseas"] + p["overseas_each"] * out["be_subs_normal"])
    ext = after_forecast(inp, tr)
    out["be_subs_m24"], out["be_subs_m60"], out["be_subs_limit"] = ext["subs"][12], ext["subs"][AFTER - 12], ext["limit"]
    for c in BE_CASES:
        need = out[f"be_subs_{c}"]
        out[f"be_reach_{c}"] = next((12 + i for i, x in enumerate(ext["subs"]) if need and x >= need), 0)
    return out


# ------------------------------------------------------------------------------------------------ tax

def _exempt(ch: float, cap1: float, pct1: float, cap2: float, pct2: float) -> float:
    return pct1 * min(ch, cap1) + pct2 * min(max(ch - cap1, 0.0), cap2)


def sg_tax_sgd(chargeable_sgd: float, inp: dict, ya_index: int) -> float:
    """Singapore corporate tax in SGD for one Year of Assessment (ya_index 1 = first YA, YA2027).
    ch = MAX(0, chargeable_sgd)
    exempt = IF(ya_index <= startup_exemption_years,
                startup_tier1_pct*MIN(ch, tier1_cap) + startup_tier2_pct*MIN(MAX(ch - tier1_cap, 0), tier2_cap),
                same with partial_exemption_* tiers)
    tax = cit_rate*(ch - exempt); for YA2027 only: tax - MIN(tax*cit_rebate_ya2027, cit_rebate_cap_sgd_ya2027)."""
    ch = max(0.0, chargeable_sgd)
    pre = "startup" if ya_index <= inp["startup_exemption_years"] else "partial"
    ex = _exempt(ch, inp[f"{pre}_exemption_tier1_cap_sgd"], inp[f"{pre}_exemption_tier1_pct"],
                 inp[f"{pre}_exemption_tier2_cap_sgd"], inp[f"{pre}_exemption_tier2_pct"])
    tax = inp["cit_rate"] * (ch - ex)
    if ya_index == 1:
        tax -= min(tax * inp["cit_rebate_ya2027"], inp["cit_rebate_cap_sgd_ya2027"])
    return tax


def tax_by_year(profit: list, inp: dict) -> dict:
    """Tax per financial year, FYE 31 Dec (Ruling 6). Amounts USD; caps are SGD via usd_sgd.
    FY2026 = profit[0] (Dec 2026)          -> YA2027 (ya 1): tax26 = sg_tax_sgd(MAX(0,p26)*usd_sgd, 1)/usd_sgd
    loss26 = MAX(0, -p26)
    FY2027 = SUM(profit[1..12]) (Jan-Dec 2027) -> YA2028 (ya 2):
             tax27 = sg_tax_sgd(MAX(0, p27 - loss26)*usd_sgd, 2)/usd_sgd
    eff27 = IF(p27 > 0, tax27/p27, 0)
    M12 (index 13, Jan 2028, FY2028) shown at FY2027's effective rate: tax_m12 = MAX(0, profit[13])*eff27
    total = tax26 + tax27 + tax_m12 (never negative)."""
    fx = inp["usd_sgd"]
    p26 = profit[0]
    tax26 = sg_tax_sgd(max(0.0, p26) * fx, inp, 1) / fx
    loss26 = max(0.0, -p26)
    p27 = sum(profit[1:13])
    tax27 = sg_tax_sgd(max(0.0, p27 - loss26) * fx, inp, 2) / fx
    eff27 = tax27 / p27 if p27 > 0 else 0.0
    tax_m12 = max(0.0, profit[13]) * eff27
    return {"tax_fy2026": tax26, "tax_fy2027": tax27, "eff_fy2027": eff27, "tax_m12": tax_m12,
            "total": tax26 + tax27 + tax_m12}


# ------------------------------------------------------------------------------------------ scenarios

def scenarios(inp: dict, tl: dict, uc: dict, st: dict, base: dict) -> dict:
    """Infrastructure comparison: total running cost per month, swapping only the AI and hosting lines.
    Every scenario uses the plan's (haiku case) Base volumes, so they compare like for like. replit_sonnet is
    the earlier setup, haiku is the plan, and AWS runs Haiku on Bedrock. (The mixed_/sonnet_ outputs
    of compute() are different: there prices, launched bands and volumes change with the model too.)
    For each month t from M1 to M12, with ans[t] = answers served and prem[t] = prem_subs[t] + team[t]:
      ai(c, p) = ans[t]*c + prem[t]*attach_tokens_m(p)
      plan_ai     = ai(cost_answer_haiku55, anthropic_haiku55_in)
      replit_host = ans[t]*hosting_per_answer + platform[t] + db_compute[t] + storage[t] + replit_credit[t]
      haiku = costs[t]
      replit_sonnet = costs[t] - plan_ai + ai(cost_per_answer_measured, anthropic_sonnet55_in)
      mixed = costs[t] - plan_ai + ai(cost_answer_mixed, haiku_share_mixed*anthropic_haiku55_in
                                                           + (1-haiku_share_mixed)*anthropic_sonnet55_in)
      aws_host = aws_fargate_tasks*aws_hours_month*(aws_task_vcpu*aws_fargate_vcpu_hour
                   + aws_task_mem_gb*aws_fargate_gb_hour)
                 + aws_rds_pg_db_t4g_medium_hour*aws_hours_month + gib[t]*aws_rds_gp3_per_gb_month
                 + aws_s3_gb*aws_s3_standard_per_gb_month + ans[t]*data_per_answer_mb/1024*aws_egress_per_gb
      aws_ai = ai(cost_answer_bedrock, bedrock_haiku55_in)
      aws_nocredits = costs[t] - plan_ai - replit_host + aws_ai + aws_host
      billable = aws_host + IF(aws_bedrock_credit_eligible, aws_ai, 0)
      used[t] = IF(m[t] <= aws_activate_credit_validity_months, MIN(left[t-1], billable), 0)
      left[t] = left[t-1] - used[t], starting from aws_credits_usd_scenario
      aws_credits = aws_nocredits - used[t]
    scen_cost_m12_* = month 12;  scen_cost_y1_* = SUM over M1..M12
    aws_credits_runout_month = first month with left[t] = 0 (0 = not within the year)."""
    hs, sonnet_in, haiku_in = inp["haiku_share_mixed"], inp["anthropic_sonnet55_in"], inp["anthropic_haiku55_in"]
    ans, lines = base["answers"], base["lines"]
    rows = {k: [] for k in ["replit_sonnet", "haiku", "mixed", "aws_credits", "aws_nocredits"]}
    left, runout = inp["aws_credits_usd_scenario"], 0
    for t, month in enumerate(tl["m"]):
        if not 1 <= month <= 12:
            continue

        def ai(answer_cost, p_in):
            return ans[t] * answer_cost + (base["prem_subs"][t] + base["team"][t]) * attach_tokens_m(inp, p_in)

        cost = base["costs"][t]
        plan_ai = ai(uc["cost_answer_haiku55"], haiku_in)
        replit_host = ans[t] * uc["hosting_per_answer"] + sum(
            lines[k][t] for k in ["platform", "db_compute", "storage", "replit_credit"])
        aws_host = (inp["aws_fargate_tasks"] * inp["aws_hours_month"]
                    * (inp["aws_task_vcpu"] * inp["aws_fargate_vcpu_hour"]
                       + inp["aws_task_mem_gb"] * inp["aws_fargate_gb_hour"])
                    + inp["aws_rds_pg_db_t4g_medium_hour"] * inp["aws_hours_month"]
                    + st["gib"][t] * inp["aws_rds_gp3_per_gb_month"]
                    + inp["aws_s3_gb"] * inp["aws_s3_standard_per_gb_month"]
                    + ans[t] * inp["data_per_answer_mb"] / 1024 * inp["aws_egress_per_gb"])
        aws_ai = ai(uc["cost_answer_bedrock"], inp["bedrock_haiku55_in"])
        billable = aws_host + (aws_ai if _num(inp["aws_bedrock_credit_eligible"]) else 0.0)
        used = min(left, billable) if month <= inp["aws_activate_credit_validity_months"] else 0.0
        left -= used
        if left == 0 and runout == 0:
            runout = month
        nocred = cost - plan_ai - replit_host + aws_ai + aws_host
        rows["haiku"].append(cost)
        rows["replit_sonnet"].append(cost - plan_ai + ai(uc["cost_answer_base"], sonnet_in))
        rows["mixed"].append(cost - plan_ai + ai(uc["cost_answer_mixed"], hs * haiku_in + (1 - hs) * sonnet_in))
        rows["aws_nocredits"].append(nocred)
        rows["aws_credits"].append(nocred - used)
    return ({f"scen_cost_m12_{k}": v[-1] for k, v in rows.items()} | {f"scen_cost_y1_{k}": sum(v) for k, v in rows.items()}
            | {"aws_credits_runout_month": runout})


# ------------------------------------------------------------------------------------------------ API

def api(inp: dict, uc: dict) -> dict:
    """IQRA API (upside, not in the P&L totals).
    API answers run on Sonnet:
    api_floor_per_1k = ROUNDUP((MAX(cost_per_answer_measured, cost_answer_sonnet55) + hosting_per_answer)*1000/(1-target_margin)
                       /(1 - stripe_fee_pct - stripe_intl_card_extra_pct - stripe_fx_fee_pct), 0)
    api_price_per_1k = MAX(api_floor_per_1k, api_list_price_per_1k)   (Ruling 27)
    customers(m) = IF(m >= api_start_month, api_customers_by_m12*(m - api_start_month + 1)/(12 - api_start_month + 1), 0)
    api_y1_revenue = SUM over m = 1..12 of customers(m)*api_answers_per_customer_month*api_price_per_1k/1000
    (gross billings before Stripe fees)."""
    stripe = inp["stripe_fee_pct"] + inp["stripe_intl_card_extra_pct"] + inp["stripe_fx_fee_pct"]
    answer = max(inp["cost_per_answer_measured"], uc["cost_answer_sonnet55"])
    floor = roundup_whole((answer + uc["hosting_per_answer"]) * 1000
                          / (1 - inp["target_margin"]) / (1 - stripe))
    price = max(floor, float(inp["api_list_price_per_1k"]))
    s = inp["api_start_month"]
    rev = sum((inp["api_customers_by_m12"] * (m - s + 1) / (12 - s + 1) if m >= s else 0.0)
              * inp["api_answers_per_customer_month"] * price / 1000 for m in range(1, 13))
    return {"api_floor_per_1k": floor, "api_price_per_1k": price, "api_y1_revenue": rev}


# ------------------------------------------------------------------------------------------ worst case

WC_MODELS = ["sonnet", "haiku"]
WC_PACKAGES = ["plus_m", "plus_y", "premium_m", "premium_y"]
WC_FIXED = ["team", "webnow", "platform", "db", "storage", "credit", "resend", "ads", "apple", "gst", "admin", "people",
            "plan", "inward"]


def worst_case(inp: dict, tr: dict) -> dict:
    """The worst case (Task 8): one price in every country, every subscriber buys in the stores, the stores take
    wc_store_fee, VAT is wc_vat everywhere, conversion is the lower-income one, and Sonnet's dearer cost per answer.
    Compares Sonnet and Haiku; everything else is fixed. Money arrives in Airwallex Singapore and the profit left after
    Singapore tax goes to Bangladesh as a dividend. All USD a month; yearly plans spread over 12 months.

    wc_conv = free_to_paid_conv*conv_mult_low
    wc_answer_cost_sonnet = MAX(cost_per_answer_measured, cost_answer_sonnet55);  wc_answer_cost_haiku = cost_answer_haiku55
    g = wc_gst_factor = 1 + gst_rate*IF(wc_include_gst, 1, 0)       (GST on what overseas suppliers bill)
    Per model m, user costs as user_costs() with the wc answer cost and m's input price:
      cost_plus_m, cost_premium_m, cost_free_m;  free_load_m = free_load(cost_free_m, wc_conv)
    Per package k with monthly price P (yearly price/12):
      vat = P*wc_vat/(1+wc_vat);  store = wc_store_fee*(P - vat);  refund = refund_rate*(P - vat - store)
      arrives = P - vat - store - refund
      bank = arrives*(airwallex_receive_usd_sgd_global_account_fee_pct + airwallex_fx_margin_usd_sgd_pct)
      rcat = revenuecat_fee_pct*(P - vat)*(1 - refund_rate)       (worst case: always above RevenueCat's free limit)
      users_m_k = cost_<tier>_m*g;  free_m_k = free_load_m*g
      left_m_k = arrives - bank - rcat - users - free
      subs_m_k = IF(left <= 0, 0, ROUNDUP(fixed_m/left, 0))     (0 = never)
      price0_m_k = roundup_99(months*(users + free)/kk), kk = (1-refund_rate)/(1+wc_vat)*((1-wc_store_fee)
                   *(1 - receive fee - fx in) - revenuecat_fee_pct), months = 12 for yearly plans; 0 if kk <= 0
    Fixed costs of model m, from the planned case's month-12 lines z (base spending):
      overseas = team_premium_accounts*cost_premium_m + replit_90d_answers/3*(wc_answer_cost_m + hosting_per_answer)
                 + platform[z] + db_compute[z] + storage[z] + replit_credit[z] + resend[z] + marketing[z] - ad_test[z]
                 + apple_dev_usd_year/12
      gst = (g - 1)*overseas;  plan = airwallex_plan_explore_monthly_fee_sgd/usd_sgd
      inward = wc_store_payouts_month*wc_airwallex_inward_fee_sgd/usd_sgd
      fixed_m = overseas + gst + admin[z] + people[z] + plan + inward      (the DBS bank fee is gone; no hire)
    The planned case's mix in its last month: wp = prem_subs[z]/subs[z], wy = SUM_b ann_b[z]/subs[z] (0 if no subs);
      mix_plus_m = (1-wp)(1-wy), mix_plus_y = (1-wp)wy, mix_premium_m = wp(1-wy), mix_premium_y = wp*wy
      mix_left_m = SUM_k mix_k*left_m_k;  mix_subs_m = IF(mix_left <= 0, 0, ROUNDUP(fixed_m/mix_left, 0))
    API, per 1,000 answers: card = wc_api_price_per_1k*(stripe_fee_pct + stripe_intl_card_extra_pct + stripe_fx_fee_pct)
                 + stripe_fee_fixed_usd*1000/api_answers_per_customer_month      (one charge per customer a month)
      api_cost_m = (wc_answer_cost_m + hosting_per_answer)*1000*g;  api_left_m = price - card - api_cost_m
      api_customers_m = IF(api_left <= 0, 0, ROUNDUP(fixed_m/(api_left*api_answers_per_customer_month/1000), 0))
      api_price0_m = ROUNDUP((api_cost_m + stripe_fee_fixed_usd*1000/api_answers_per_customer_month)/(1 - stripe pct), 0)
    One month at n = wc_example_subs subscribers, in the planned mix:
      pay = n*SUM mix*P;  arrives = n*SUM mix*arrives;  running = n*SUM mix*(bank + rcat + users + free) + fixed_m
      profit = arrives - running;  sg_tax = MAX(0, profit)*wc_cit_rate;  left = profit - sg_tax
      send = IF(left <= 0, 0, left*airwallex_fx_margin_usd_bdt_pct + wc_bd_transfers_month
             *(airwallex_bdt_local_payout_fee_sgd/usd_sgd + wc_bd_bank_inward_fee_bdt/usd_bdt))
      bd_tax = IF(left <= 0, 0, MAX(0, left - send)*wc_bd_dividend_tax_pct);  bd = IF(left <= 0, 0, left - send - bd_tax)"""
    uc, b, z = tr["unit"], tr["base"], N - 1
    host, refund, rc = uc["hosting_per_answer"], inp["refund_rate"], inp["revenuecat_fee_pct"]
    vat, fee, usd_sgd = inp["wc_vat"], inp["wc_store_fee"], inp["usd_sgd"]
    g = 1 + inp["gst_rate"] * _num(inp["wc_include_gst"])
    conv = inp["free_to_paid_conv"] * inp["conv_mult_low"]
    fx_in = inp["airwallex_receive_usd_sgd_global_account_fee_pct"] + inp["airwallex_fx_margin_usd_sgd_pct"]
    out = {"wc_conv": conv, "wc_gst_factor": g}
    months = {"plus_m": 1, "plus_y": 12, "premium_m": 1, "premium_y": 12}
    for k in WC_PACKAGES:
        P = inp[f"wc_price_{k}"] / months[k]
        v = P * vat / (1 + vat)
        store = fee * (P - v)
        ref = refund * (P - v - store)
        arrives = P - v - store - ref
        out |= {f"wc_{k}_price": P, f"wc_{k}_vat": v, f"wc_{k}_store": store, f"wc_{k}_refund": ref,
                f"wc_{k}_arrives": arrives, f"wc_{k}_bank": arrives * fx_in, f"wc_{k}_rcat": rc * (P - v) * (1 - refund)}
    n = b["subs"][z]
    wp = b["prem_subs"][z] / n if n > 0 else 0.0
    wy = sum(b["band"][x]["ann"][z] for x in BANDS) / n if n > 0 else 0.0
    mix = {"plus_m": (1 - wp) * (1 - wy), "plus_y": (1 - wp) * wy, "premium_m": wp * (1 - wy), "premium_y": wp * wy}
    out |= {f"wc_mix_{k}": w for k, w in mix.items()}
    stripe = inp["stripe_fee_pct"] + inp["stripe_intl_card_extra_pct"] + inp["stripe_fx_fee_pct"]
    fixed_charge = inp["stripe_fee_fixed_usd"] * 1000 / inp["api_answers_per_customer_month"]
    out["wc_api_card"] = inp["wc_api_price_per_1k"] * stripe + fixed_charge
    kk = (1 - refund) / (1 + vat) * ((1 - fee) * (1 - fx_in) - rc)
    L = lambda k: b["lines"][k][z]
    shared = {"platform": L("platform"), "db": L("db_compute"), "storage": L("storage"), "credit": L("replit_credit"),
              "resend": L("resend"), "ads": L("marketing") - b["ad_test"][z], "apple": inp["apple_dev_usd_year"] / 12}
    p_in = {"sonnet": inp["anthropic_sonnet55_in"], "haiku": inp["anthropic_haiku55_in"]}
    answer = {"sonnet": max(inp["cost_per_answer_measured"], uc["cost_answer_sonnet55"]), "haiku": uc["cost_answer_haiku55"]}
    for m in WC_MODELS:
        u = user_costs(inp, answer[m], host, p_in[m])
        load = free_load(inp, u["cost_free_user_m"], conv)
        out |= {f"wc_answer_cost_{m}": answer[m], f"wc_{m}_cost_plus": u["cost_plus_sub_m"],
                f"wc_{m}_cost_premium": u["cost_premium_sub_m"], f"wc_{m}_cost_free": u["cost_free_user_m"], f"wc_{m}_free_load": load}
        fx = {"team": inp["team_premium_accounts"] * u["cost_premium_sub_m"],
              "webnow": inp["replit_90d_answers"] / 3 * (answer[m] + host), **shared}
        fx["gst"] = (g - 1) * sum(fx.values())
        fx |= {"admin": L("admin"), "people": L("people"),
               "plan": inp["airwallex_plan_explore_monthly_fee_sgd"] / usd_sgd,
               "inward": inp["wc_store_payouts_month"] * inp["wc_airwallex_inward_fee_sgd"] / usd_sgd}
        fixed = sum(fx[k] for k in WC_FIXED)
        out |= {f"wc_{m}_fix_{k}": fx[k] for k in WC_FIXED} | {f"wc_{m}_fixed": fixed}
        need = lambda left: roundup_whole(fixed / left) if left > 0 else 0.0
        for k in WC_PACKAGES:
            users = u[f"cost_{k.split('_')[0]}_sub_m"] * g
            free = load * g
            left = out[f"wc_{k}_arrives"] - out[f"wc_{k}_bank"] - out[f"wc_{k}_rcat"] - users - free
            out |= {f"wc_{m}_{k}_users": users, f"wc_{m}_{k}_free": free, f"wc_{m}_{k}_left": left,
                    f"wc_{m}_{k}_subs": need(left),
                    f"wc_{m}_{k}_price0": roundup_99(months[k] * (users + free) / kk) if kk > 0 else 0.0}
        mix_left = sum(mix[k] * out[f"wc_{m}_{k}_left"] for k in WC_PACKAGES)
        out |= {f"wc_{m}_mix_left": mix_left, f"wc_{m}_mix_subs": need(mix_left)}
        cost = (answer[m] + host) * 1000 * g
        api_left = inp["wc_api_price_per_1k"] - out["wc_api_card"] - cost
        out |= {f"wc_{m}_api_cost": cost, f"wc_{m}_api_left": api_left,
                f"wc_{m}_api_customers": roundup_whole(fixed / (api_left * inp["api_answers_per_customer_month"] / 1000))
                if api_left > 0 else 0.0,
                f"wc_{m}_api_price0": roundup_whole((cost + fixed_charge) / (1 - stripe))}
        n_ex = inp["wc_example_subs"]
        each = lambda row: n_ex * sum(mix[k] * out[f"wc_{row(k)}"] for k in WC_PACKAGES)
        pay, arrives = each(lambda k: f"{k}_price"), each(lambda k: f"{k}_arrives")
        running = (each(lambda k: f"{k}_bank") + each(lambda k: f"{k}_rcat") + each(lambda k: f"{m}_{k}_users")
                   + each(lambda k: f"{m}_{k}_free") + fixed)
        profit = arrives - running
        tax = max(0.0, profit) * inp["wc_cit_rate"]
        left = profit - tax
        send = (left * inp["airwallex_fx_margin_usd_bdt_pct"] + inp["wc_bd_transfers_month"]
                * (inp["airwallex_bdt_local_payout_fee_sgd"] / usd_sgd + inp["wc_bd_bank_inward_fee_bdt"] / inp["usd_bdt"])) if left > 0 else 0.0
        bd_tax = max(0.0, left - send) * inp["wc_bd_dividend_tax_pct"] if left > 0 else 0.0
        out |= {f"wc_{m}_ex_pay": pay, f"wc_{m}_ex_arrives": arrives, f"wc_{m}_ex_running": running,
                f"wc_{m}_ex_profit": profit, f"wc_{m}_ex_sg_tax": tax, f"wc_{m}_ex_left": left, f"wc_{m}_ex_send": send,
                f"wc_{m}_ex_bd_tax": bd_tax, f"wc_{m}_ex_bd": left - send - bd_tax if left > 0 else 0.0}
    return out


# ------------------------------------------------------------------------------------------------ main

def trace(inp: dict, case: str = "haiku") -> dict:
    """Every intermediate value of one case, for Task 4's row-by-row checks."""
    tl = timeline(inp)
    uc = unit_costs(inp, case)
    scores = countries(inp)
    pr = pricing(inp, uc, scores)
    ctry = ad_plan(inp, launch_waves(inp, scores, pr), pr)
    st = storage(inp, tl)
    sims = {lvl: simulate(inp, lvl, tl, uc, pr, ctry, st) for lvl in LEVELS}
    taxes = {lvl: tax_by_year(sims[lvl]["profit"], inp) for lvl in LEVELS}
    return {"timeline": tl, "unit": uc, "countries": ctry, "pricing": pr, "storage": st, **sims, "tax": taxes}


_PRICES = [f"price_{t}_{p}_{b}" for t in TIERS for p in "my" for b in BANDS]
_FLOORS = [f"floor_{t}_m_{b}" for t in TIERS for b in BANDS]
_FLAGS = [f"{k}_{b}" for k in ("sellable", "premium_sellable") for b in BANDS]
_SERIES = ["revenue", "costs", "profit", "cum_cash", "subs", "mau"]
# outputs repeated for the mixed and sonnet comparisons with a mixed_ / sonnet_ prefix
PER_CASE = (_PRICES + _FLOORS + _FLAGS + [f"series_{k}_base" for k in _SERIES]
            + [f"{k}_{lvl}" for k in ("peak_cash", "breakeven_month", "cum_cash_positive_month", "y1_revenue",
                                        "y1_profit_after_tax")
               for lvl in LEVELS])


def _case_outputs(tr: dict) -> dict:
    uc, pr = tr["unit"], tr["pricing"]
    out = {k: uc[k] for k in ["cost_answer_sonnet55", "cost_answer_haiku55", "cost_answer_mixed",
                              "cost_free_user_m", "cost_plus_sub_m", "cost_premium_sub_m", "cost_plus_sub_at_cap_m"]}
    out |= {k: pr[k] for k in _PRICES + _FLOORS + _FLAGS + [k.replace("price", "margin") for k in _PRICES]}
    for lvl in LEVELS:
        s, tx = tr[lvl], tr["tax"][lvl]
        pre = sum(s["profit"])
        out[f"peak_cash_{lvl}"] = s["peak_cash"]
        out[f"breakeven_month_{lvl}"] = s["breakeven_month"]
        out[f"cum_cash_positive_month_{lvl}"] = s["cum_cash_positive_month"]
        out[f"y1_revenue_{lvl}"] = sum(s["revenue"])
        out[f"y1_profit_pre_tax_{lvl}"] = pre
        out[f"y1_tax_{lvl}"] = tx["total"]
        out[f"y1_profit_after_tax_{lvl}"] = pre - tx["total"]
    out |= {f"series_{k}_base": tr["base"][k] for k in _SERIES}
    out["storage_cost_m12"] = tr["storage"]["cost"][N - 1]
    out["country_scores"] = [{k: r[k] for k in ["iso2", "band", "score", "rank", "wave", "live_month"]}
                             for r in tr["countries"]["rows"]]
    out["waves"] = tr["countries"]["waves"]
    return out


def compute_case(inp: dict, case: str) -> dict:
    """Prices, launch plan and P&L when `case` (sonnet, mixed or haiku) answers every user."""
    return _case_outputs(trace(inp, case))


def compute(inp: dict) -> dict:
    """The output names (Excel defined names / values.json keys): the haiku case (the plan) unprefixed, the PER_CASE
    names again as mixed_* and sonnet_*, plus the waterfall, infrastructure scenarios, API and break-even subscribers."""
    tr = trace(inp)
    out = _case_outputs(tr) | waterfall(inp, tr["unit"], tr["pricing"]) | api(inp, tr["unit"])
    out |= scenarios(inp, tr["timeline"], tr["unit"], tr["storage"], tr["base"])
    out |= breakeven(inp, tr)
    out |= worst_case(inp, tr)
    for case in ("mixed", "sonnet"):
        o = compute_case(inp, case)
        out |= {f"{case}_{k}": o[k] for k in PER_CASE}
    return out
