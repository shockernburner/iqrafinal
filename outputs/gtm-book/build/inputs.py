"""The inputs register: every model input, from research, assumptions and founder facts."""
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from build.research_schema import load_research

HERE = Path(__file__).resolve().parent
RESEARCH_DIR = HERE.parent / "research"
ASSUMPTIONS = HERE / "assumptions.json"

GROUPS = ["Traffic", "Usage", "AI", "Voice & attachments", "Hosting", "Stores & payments", "Tax",
          "Banking", "Team", "Marketing", "Countries", "API", "Founder facts"]

# Assumption/founder keys allowed to replace a research record of the same key.
OVERRIDES: set[str] = set()

# Research keys not exposed as inputs (structured values replaced by numeric assumption keys).
EXCLUDED = {"annual_filing_costs_sgd"}

# key -> (plain-English label, sheet group) for assumption and founder records.
META = {'free_lifetime_msgs': ('Free tier: lifetime free messages before the daily limit', 'Usage'),
 'free_daily_msgs': ('Free tier: messages per day after the first 5', 'Usage'),
 'fair_use_cap_per_day': ('Fair-use cap on unlimited text (messages per day)', 'Usage'),
 'target_margin': ('Target margin on every price', 'Marketing'),
 'annual_months_charged': ('Months charged on an annual plan', 'Stores & payments'),
 'q_per_day_free_active': ('Answers per day, active free user', 'Usage'),
 'q_per_day_plus': ('Answers per day, Plus subscriber', 'Usage'),
 'q_per_day_premium': ('Answers per day, Premium subscriber', 'Usage'),
 'voice_min_per_month_premium': ('Voice minutes per Premium user per month', 'Voice & attachments'),
 'attachments_per_month_premium': ('Attachments per Premium user per month', 'Voice & attachments'),
 'attachment_extra_input_tokens': ('Extra input tokens per attachment', 'Voice & attachments'),
 'cost_per_answer_measured': ('Measured AI cost per answer (Sonnet 5.5 via Replit)', 'AI'),
 'non_english_share': ('Share of answers in non-English languages', 'AI'),
 'keyword_call_cost': ('Cost of the keyword-extraction call', 'AI'),
 'team_premium_accounts': ('Free Premium accounts for the team', 'Team'),
 'hire_threshold_subs': ('Paying subscribers needed before the first hire', 'Team'),
 'bd_hire_salary_usd_month': ('Bangladesh hire salary', 'Team'),
 'web_share_of_subs': ('Share of subscribers paying on the web', 'Stores & payments'),
 'annual_share_of_subs': ('Share of subscribers on the annual plan', 'Stores & payments'),
 'free_to_paid_conv': ('Install-to-paid conversion', 'Marketing'),
 'monthly_churn': ('Monthly churn of paying subscribers', 'Marketing'),
 'refund_rate': ('Refund rate', 'Stores & payments'),
 'payback_months_target': ('Payback target for ad spend', 'Marketing'),
 'api_start_month': ('First month of IQRA API revenue', 'API'),
 'haiku_share_mixed': ('Share of answers on Haiku in the mixed-model case', 'AI'),
 'replit_90d_ai': ('Replit last 90 days: AI', 'Founder facts'),
 'replit_90d_hosting': ('Replit last 90 days: hosting', 'Founder facts'),
 'replit_90d_traffic': ('Replit last 90 days: traffic', 'Founder facts'),
 'replit_90d_storage': ('Replit last 90 days: storage', 'Founder facts'),
 'replit_90d_answers': ('Answers given in the last 90 days', 'Founder facts'),
 'current_users': ('Users today', 'Founder facts'),
 'storage_gib_now': ('Database size today', 'Hosting'),
 'storage_growth_gb_month_initial': ('Database growth per month while indexing finishes (M-1 to M1)', 'Hosting'),
 'storage_growth_gb_month_steady': ('Database growth per month afterwards', 'Hosting'),
 'incorporation': ('Vantward incorporation month', 'Tax'),
 'gst_registered': ('Registered for Singapore GST', 'Tax'),
 'aws_credits_usd_scenario': ('AWS credits scenario', 'Hosting'),
 'launch_month': ('Launch month (Ramadan launch = M1)', 'Traffic'),
 'fye': ('Financial year end', 'Tax'),
 'spend_mult_lean': ('Lean spend multiple', 'Marketing'),
 'spend_mult_push': ('Push spend multiple', 'Marketing'),
 'mkt_base_spend_usd_month_hi': ('Base ad spend per month, hi price band', 'Marketing'),
 'mkt_base_spend_usd_month_mid': ('Base ad spend per month, mid price band', 'Marketing'),
 'mkt_base_spend_usd_month_low': ('Base ad spend per month, low price band', 'Marketing'),
 'organic_installs_month': ('Organic installs per month', 'Traffic'),
 'legal_setup_usd': ('Legal setup for subscriptions', 'Stores & payments'),
 'store_accounts_usd': ('Store developer accounts', 'Stores & payments'),
 'scholar_review_usd_month': ('Paid scholar review', 'Team'),
 'founder_salary_usd_month': ('Founder salary', 'Team'),
 'acra_annual_return_fee_sgd': ('ACRA annual return fee', 'Tax'),
 'corp_secretary_sgd_year': ('Corporate secretary', 'Tax'),
 'accounting_tax_filing_sgd_year': ('Accounting and tax filing', 'Tax'),
 'band_sa': ('Price band for SA', 'Countries'),
 'band_ae': ('Price band for AE', 'Countries'),
 'band_gb': ('Price band for GB', 'Countries'),
 'band_us': ('Price band for US', 'Countries'),
 'band_de': ('Price band for DE', 'Countries'),
 'band_fr': ('Price band for FR', 'Countries'),
 'band_ca': ('Price band for CA', 'Countries'),
 'band_sg': ('Price band for SG', 'Countries'),
 'band_my': ('Price band for MY', 'Countries'),
 'band_tr': ('Price band for TR', 'Countries'),
 'band_id': ('Price band for ID', 'Countries'),
 'band_pk': ('Price band for PK', 'Countries'),
 'band_bd': ('Price band for BD', 'Countries'),
 'band_eg': ('Price band for EG', 'Countries'),
 'band_ng': ('Price band for NG', 'Countries'),
 'w_muslim_pop': ('Country score weight: Muslim population', 'Countries'),
 'w_smartphone': ('Country score weight: smartphone penetration', 'Countries'),
 'w_ppp': ('Country score weight: purchasing power', 'Countries'),
 'w_inv_cpi': ('Country score weight: low ad cost', 'Countries')}

_EXACT = {
    "usd_sgd": ("US dollar to Singapore dollar rate", "Banking"),
    "usd_bdt": ("US dollar to Bangladeshi taka rate", "Banking"),
    "implied_storage_gib": ("Database size implied by the Replit bill", "Hosting"),
    "tokenizer_factor_5x": ("Token inflation of Claude 5.x tokenizer", "AI"),
    "eor_bd_monthly_fee_usd": ("Employer-of-record fee in Bangladesh per employee", "Team"),
    "price_grid_rule": ("Store price-grid rule", "Stores & payments"),
}
_PREFIX = [
    ("anthropic_", "AI"), ("bedrock_", "AI"), ("replit_ai", "AI"), ("image_input", "Voice & attachments"),
    ("pdf_", "Voice & attachments"), ("stt_", "Voice & attachments"), ("tts_", "Voice & attachments"),
    ("realtime_", "Voice & attachments"), ("replit_", "Hosting"), ("aws_", "Hosting"), ("resend_", "Hosting"),
    ("sg_", "Banking"), ("wise_", "Banking"), ("bd_", "Banking"), ("apple_", "Stores & payments"),
    ("google_", "Stores & payments"), ("store_", "Stores & payments"), ("vat_", "Stores & payments"),
    ("revenuecat_", "Stores & payments"), ("stripe_", "Stores & payments"), ("us_external", "Stores & payments"),
    ("muslim_pop", "Countries"), ("smartphone_", "Countries"), ("gdp_", "Countries"), ("ios_share", "Countries"),
    ("cpi_", "Countries"), ("primary_language", "Countries"), ("conv_", "Marketing"), ("monthly_churn", "Marketing"),
    ("annual_plan", "Marketing"), ("refund_", "Marketing"), ("competitor", "Marketing"), ("islamic_", "Marketing"),
    ("ramadan", "Traffic"), ("eid_", "Traffic"),
]


def _group(key: str) -> str:
    if key in _EXACT:
        return _EXACT[key][1]
    for p, g in _PREFIX:
        if key.startswith(p):
            return g
    return "Tax"  # remaining research keys are the Singapore tax / filing records


def _label(key: str) -> str:
    if key in _EXACT:
        return _EXACT[key][0]
    words = key.split("_")
    if len(words[-1]) == 2 and words[-1].isalpha() and len(words) > 2:
        words[-1] = words[-1].upper()  # country suffix
    return " ".join(words).capitalize().replace("Usd", "USD").replace("Sgd", "SGD")


@dataclass
class Input:
    key: str
    label: str
    value: "float | str | bool"
    unit: str
    source: str
    checked: str
    kind: Literal["sourced", "assumption", "founder"]
    sheet_group: str


def merge(research: dict, extra: dict, overrides: set) -> dict:
    out = dict(research)
    for k, r in extra.items():
        if k in out and k not in overrides:
            raise ValueError(f"assumption key {k} collides with research; add to OVERRIDES")
        out[k] = r
    return out


def load_inputs() -> list[Input]:
    import json
    research = {k: r for k, r in load_research(RESEARCH_DIR).items() if k not in EXCLUDED}
    extra = {r["key"]: r for r in json.loads(ASSUMPTIONS.read_text())}
    merged = merge(research, extra, OVERRIDES)
    missing = [k for k in extra if k not in META]
    if missing:
        raise ValueError(f"no label/group for {missing}")
    out: list[Input] = []
    for key, r in merged.items():
        if key in extra:
            kind = "founder" if r["note"].startswith("founder") else "assumption"
            label, group = META[key]
            source = r["source_url"] if kind == "founder" else r["note"] + (
                f" (source: {r['source_url']})" if r["source_url"] else "")
        else:
            kind, label, group, source = "sourced", _label(key), _group(key), r["source_url"]
        out.append(Input(key, label, r["value"], r["unit"], source, r["checked"], kind, group))
    out.sort(key=lambda i: GROUPS.index(i.sheet_group))  # stable: keeps file order within a group
    return out


def inputs_dict() -> dict:
    return {i.key: i.value for i in load_inputs()}
