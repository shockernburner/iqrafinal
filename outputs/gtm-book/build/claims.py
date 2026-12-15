"""Sentences in the book that hold only for today's numbers. A build with other numbers stops and names the section to rewrite."""
import re
from typing import Callable, NamedTuple


class Claim(NamedTuple):
    section: int
    text: str
    holds: Callable[[dict], bool]


BANDS = ("hi", "mid", "low")
WC = ("plus_m", "plus_y", "premium_m", "premium_y")
PRICED = [f"{tier}_m_{b}" for tier in ("plus", "premium") for b in BANDS]



def similar(v):
    """Monthly and yearly prices of similar apps, as listed in the workbook."""
    text = " ".join(v["tbl_competitors"])
    return {"m": [float(x) for x in re.findall(r"\$([\d.]+)/mo", text)], "y": [float(x) for x in re.findall(r"\$([\d.]+)/yr", text)]}


CLAIMS = [Claim(*c) for c in (
    (1, "In the worst case Haiku makes a positive month and Sonnet never does",
     lambda v: v["wc_haiku_mix_subs"] > 0 and v["wc_sonnet_mix_subs"] == 0),
    (1, "The worst case needs fewer subscribers than the normal planned case, because its one price is above the planned lower-income price",
     lambda v: v["wc_haiku_mix_subs"] < v["be_subs_normal"] and v["in_wc_price_plus_m"] > v["price_plus_m_low"]),
    (2, "In the worst case Sonnet never pays, for any package or the mix",
     lambda v: not any(v[f"wc_sonnet_{k}_subs"] for k in WC) and v["wc_sonnet_mix_subs"] == 0),
    (9, "The API pays on Sonnet, even in the worst case: its price is above the Sonnet floor",
     lambda v: v["api_price_per_1k"] > v["api_floor_per_1k"] and v["wc_sonnet_api_left"] > 0 and v["wc_sonnet_api_customers"] > 0),
    (2, "In the worst case Haiku pays for every package, the mix and the API",
     lambda v: all(v[f"wc_haiku_{k}_subs"] for k in WC) and v["wc_haiku_mix_subs"] > 0 and v["wc_haiku_api_customers"] > 0),
    (2, "Free users cost a Sonnet subscriber more than their own use, whatever the package",
     lambda v: v["wc_sonnet_free_load"] > max(v["wc_sonnet_cost_plus"], v["wc_sonnet_cost_premium"])),
    (2, "At the example size, money reaches Bangladesh on Haiku, and Sonnet makes a loss",
     lambda v: v["wc_haiku_ex_bd"] > 0 > v["wc_sonnet_ex_left"]),
    (1, "The plan loses money over the forecast", lambda v: v["loss_base"] > 0),
    (1, "Income never covers the monthly costs in the forecast, but comes close in its last month",
     lambda v: v["breakeven_month_base"] == 0 and 0 < v["gap_m12"] < 0.25 * v["costs_m12"]),
    (1, "Breaking even takes more free installs than the plan assumes", lambda v: v["what_breakeven_installs"] > v["in_organic_installs_month"]),
    (1, "Cash is not paid back within the forecast", lambda v: v["cum_cash_positive_month_base"] == 0),
    (1, "Ads pay back in no country, and at least one country is worth a test", lambda v: sum(v["ad_pass"]) == 0 and bool(v["ad_test_where"])),
    (1, "Every input check passes", lambda v: v["checks_open"] == 0),
    (1, "Better conversion turns the plan's loss into a profit only with more installs",
     lambda v: v["what_profit_2_0"] < 0 < v["what_profit_1_1"] and v["what_profit_0_2"] < 0),
    (3, "The founder, partners, scholars and educators are unpaid", lambda v: v["in_founder_salary_usd_month"] == v["in_scholar_review_usd_month"] == 0),
    (3, "Launch is the month Ramadan starts", lambda v: str(v["in_ramadan_2027_start"]).startswith(v["in_launch_month"])),
    (3, "Premium is sold wherever Plus is", lambda v: all(v[f"premium_sellable_{b}"] == v[f"sellable_{b}"] for b in BANDS)),
    (3, "On the website Plus costs IQRA less in fees than in the apps, except one month in lower-income countries",
     lambda v: [web < app for rows in (v["tbl_web"][1:3], v["tbl_web"][4:6]) for web, app in zip(rows[0][1:], rows[1][1:])] == [True, True, False, True, True, True]),
    (6, "RevenueCat is free at this level of sales", lambda v: v["revenuecat_cost"] == 0),
    (4, "Storage is the largest part of today's Replit bill", lambda v: v["replit_storage_share"] > 0.5),
    (4, "After launch, database running time costs more than storage", lambda v: v["db_cost_month"] > v["storage_cost_m12"]),
    (4, "Voice is most of what a Premium subscriber costs", lambda v: v["voice_share_premium"] > 0.5),
    (4, "The database ends close to, but below, Replit's size limit", lambda v: 0.9 < v["db_size_end"] / v["in_replit_db_limit_gib"] < 1),
    (4, "Company filing is the largest cost of the forecast, and users' AI is a small one",
     lambda v: v["tbl_costs"][0][0].startswith("Company filing") and dict(v["tbl_costs"])["AI, voice and hosting for users"] < 0.2 * sum(x for _, x in v["tbl_costs"])),
    (5, "Monthly and yearly Plus are within what similar apps charge in the United States",
     lambda v: all(min(found) <= v[f"price_plus_{per}_hi"] <= max(found) for per, found in similar(v).items())),
    (5, "Yearly Premium in lower-income countries is the only plan that keeps less than the target margin",
     lambda v: [p for per in ("_m_", "_y_") for p in (x.replace("_m_", per) for x in PRICED) if v[f"margin_{p}"] < v["in_target_margin"]] == ["premium_y_low"]),
    (5, "Every plan covers its costs", lambda v: all(v[f"margin_{p.replace('_m_', per)}"] > 0 for p in PRICED for per in ("_m_", "_y_"))),
    (5, "Sonnet can be sold nowhere", lambda v: not any(v[f"sonnet_{p}sellable_{b}"] for b in BANDS for p in ("", "premium_"))),
    (5, "Premium in higher-income countries is Sonnet's one near miss, exactly at the limit",
     lambda v: [p for p in PRICED if v[f"sonnet_floor_{p}"] <= v["in_price_ceiling_" + p.replace("_m_", "_")]] == ["premium_m_hi"]),
    (5, "The mix can't be sold in lower-income countries, but can elsewhere",
     lambda v: not v["mixed_sellable_low"] and v["mixed_sellable_hi"] and v["mixed_sellable_mid"]),
    (5, "Haiku can be sold everywhere, above its lowest price", lambda v: all(v[f"sellable_{b}"] for b in BANDS) and all(v[f"price_{p}"] > v[f"floor_{p}"] for p in PRICED)),
    (6, "No Singapore company tax is due in the forecast", lambda v: v["tax_total_base"] == 0),
    (6, "Sales stay far below the GST registration limit", lambda v: v["gst_share"] < 0.5 and not v["in_gst_registered"]),
    (6, "Apple and Google take the same commission", lambda v: v["in_apple_fee_small_business"] == v["in_google_fee_subscription"]),
    (6, "Wise cannot pay a business salary in taka", lambda v: not v["in_wise_business_supports_bdt_payout"]),
    (7, "Forcing growth with ads loses more and never breaks even", lambda v: v["loss_push"] > 2 * v["loss_base"] and v["breakeven_month_push"] == 0),
    (7, "The forecast ends below the subscribers needed, and each harder case needs more",
     lambda v: v["subs_m12"] < v["be_subs_normal"] < v["be_subs_fee"] < v["be_subs_busy"] < v["be_subs_worst"]),
    (7, "On Sonnet each subscriber loses money", lambda v: v["be_sonnet_left"] < 0),
    (7, "Yearly Premium in lower-income countries loses money at heavier use and the higher store fee", lambda v: v["be_premium_low_left"] < 0),
    (6, "Apple's fee can rise above Google's, and falls back for subscribers who stay a year",
     lambda v: v["in_apple_fee_standard"] > v["in_google_fee_subscription"] == v["in_apple_fee_subscription_after_year1"] == v["in_apple_fee_small_business"]),
    (5, "The average subscriber leaves less than one Plus payment in a higher-income country", lambda v: 0 < v["be_left_normal"] < v["wf_before_tax"]),
    (7, "Each step of pay needs more subscribers", lambda v: v["be_pay_step"] > 0),
    (7, "Busier free users raise the last two cases", lambda v: v["be_subs_busy"] < v["be_subs_busy_free"] and v["be_subs_worst"] < v["be_subs_worst_free"]),
    (7, "An employer-of-record service raises the hardest planned case", lambda v: v["be_subs_worst_eor"] > v["be_subs_worst"]),
    (7, "Overseas GST raises the normal case", lambda v: v["be_gst_month"] > 0 and v["be_subs_gst"] > v["be_subs_normal"] and not v["in_gst_registered"]),
    (7, "At today's installs subscribers level off below the hardest planned case, but reach the normal case",
     lambda v: v["subs_m12"] < v["be_subs_m24"] < v["be_subs_m60"] < v["be_subs_limit"] < v["be_subs_worst"] and v["be_reach_worst"] == 0 < v["be_reach_normal"]),
    (7, "Base has no regular ads, only the test", lambda v: v["ads_base"] == v["in_ad_test_budget_usd"]),
    (7, "Push keeps using cash after the forecast ends", lambda v: v["push_cash_last"] < 0),
    (7, "No one is hired within the forecast", lambda v: v["subs_m12"] < v["in_hire_threshold_subs"]),
    (8, "Amazon is cheaper with credits and only slightly cheaper without",
     lambda v: v["aws_saving_credits"] > 3 * v["aws_saving_nocredits"] > 0 and v["aws_credits_runout_month"] == 0),
    (8, "Sonnet and the mix cost more than the plan", lambda v: v["scen_cost_y1_haiku"] < v["scen_cost_y1_mixed"] < v["scen_cost_y1_replit_sonnet"]),
    (9, "The API would earn more than it costs, and its price is above the lowest price that pays",
     lambda v: v["api_profit"] > 0 and v["api_customer_month"] < v["api_growth_price"] and v["api_price_per_1k"] > v["api_floor_per_1k"]),
    (10, "Opening every country at launch is better than in waves",
     lambda v: v["all_open_loss"] < v["loss_base"] and v["all_open_cash"] < v["peak_cash_base"] and v["all_open_breakeven"] > 0),
    (10, "Wave one is mostly lower-income installs", lambda v: v["low_share_m1"] > 0.6),
    (11, "Apps that ask for payment at once convert better than apps with a free version", lambda v: v["in_conv_hard_paywall"] > 2 * v["in_conv_freemium"]),
)]


def stale_claims(values: dict) -> list[str]:
    return [f"section {c.section}: {c.text}" for c in CLAIMS if not c.holds(values)]


def require_claims(values: dict) -> None:
    if stale := stale_claims(values):
        raise ValueError("The workbook has changed and these sentences are no longer true. Rewrite them, then update build/claims.py:\n- " + "\n- ".join(stale))
