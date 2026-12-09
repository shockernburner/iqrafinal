"""The inputs register: every model input, from research, assumptions and founder facts."""
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from build.research_schema import load_research

HERE = Path(__file__).resolve().parent
RESEARCH_DIR = HERE.parent / "research"
ASSUMPTIONS = HERE / "assumptions.json"

GROUPS = ["Worst case", "Traffic", "Usage", "AI", "Voice & attachments", "Hosting", "Stores & payments", "Tax",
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
 'aws_credits_usd_scenario': ('Amazon credits in the scenario (the most a self-funded company gets)', 'Hosting'),
 'launch_month': ('Launch month (M1)', 'Traffic'),
 'fye': ('Financial year end', 'Tax'),
 'ad_test_budget_usd': ('One-off budget to test ads, month 3', 'Marketing'),
 'push_ad_budget_usd_month': ('Push spending: ad budget per month from month 4', 'Marketing'),
 'ad_test_max_ratio': ('Test ads where an install costs up to this many times its limit', 'Marketing'),
 'ad_budget_wave1_usd_month': ('Ad budget per month, launch wave 1', 'Marketing'),
 'ad_budget_wave2_usd_month': ('Ad budget per month, launch wave 2', 'Marketing'),
 'ad_budget_wave3_usd_month': ('Ad budget per month, launch wave 3', 'Marketing'),
 'ad_share_meta_w1': ('Wave 1 ad spend: Facebook and Instagram', 'Marketing'),
 'ad_share_google_app_w1': ('Wave 1 ad spend: Google app ads', 'Marketing'),
 'ad_share_tiktok_w1': ('Wave 1 ad spend: TikTok', 'Marketing'),
 'ad_share_youtube_w1': ('Wave 1 ad spend: YouTube', 'Marketing'),
 'ad_share_apple_search_w1': ('Wave 1 ad spend: Apple Search Ads', 'Marketing'),
 'ad_share_meta_w2': ('Wave 2 ad spend: Facebook and Instagram', 'Marketing'),
 'ad_share_google_app_w2': ('Wave 2 ad spend: Google app ads', 'Marketing'),
 'ad_share_tiktok_w2': ('Wave 2 ad spend: TikTok', 'Marketing'),
 'ad_share_youtube_w2': ('Wave 2 ad spend: YouTube', 'Marketing'),
 'ad_share_apple_search_w2': ('Wave 2 ad spend: Apple Search Ads', 'Marketing'),
 'ad_share_meta_w3': ('Wave 3 ad spend: Facebook and Instagram', 'Marketing'),
 'ad_share_google_app_w3': ('Wave 3 ad spend: Google app ads', 'Marketing'),
 'ad_share_tiktok_w3': ('Wave 3 ad spend: TikTok', 'Marketing'),
 'ad_share_youtube_w3': ('Wave 3 ad spend: YouTube', 'Marketing'),
 'ad_share_apple_search_w3': ('Wave 3 ad spend: Apple Search Ads', 'Marketing'),
 'organic_installs_month': ('Organic installs per month', 'Traffic'),
 'legal_setup_usd': ('Legal setup for subscriptions', 'Stores & payments'),
 'scholar_review_usd_month': ('Paid scholar review', 'Team'),
 'founder_salary_usd_month': ('Founder salary', 'Team'),
 'acra_annual_return_fee_sgd': ('ACRA annual return fee', 'Tax'),
 'corp_secretary_sgd_year': ('Corporate secretary', 'Tax'),
 'accounting_tax_filing_sgd_year': ('Accounting and tax filing', 'Tax'),
 'band_sa': ('Price group for Saudi Arabia', 'Countries'),
 'band_ae': ('Price group for United Arab Emirates', 'Countries'),
 'band_gb': ('Price group for United Kingdom', 'Countries'),
 'band_us': ('Price group for United States', 'Countries'),
 'band_de': ('Price group for Germany', 'Countries'),
 'band_fr': ('Price group for France', 'Countries'),
 'band_ca': ('Price group for Canada', 'Countries'),
 'band_sg': ('Price group for Singapore', 'Countries'),
 'band_my': ('Price group for Malaysia', 'Countries'),
 'band_tr': ('Price group for Turkey', 'Countries'),
 'band_id': ('Price group for Indonesia', 'Countries'),
 'band_pk': ('Price group for Pakistan', 'Countries'),
 'band_bd': ('Price group for Bangladesh', 'Countries'),
 'band_eg': ('Price group for Egypt', 'Countries'),
 'band_ng': ('Price group for Nigeria', 'Countries'),
 'w_muslim_pop': ('Country score weight: Muslim population', 'Countries'),
 'w_smartphone': ('Country score weight: people online', 'Countries'),
 'w_ppp': ('Country score weight: purchasing power', 'Countries'),
 'w_inv_cpi': ('Country score weight: low ad cost', 'Countries'),
 'days_per_month': ('Days in an average month', 'Usage'),
 'tokens_in_per_answer': ('Input tokens per answer (before the Claude 5 tokenizer uplift)', 'AI'),
 'tokens_out_per_answer': ('Output tokens per answer (before the Claude 5 tokenizer uplift)', 'AI'),
 'tokens_cached_per_answer': ('Cached system-prompt tokens per answer (before the uplift)', 'AI'),
 'tokens_thinking_per_answer': ('Thinking tokens per answer', 'AI'),
 'premium_share_of_subs': ('Share of subscribers on Premium', 'Marketing'),
 'annual_renewal_rate': ('Share of annual subscribers who renew', 'Marketing'),
 'free_user_monthly_retention': ('Share of free users still active the next month', 'Usage'),
 'emails_per_mau_month': ('Emails sent per monthly active user', 'Hosting'),
 'hosting_active_seconds_per_answer': ('Server time billed per answer (seconds)', 'Hosting'),
 'hosting_instance_vcpu': ('Server size: vCPUs', 'Hosting'),
 'hosting_instance_ram_gib': ('Server size: memory (GiB)', 'Hosting'),
 'replit_cu_per_vcpu_second': ('Replit compute units per vCPU-second', 'Hosting'),
 'replit_cu_per_gib_second': ('Replit compute units per GiB-second of memory', 'Hosting'),
 'requests_per_answer': ('Web requests per answer', 'Hosting'),
 'data_per_answer_mb': ('Data sent to the user per answer (MB)', 'Hosting'),
 'attachment_size_mb': ('Average attachment size (MB)', 'Voice & attachments'),
 'attachment_retention_months': ('Months an attachment is kept', 'Voice & attachments'),
 'wave_size': ('Countries per launch wave', 'Countries'),
 'wave2_start_month': ('Month the second wave goes live', 'Countries'),
 'wave3_start_month': ('Month the third wave goes live', 'Countries'),
 'api_list_price_per_1k': ('API list price per 1,000 answers', 'API'),
 'api_customers_by_m12': ('API customers by month 12', 'API'),
 'api_answers_per_customer_month': ('Answers per API customer per month', 'API'),
 'aws_fargate_tasks': ('AWS scenario: always-on server tasks', 'Hosting'),
 'aws_task_vcpu': ('AWS scenario: vCPUs per task', 'Hosting'),
 'aws_task_mem_gb': ('AWS scenario: memory per task (GB)', 'Hosting'),
 'aws_hours_month': ('Hours in an average month', 'Hosting'),
 'aws_s3_gb': ('AWS scenario: files kept in S3 (GB)', 'Hosting'),
 'price_covers_free_users': ('Prices also cover the free users each subscriber brings', 'Marketing'),
 'price_mult_hi': ('Price multiple over the cost-based price, higher-income countries', 'Marketing'),
 'price_mult_mid': ('Price multiple over the cost-based price, middle-income countries', 'Marketing'),
 'price_mult_low': ('Price multiple over the cost-based price, lower-income countries', 'Marketing'),
 'conv_mult_hi': ('Paid-conversion multiple, higher-income countries', 'Marketing'),
 'conv_mult_mid': ('Paid-conversion multiple, middle-income countries', 'Marketing'),
 'conv_mult_low': ('Paid-conversion multiple, lower-income countries', 'Marketing'),
 'price_ceiling_plus_hi': ('Highest monthly price the market bears, Plus, higher-income countries', 'Marketing'),
 'price_ceiling_plus_mid': ('Highest monthly price the market bears, Plus, middle-income countries', 'Marketing'),
 'price_ceiling_plus_low': ('Highest monthly price the market bears, Plus, lower-income countries', 'Marketing'),
 'price_ceiling_premium_hi': ('Highest monthly price the market bears, Premium, higher-income countries', 'Marketing'),
 'price_ceiling_premium_mid': ('Highest monthly price the market bears, Premium, middle-income countries', 'Marketing'),
 'price_ceiling_premium_low': ('Highest monthly price the market bears, Premium, lower-income countries', 'Marketing'),
 'organic_weight_hi': ('Share of organic installs, higher-income countries', 'Traffic'),
 'organic_weight_mid': ('Share of organic installs, middle-income countries', 'Traffic'),
 'organic_weight_low': ('Share of organic installs, lower-income countries', 'Traffic'),
 'price_at_market': ('Set list prices at the market ceiling', 'Marketing'),
 'db_active_hours_month': ('Hours per month the Replit database is awake', 'Hosting'),
 'monthly_plan_churn': ('Monthly churn of subscribers on monthly plans', 'Marketing'),
 'replit_credits_available_to_iqra': ('Replit plan credits left for IQRA each month', 'Hosting'),
 'apple_dev_usd_year': ('Apple developer account, per year', 'Stores & payments'),
 'google_play_usd_once': ('Google Play account, one-off', 'Stores & payments'),
 'free_share_store_search': ('Share of free installs: app-store search', 'Marketing'),
 'free_share_scholars': ('Share of free installs: scholars and mosques', 'Marketing'),
 'free_share_short_video': ('Share of free installs: short videos', 'Marketing'),
 'free_share_referrals': ('Share of free installs: friends inviting friends', 'Marketing'),
 'api_pkg_starter_answers': ('API Starter package: answers included', 'API'),
 'api_pkg_growth_answers': ('API Growth package: answers included', 'API'),
 'api_pkg_scale_answers': ('API Scale package: answers included', 'API'),
 'api_pkg_starter_rate': ('API Starter package: rate limit', 'API'),
 'api_pkg_growth_rate': ('API Growth package: rate limit', 'API'),
 'api_pkg_scale_rate': ('API Scale package: rate limit', 'API'),
 'api_pkg_starter_mult': ('API Starter package: price multiple', 'API'),
 'api_pkg_growth_mult': ('API Growth package: price multiple', 'API'),
 'api_pkg_scale_mult': ('API Scale package: price multiple', 'API'),
 'api_overage_mult': ('API price for answers above the allowance', 'API'),
 'storage_cut_unused_share': ('Storage saving: share taken by unused columns and indexes', 'Hosting'),
 'storage_cold_share': ('Storage saving: share that could move to cheap file storage', 'Hosting'),
 'storage_expected_gib': ('Storage saving: database size the team expected', 'Hosting'),
 'replit_db_limit_gib': ('Replit database size limit', 'Hosting'),
 'worst_usage_multiplier': ('Hardest planned case: how many times the planned use subscribers make of IQRA', 'Usage'),
 'apple_small_business_limit_usd': ('Apple Small Business Program: yearly limit, all apps together (USD)', 'Stores & payments'),
 'pay_step_usd_month': ('Break-even: a step of monthly pay to show what paying people needs (USD)', 'Team'),
 'wc_store_fee': ('Worst case: share Apple and Google take', 'Worst case'),
 'wc_vat': ('Worst case: VAT or sales tax in every country', 'Worst case'),
 'wc_cit_rate': ('Worst case: Singapore company tax on profit', 'Worst case'),
 'wc_price_plus_m': ('Worst case: Plus, one price a month everywhere', 'Worst case'),
 'wc_price_plus_y': ('Worst case: Plus, one price a year everywhere', 'Worst case'),
 'wc_price_premium_m': ('Worst case: Premium, one price a month everywhere', 'Worst case'),
 'wc_price_premium_y': ('Worst case: Premium, one price a year everywhere', 'Worst case'),
 'wc_api_price_per_1k': ('Worst case: API price per 1,000 answers', 'Worst case'),
 'wc_include_gst': ('Worst case: overseas suppliers add Singapore GST', 'Worst case'),
 'wc_example_subs': ('Worst case: paying subscribers in the one-month example', 'Worst case'),
 'wc_store_payouts_month': ('Worst case: store payouts received a month', 'Worst case'),
 'wc_airwallex_inward_fee_sgd': ('Worst case: Airwallex fee per incoming store payout (SGD)', 'Worst case'),
 'wc_bd_transfers_month': ('Worst case: transfers to Bangladesh a month', 'Worst case'),
 'wc_bd_bank_inward_fee_bdt': ('Worst case: Bangladeshi bank fee per transfer received (taka)', 'Worst case'),
 'wc_bd_dividend_tax_pct': ('Worst case: Bangladesh tax on a dividend from Singapore', 'Worst case')}

COUNTRIES = {
    "id": "Indonesia", "pk": "Pakistan", "bd": "Bangladesh", "eg": "Egypt", "tr": "Turkey", "my": "Malaysia",
    "sa": "Saudi Arabia", "ae": "United Arab Emirates", "ng": "Nigeria", "gb": "United Kingdom",
    "us": "United States", "de": "Germany", "fr": "France", "ca": "Canada", "sg": "Singapore",
}
# per-country families: key prefix -> (label template, sheet group)
_FAMILIES = {
    "muslim_pop_m": ("Muslim population, millions", "Countries"),
    "smartphone_pen": ("People online (share who use the internet)", "Countries"),
    "gdp_ppp_pc": ("GDP per person (PPP, USD)", "Countries"),
    "ios_share": ("iOS share of phones", "Countries"),
    "cpi_android": ("Cost per install, Android (USD)", "Countries"),
    "cpi_ios": ("Cost per install, iOS (USD)", "Countries"),
    "primary_language": ("Main language IQRA would serve", "Countries"),
    "store_collects_vat": ("App stores collect VAT/GST for us", "Stores & payments"),
    "vat_rate": ("VAT/GST rate on digital services", "Stores & payments"),
}
# every other research key: (plain-English label, sheet group)
_EXACT = {
    "ramadan_2027_start": ("Ramadan 2027 start date", "Marketing"),
    "ramadan_2027_end": ("Ramadan 2027 end date", "Marketing"),
    "eid_al_fitr_2027": ("Eid al-Fitr 2027 date", "Marketing"),
    "eid_al_adha_2027": ("Eid al-Adha 2027 date", "Marketing"),
    "islamic_new_year_2027": ("Islamic New Year 2027 date", "Marketing"),
    "anthropic_sonnet55_in": ("Sonnet 5.5 input price (Anthropic API)", "AI"),
    "anthropic_sonnet55_out": ("Sonnet 5.5 output price (Anthropic API)", "AI"),
    "anthropic_sonnet55_cache_read": ("Sonnet 5.5 cached-input read price", "AI"),
    "anthropic_sonnet55_cache_write": ("Sonnet 5.5 cache write price", "AI"),
    "anthropic_haiku55_in": ("Haiku 5.5 input price (Anthropic API)", "AI"),
    "anthropic_haiku55_out": ("Haiku 5.5 output price (Anthropic API)", "AI"),
    "anthropic_haiku55_cache_read": ("Haiku 5.5 cached-input read price", "AI"),
    "anthropic_haiku55_cache_write": ("Haiku 5.5 cache write price", "AI"),
    "anthropic_haiku45_in": ("Haiku 4.5 input price (Anthropic API)", "AI"),
    "anthropic_haiku45_out": ("Haiku 4.5 output price (Anthropic API)", "AI"),
    "tokenizer_factor_5x": ("Extra tokens used by the Claude 5 tokenizer", "AI"),
    "bedrock_sonnet55_in": ("Sonnet 5.5 input price on AWS Bedrock", "AI"),
    "bedrock_sonnet55_out": ("Sonnet 5.5 output price on AWS Bedrock", "AI"),
    "bedrock_haiku55_in": ("Haiku 5.5 input price on AWS Bedrock", "AI"),
    "bedrock_haiku55_out": ("Haiku 5.5 output price on AWS Bedrock", "AI"),
    "replit_ai_billing_note": ("How Replit bills AI usage", "AI"),
    "image_input_tokens_rule": ("How many tokens an image costs", "Voice & attachments"),
    "pdf_input_tokens_per_page": ("Tokens per PDF page", "Voice & attachments"),
    "stt_vendor1_name": ("Speech-to-text option 1", "Voice & attachments"),
    "stt_vendor1_usd_per_min": ("Speech-to-text option 1 price per minute", "Voice & attachments"),
    "stt_vendor2_name": ("Speech-to-text option 2", "Voice & attachments"),
    "stt_vendor2_usd_per_min": ("Speech-to-text option 2 price per minute", "Voice & attachments"),
    "tts_vendor1_name": ("Text-to-speech option 1", "Voice & attachments"),
    "tts_vendor1_usd_per_min": ("Text-to-speech option 1 price per minute", "Voice & attachments"),
    "tts_vendor2_name": ("Text-to-speech option 2", "Voice & attachments"),
    "tts_vendor2_usd_per_min": ("Text-to-speech option 2 price per minute", "Voice & attachments"),
    "realtime_voice_option_note": ("Note on a realtime voice option", "Voice & attachments"),
    "replit_core_monthly": ("Replit Core plan, monthly billing", "Hosting"),
    "replit_core_annual_monthly": ("Replit Core plan, per month on annual billing", "Hosting"),
    "replit_pro_monthly": ("Replit Pro plan, per month", "Hosting"),
    "replit_autoscale_base_fee": ("Replit Autoscale base fee per month", "Hosting"),
    "replit_compute_unit_price_per_million": ("Replit price per million compute units", "Hosting"),
    "replit_request_price_per_million": ("Replit price per million requests", "Hosting"),
    "replit_reserved_vm_1vcpu_4gb_monthly": ("Replit reserved server, 1 vCPU / 4 GB, per month", "Hosting"),
    "replit_reserved_vm_2vcpu_8gb_monthly": ("Replit reserved server, 2 vCPU / 8 GB, per month", "Hosting"),
    "replit_pg_compute_per_hour": ("Replit database compute price per hour", "Hosting"),
    "replit_pg_storage_per_gib_month": ("Replit database storage per GiB per month", "Hosting"),
    "replit_object_storage_per_gib_month": ("Replit file storage per GiB per month", "Hosting"),
    "replit_egress_per_gib": ("Replit data transfer out per GiB", "Hosting"),
    "replit_storage_line_covers": ("What the Replit storage line covers", "Hosting"),
    "implied_storage_gib": ("Database size implied by the Replit bill (GiB)", "Hosting"),
    "aws_region": ("AWS region priced", "Hosting"),
    "aws_apprunner_vcpu_hour": ("AWS App Runner price per vCPU-hour", "Hosting"),
    "aws_apprunner_gb_hour": ("AWS App Runner price per GB-hour of memory", "Hosting"),
    "aws_fargate_vcpu_hour": ("AWS Fargate price per vCPU-hour", "Hosting"),
    "aws_fargate_gb_hour": ("AWS Fargate price per GB-hour of memory", "Hosting"),
    "aws_rds_pg_db_t4g_medium_hour": ("AWS RDS PostgreSQL (t4g.medium) price per hour", "Hosting"),
    "aws_rds_gp3_per_gb_month": ("AWS RDS storage per GB per month", "Hosting"),
    "aws_aurora_serverless_acu_hour": ("AWS Aurora Serverless price per ACU-hour", "Hosting"),
    "aws_aurora_storage_per_gb_month": ("AWS Aurora storage per GB per month", "Hosting"),
    "aws_s3_standard_per_gb_month": ("AWS S3 Standard storage per GB per month", "Hosting"),
    "aws_s3_glacier_ir_per_gb_month": ("AWS S3 Glacier Instant Retrieval per GB per month", "Hosting"),
    "aws_egress_per_gb": ("AWS data transfer out per GB", "Hosting"),
    "aws_activate_founders_credit_usd": ("AWS Activate Founders credit (USD)", "Hosting"),
    "aws_activate_self_funded_start_usd": ("AWS Activate credit self-funded companies start at (USD)", "Hosting"),
    "aws_activate_portfolio_credit_max_usd": ("AWS Activate Portfolio credit, maximum (USD)", "Hosting"),
    "aws_activate_eligibility": ("AWS Activate eligibility rules", "Hosting"),
    "aws_activate_credit_validity_months": ("AWS Activate credit validity (months)", "Hosting"),
    "aws_bedrock_credit_eligible": ("AWS credits can pay for Bedrock", "Hosting"),
    "resend_pro_monthly": ("Resend email Pro plan per month", "Hosting"),
    "resend_free_emails_month": ("Resend free emails per month", "Hosting"),
    "apple_payout_currency_note": ("Currency Apple pays out in", "Stores & payments"),
    "google_payout_currency_note": ("Currency and timing of Google payouts", "Stores & payments"),
    "apple_fee_small_business": ("Apple commission, Small Business Program", "Stores & payments"),
    "apple_fee_standard": ("Apple commission, standard rate", "Stores & payments"),
    "apple_fee_subscription_after_year1": ("Apple commission on subscriptions after year 1", "Stores & payments"),
    "google_fee_subscription": ("Google Play commission on subscriptions", "Stores & payments"),
    "google_fee_first_1m": ("Google Play commission on the first USD 1M", "Stores & payments"),
    "apple_payout_lag_days": ("Days until Apple pays out", "Stores & payments"),
    "google_payout_lag_days": ("Days until Google pays out", "Stores & payments"),
    "price_grid_rule": ("Store price-grid rule", "Stores & payments"),
    "revenuecat_free_threshold_usd": ("RevenueCat free until monthly revenue reaches (USD)", "Stores & payments"),
    "revenuecat_fee_pct": ("RevenueCat fee (share of tracked revenue)", "Stores & payments"),
    "stripe_fee_pct": ("Stripe card fee (percent)", "Stores & payments"),
    "stripe_fee_fixed_usd": ("Stripe fixed fee per charge (USD)", "Stores & payments"),
    "stripe_intl_card_extra_pct": ("Stripe extra fee on international cards (percent)", "Stores & payments"),
    "stripe_fx_fee_pct": ("Stripe currency conversion fee (percent)", "Stores & payments"),
    "us_external_link_allowed": ("US apps may link out to web checkout", "Stores & payments"),
    "cit_rate": ("Singapore corporate income tax rate", "Tax"),
    "startup_exemption_tier1_cap_sgd": ("Start-up exemption, first tier amount (SGD)", "Tax"),
    "startup_exemption_tier1_pct": ("Start-up exemption, first tier share exempt", "Tax"),
    "startup_exemption_tier2_cap_sgd": ("Start-up exemption, second tier amount (SGD)", "Tax"),
    "startup_exemption_tier2_pct": ("Start-up exemption, second tier share exempt", "Tax"),
    "startup_exemption_years": ("Start-up exemption, number of years", "Tax"),
    "startup_exemption_conditions": ("Start-up exemption conditions", "Tax"),
    "partial_exemption_tier1_cap_sgd": ("Partial exemption, first tier amount (SGD)", "Tax"),
    "partial_exemption_tier1_pct": ("Partial exemption, first tier share exempt", "Tax"),
    "partial_exemption_tier2_cap_sgd": ("Partial exemption, second tier amount (SGD)", "Tax"),
    "partial_exemption_tier2_pct": ("Partial exemption, second tier share exempt", "Tax"),
    "cit_rebate_ya2027": ("Corporate tax rebate for YA2027 (share)", "Tax"),
    "cit_rebate_cap_sgd_ya2027": ("Corporate tax rebate cap for YA2027 (SGD)", "Tax"),
    "first_ya_rule": ("Rule for the first year of assessment", "Tax"),
    "loss_carry_forward": ("Tax losses can be carried forward", "Tax"),
    "gst_rate": ("Singapore GST rate", "Tax"),
    "gst_registration_threshold_sgd": ("Singapore GST registration threshold (SGD)", "Tax"),
    "gst_threshold_note": ("How the GST threshold test works", "Tax"),
    "gst_store_proceeds_treatment": ("GST treatment of app-store proceeds", "Tax"),
    "gst_ovr_marketplace": ("GST under the overseas vendor registration marketplace rule", "Tax"),
    "gst_api_overseas_b2b": ("GST on API sales to overseas businesses", "Tax"),
    "withholding_tax_service_fees": ("Withholding tax on service fees to non-residents", "Tax"),
    "cpf_foreign_employee": ("CPF applies to foreign employees", "Tax"),
    "bd_income_tax_note": ("Bangladesh income tax note for a resident individual", "Tax"),
    "bd_employer_registration_note": ("Bangladesh employer registration note", "Team"),
    "usd_sgd": ("Singapore dollars per US dollar", "Banking"),
    "usd_bdt": ("Bangladeshi taka per US dollar", "Banking"),
    "sg_bank_inward_tt_fee_sgd": ("Singapore bank fee per incoming transfer (SGD)", "Banking"),
    "sg_bank_fx_spread_pct": ("Singapore bank currency spread", "Banking"),
    "sg_bank_business_account_monthly_fee_sgd": ("Singapore business account fee per month (SGD)", "Banking"),
    "sg_to_bd_swift_fee_sgd": ("SWIFT transfer fee, Singapore to Bangladesh (SGD)", "Banking"),
    "sg_to_bd_swift_agent_fee_usd": ("SWIFT intermediary bank fee (USD)", "Banking"),
    "wise_sg_to_bd_fee_pct": ("Wise fee, Singapore to Bangladesh (percent)", "Banking"),
    "wise_sg_to_bd_fixed_sgd": ("Wise fixed fee, Singapore to Bangladesh (SGD)", "Banking"),
    "wise_business_supports_bdt_payout": ("Wise Business can pay out in taka", "Banking"),
    "bd_inward_remittance_incentive_pct": ("Bangladesh inward remittance cash incentive", "Banking"),
    "eor_bd_monthly_fee_usd": ("Employer-of-record fee in Bangladesh per employee per month (USD)", "Team"),
    "conv_install_to_paid_d35": ("Install-to-paid conversion after 35 days, all apps", "Marketing"),
    "conv_hard_paywall": ("Install-to-paid conversion, hard paywall apps", "Marketing"),
    "conv_freemium": ("Install-to-paid conversion, freemium apps", "Marketing"),
    "monthly_churn_benchmark": ("Benchmark monthly churn of subscribers", "Marketing"),
    "annual_plan_share_benchmark": ("Benchmark share of subscribers on annual plans", "Marketing"),
    "refund_rate_benchmark": ("Benchmark refund rate", "Marketing"),
    "competitor_prices": ("Competitor subscription prices", "Marketing"),
    "islamic_app_category_note": ("Note on the Islamic app category", "Marketing"),
    "airwallex_plan_explore_monthly_fee_sgd": ("Airwallex Explore plan, per month (SGD)", "Worst case"),
    "airwallex_receive_usd_sgd_global_account_fee_pct": ("Airwallex fee for receiving US or Singapore dollars", "Worst case"),
    "airwallex_fx_margin_usd_sgd_pct": ("Airwallex currency margin, US to Singapore dollars", "Worst case"),
    "airwallex_fx_margin_usd_bdt_pct": ("Airwallex currency margin, to Bangladeshi taka", "Worst case"),
    "airwallex_bdt_local_payout_fee_sgd": ("Airwallex fee per local payout in Bangladesh (SGD)", "Worst case"),
    "sg_dividend_withholding_tax_rate": ("Singapore tax withheld on dividends paid abroad", "Worst case"),
    "airwallex_plan_grow_monthly_fee_sgd": ("Airwallex Grow plan, per month (SGD)", "Banking"),
    "airwallex_receive_swift_inbound_fee_sgd_range_low": ("Airwallex fee per incoming SWIFT payment, low end (SGD)", "Banking"),
    "airwallex_auto_conversion_fee_pct": ("Airwallex automatic currency conversion fee", "Banking"),
    "airwallex_apple_google_payout_supported": ("Can Apple and Google pay into an Airwallex account?", "Banking"),
    "airwallex_bdt_local_payout_supported": ("Airwallex can pay out in taka in Bangladesh", "Banking"),
    "airwallex_swift_payout_fee_sgd_sha": ("Airwallex SWIFT payout fee, shared charges (SGD)", "Banking"),
    "airwallex_bdt_local_payout_limit_bdt_individual_payer": ("Airwallex taka payout limit for individual payers (BDT)", "Banking"),
    "bd_inward_remittance_bank_fee_bdt": ("Bangladeshi bank fee per transfer received, low end (BDT)", "Banking"),
    "bd_cash_incentive_freelancer_ites_pct": ("Bangladesh cash incentive for IT freelancers' export income", "Banking"),
    "bd_ites_exemption_in_force_2026_27": ("Bangladesh tax exemption for IT services income in force", "Tax"),
    "bd_ites_exemption_end_date": ("Bangladesh IT services tax exemption ends", "Tax"),
    "bd_dividend_tax_rate_resident_individual": ("Bangladesh tax on a Bangladeshi company's dividend, resident individual", "Tax"),
    "sg_bd_treaty_dividend_rate": ("Singapore-Bangladesh tax treaty rate on dividends", "Tax"),
    "bd_income_tax_tax_free_threshold_bdt": ("Bangladesh tax-free income per year (BDT)", "Tax"),
    "bd_income_tax_slabs_2026_27": ("Bangladesh income tax rates, 2026-27", "Tax"),
    "bd_ait_on_inward_remittance": ("Bangladesh tax deducted at source on money received from abroad", "Tax"),
    "sg_withholding_tax_on_fees_to_individuals_in_bangladesh": ("Singapore tax withheld on fees paid to people in Bangladesh", "Tax"),
    "sg_service_fees_deductible_for_company": ("Fees paid for services can be deducted from Singapore profit", "Tax"),
}


def _family(key: str):
    prefix, _, iso = key.rpartition("_")
    if prefix in _FAMILIES and iso in COUNTRIES:
        return _FAMILIES[prefix], iso
    return None, None


def _group(key: str) -> str:
    if key in _EXACT:
        return _EXACT[key][1]
    fam, _ = _family(key)
    if fam:
        return fam[1]
    raise ValueError(f"no sheet group for research key {key!r}; add it to _EXACT or _FAMILIES")


def _label(key: str) -> str:
    if key in _EXACT:
        return _EXACT[key][0]
    fam, iso = _family(key)
    if fam:
        return f"{fam[0]} \u2014 {COUNTRIES[iso]} ({iso.upper()})"
    raise ValueError(f"no label for research key {key!r}; add it to _EXACT or _FAMILIES")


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
            kind = next((k for k in ("founder", "sourced") if r["note"].startswith(k)), "assumption")
            label, group = META[key]
            source = r["source_url"] if kind != "assumption" else r["note"] + (
                f" (source: {r['source_url']})" if r["source_url"] else "")
        else:
            kind, label, group, source = "sourced", _label(key), _group(key), r["source_url"]
        out.append(Input(key, label, r["value"], r["unit"], source, r["checked"], kind, group))
    out.sort(key=lambda i: GROUPS.index(i.sheet_group))  # stable: keeps file order within a group
    return out


def inputs_dict() -> dict:
    return {i.key: i.value for i in load_inputs()}
