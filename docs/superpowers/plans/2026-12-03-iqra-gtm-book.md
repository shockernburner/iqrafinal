# IQRA GTM Book Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build IQRA's go-to-market book as one formula-driven Excel model, plus a Word book and an HTML one-pager generated from that model's computed values.

**Architecture:**
- **Research:** sourced figures land as JSON records.
- **Inputs:** an inputs register merges those records with stated assumptions.
- **Reference model:** a plain-Python model computes every output, and tests pin it to hand-checked values.
- **Excel:** the workbook builder writes the same logic as Excel formulas. It is recalculated in Python with the `formulas` package and must match the reference model to within 0.01%.
- **Word and HTML:** both are generated only from `values.json`, which is extracted from the recalculated workbook.
- **Cross-format check:** a checker proves every number in Word and HTML matches the workbook.

**Tech Stack:**
- Python 3.14, run in a venv at `outputs/gtm-book/.venv`.
- Spreadsheet: `openpyxl` and `formulas` (recalculation, since there's no Excel or LibreOffice on this Mac).
- Word and charts: `python-docx` and `matplotlib`.
- Tests: `pytest`.
- HTML: hand-written HTML and CSS, with inline SVG charts and no external scripts.

**Spec:** `docs/superpowers/specs/2026-12-02-iqra-gtm-book-design.md`

## Global Constraints

- All deliverables are in `outputs/gtm-book/`: `IQRA_GTM_Book.xlsx`, `IQRA_GTM_Book.docx`, `IQRA_GTM_OnePager.html`. The scripts are in `outputs/gtm-book/build/`.
- **User unit:** monthly active users (MAU). The phrases "concurrent" and "online at once" never appear as a model unit.
- **Currency:** USD, with SGD alongside. The FX rate is an input with a source and date.
- **Timeline:** 14 monthly columns. M-1 = Dec 2026 and M0 = Jan 2027 are pre-launch. M1 = Feb 2027 is the Ramadan launch, through M12 = Jan 2028. The launch month is an input.
- **Tiers:**
  - **Free:** 5 messages, then 1 a day.
  - **Plus:** unlimited text with a fair-use cap of 100 a day.
  - **Premium:** Plus, plus voice and attachments.
  - **Billing:** monthly and annual.
  - **IQRA API:** billed directly, starting M6, shown as upside.
- **Base case:** Replit + Sonnet 5.5, $0.0245 per answer measured. $0.0274 modelled is the sensitivity.
- **Target margin:** 30%, as an input.
- **Spend levels:**
  - **Base:** spend only while the cost of winning a paying subscriber pays back within 6 months.
  - **Lean:** 0.5× Base.
  - **Push:** 2× Base.
  - **Headline "number to spend":** Base peak cash.
- **Team accounts:** partners, scholars and educators get free Premium accounts. The count is an input, costed as a team line. There are no salaries until a paying-subscriber threshold (an input) adds a Bangladesh hire (salary as an input).
- **Real usage, Replit Sep 5 – Dec 3 2026:** $100.46 total, of which AI $11.82, hosting $3.92, traffic $0.62 and storage $84.11. Admin dashboard: 58 users, 496 answers, 100,747 of 106,490 files indexed.
- **Tax:** Vantward was incorporated Feb 2026 and its first Year of Assessment is 2027. The start-up exemption is applied, marked "confirm with accountant". It is not GST-registered. AWS credits are shown both with and without.
- **Every input** has a unit, a source URL or "assumption: <reason>", and a date checked.
- **Allowed spreadsheet functions:** `SUM`, `SUMPRODUCT`, `MIN`, `MAX`, `IF`, `AND`, `OR`, `ROUND`, `ROUNDUP`, `CEILING`, `INDEX`, `MATCH`. No `XLOOKUP`, `FILTER`, `SEQUENCE`, `LET` or `LAMBDA`.
- **Excel layout:** inputs are yellow cells with blue text. Calculation sheets contain formulas only. The workbook is set to recalculate fully on load.
- **Tax wording:** sections touching tax say "confirm with your Singapore accountant". The book gives no tax or legal advice.

## Review Focus

1. **A price below cost after rounding to a store price point.** Rounding must go up, never down. Covered by a Task 3 test.
2. **Months before launch, and before the first store payout, produce negative cash.** Peak cash must include the payout lag. A model that books revenue in the month of sale understates the "number to spend". Covered by a Task 3 test.
3. **A heavy Plus user hitting the 100-a-day cap.** The cost per subscriber must use the *average* usage input, and a sensitivity row shows the cost at the cap. Covered by a Task 3 test.
4. **The Excel file opened in real Excel or Google Sheets.** It must show the same values as the Python recalculation, with no `#NAME?`. Covered by Task 4's function allow-list test.
5. **A number in the Word or HTML that was typed by hand.** The checker must find zero unmatched figures in the body text. Covered by Task 6.

---

### Task 1: Research (six parallel subagents) and research validation

**Files:**
- Create: `outputs/gtm-book/research/{stores,singapore_tax,banking,ai_voice,hosting,markets}.json`
- Create: `outputs/gtm-book/build/research_schema.py`
- Test: `outputs/gtm-book/tests/test_research.py`
- Create: `outputs/gtm-book/requirements.txt` (`openpyxl`, `formulas`, `python-docx`, `matplotlib`, `pytest`) and `.venv`

**Interfaces:**
- Produces: each JSON file is a list of records. Each record is `{"key": str, "value": float|str, "unit": str, "source_url": str, "checked": "YYYY-MM-DD", "confidence": "high"|"medium"|"low", "note": str}`.
- Produces: `load_research(dir: Path) -> dict[str, dict]`, keyed by `key`, which raises on duplicate keys.

- [ ] **Step 1: Set up the venv**
  - Run: `python3 -m venv outputs/gtm-book/.venv && outputs/gtm-book/.venv/bin/pip install -r outputs/gtm-book/requirements.txt`
  - Expected: it installs without error.
- [ ] **Step 2: Dispatch six research subagents in parallel, one per file.** Each one gets the spec's "Research" section for its topic, the record schema, and the rule to use primary sources only (vendor pricing pages, IRAS, MAS, apple.com/google.com developer docs). Required keys:
  - `stores`:
    - `apple_fee_small_business`, `apple_fee_standard`, `google_fee_subscription`;
    - `apple_payout_lag_days`, `google_payout_lag_days`;
    - for each launch candidate, `store_collects_vat_<iso2>` and `vat_rate_<iso2>`;
    - the price-point grid rule;
    - `revenuecat_free_threshold_usd` and `revenuecat_fee_pct`;
    - `stripe_fee_pct` and `stripe_fee_fixed_usd`.
  - `singapore_tax`: `cit_rate`, the start-up exemption tiers and conditions, the partial exemption tiers, `gst_registration_threshold_sgd`, the GST treatment of store proceeds and of API sales to overseas businesses, and the corporate income tax rebate for YA2027 if announced.
  - `banking`: SG bank charges for receiving USD payouts, the typical FX spread, outbound SG→BD salary transfer fees (bank SWIFT and Wise), and `usd_sgd`.
  - `ai_voice`:
    - Anthropic prices per MTok for Sonnet 5.5 and Haiku 5.5 (input, output, cache read, cache write);
    - AWS Bedrock prices for the same models;
    - speech-to-text and text-to-speech prices per minute for two named vendors each;
    - the image/PDF input token rule.
  - `hosting`:
    - Replit plan prices, Autoscale, Postgres compute and storage, object storage, and egress;
    - **what Replit "Storage" covers** (database, object storage or both);
    - AWS App Runner or ECS Fargate, RDS/Aurora Postgres, S3 and egress;
    - AWS Activate tiers and the rule on credits a second time for the same company.
  - `markets`: for about 15 candidate countries (`ID`, `PK`, `BD`, `EG`, `TR`, `MY`, `SA`, `AE`, `NG`, `GB`, `US`, `DE`, `FR`, `CA`, `SG`): Muslim population, smartphone penetration, GDP per capita (PPP), CPI for Android and iOS by region, subscription-app conversion benchmarks (e.g. RevenueCat's yearly report), and `ramadan_2027_start`.
- [ ] **Step 3: Write tests in `test_research.py`**
  - `test_every_record_has_source_and_date`: each record has `source_url` starting `https://`, or a `note` starting `assumption:`, and `checked` matches `\d{4}-\d{2}-\d{2}`.
  - `test_required_keys_present`: every key listed in Step 2 is present.
  - `test_no_duplicate_keys`: `load_research` raises `ValueError` on a duplicate.
- [ ] **Step 4: Run the tests and make sure they fail**, then implement `load_research`. Fill any gaps by re-dispatching the agent that owns the missing keys.
  - Run: `outputs/gtm-book/.venv/bin/pytest outputs/gtm-book/tests/test_research.py -v`
  - Expected: PASS
- [ ] **Step 5: Commit**: `git add outputs/gtm-book/research outputs/gtm-book/build/research_schema.py outputs/gtm-book/tests/test_research.py outputs/gtm-book/requirements.txt && git commit -m "Add sourced research for the GTM book"`. Add `.venv` to `.gitignore`.

### Task 2: Inputs register

**Files:**
- Create: `outputs/gtm-book/build/assumptions.json`, holding the founder facts and stated assumptions, in the same record schema with `note: "assumption: …"`.
- Create: `outputs/gtm-book/build/inputs.py`
- Test: `outputs/gtm-book/tests/test_inputs.py`

**Interfaces:**
- Consumes: `load_research`.
- Produces: `@dataclass Input(key, label, value, unit, source, checked, kind: Literal["sourced","assumption","founder"], sheet_group: str)`.
- Produces: `load_inputs() -> list[Input]`, in display order. Founder and assumption records override research only where the key is listed in `OVERRIDES`.
- Produces: `inputs_dict() -> dict[str, float|str]`.

Required assumption and founder keys, with their defaults:

| Key | Default |
|---|---|
| `free_lifetime_msgs` | 5 |
| `free_daily_msgs` | 1 |
| `fair_use_cap_per_day` | 100 |
| `target_margin` | 0.30 |
| `annual_months_charged` | 10 (2 months free) |
| `q_per_day_free_active` | 0.4 |
| `q_per_day_plus` | 3 |
| `q_per_day_premium` | 4 |
| `voice_min_per_month_premium` | 60 |
| `attachments_per_month_premium` | 20 |
| `attachment_extra_input_tokens` | 3000 |
| `cost_per_answer_measured` | 0.0245 |
| `non_english_share` | 0.3 |
| `keyword_call_cost` | 0.0005 |
| `team_premium_accounts` | 20 |
| `hire_threshold_subs` | 2000 |
| `bd_hire_salary_usd_month` | 600 |
| `web_share_of_subs` | 0.15 |
| `annual_share_of_subs` | 0.35 |
| `free_to_paid_conv` | from the `markets` benchmark |
| `monthly_churn` | 0.08 |
| `refund_rate` | 0.02 |
| `payback_months_target` | 6 |
| `api_start_month` | 6 |
| `haiku_share_mixed` | 0.7 |
| `replit_90d_*` | the four real figures |
| `storage_growth_gb_month` | from the 90-day trend |
| `incorporation` | "2026-02" |
| `gst_registered` | false |
| `aws_credits_usd_scenario` | from the Activate tier |
| `launch_month` | "2027-02" |
| `price_bands` | `hi`, `mid`, `low`, with a country→band map |

- [ ] **Step 1: Write the failing tests**
  - `test_all_model_keys_resolve`: every key in `build/model_ref.REQUIRED_KEYS` is in `inputs_dict()`. Import it lazily and skip if Task 3 isn't done; it is re-run in Task 3.
  - `test_assumptions_are_labelled`: `kind=="assumption"` implies a `source` starting `"assumption:"`.
  - `test_founder_facts`: `inputs_dict()["incorporation"]=="2026-02"`, `["gst_registered"] is False`, `["cost_per_answer_measured"]==0.0245`.
- [ ] **Step 2: Run them and make sure they fail.** Run: `…/pytest outputs/gtm-book/tests/test_inputs.py -v`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement `inputs.py` and `assumptions.json`.**
- [ ] **Step 4: Run the tests.** Expected: PASS (the resolve test is skipped until Task 3).
- [ ] **Step 5: Commit** with `"Add the GTM inputs register"`.

### Task 3: Reference model (plain Python)

**Files:**
- Create: `outputs/gtm-book/build/model_ref.py`
- Test: `outputs/gtm-book/tests/test_model_ref.py`

**Interfaces:**
- Consumes: `inputs_dict()`.
- Produces: `REQUIRED_KEYS: set[str]`.
- Produces: `compute(inp: dict) -> dict[str, float | list[float]]`. It returns exactly the output names below, which become Excel defined names and the keys of `values.json`:
  - **Cost per answer:** `cost_answer_sonnet55`, `cost_answer_haiku55`, `cost_answer_mixed`.
  - **Monthly cost per user:** `cost_free_user_m`, `cost_plus_sub_m`, `cost_premium_sub_m`, and `cost_plus_sub_at_cap_m` (sensitivity).
  - **Prices:** `price_{plus|premium}_{m|y}_{hi|mid|low}`, 12 names.
  - **Waterfall for Plus monthly, hi band:** `wf_gross`, `wf_vat`, `wf_store_fee`, `wf_cost`, `wf_tax`, `wf_profit`.
  - **For each `lvl` in `lean`, `base`, `push`:**
    - `peak_cash_{lvl}`;
    - `breakeven_month_{lvl}`, as an int index 1..12, or 0 for not within 12 months;
    - `y1_revenue_{lvl}`, `y1_profit_pre_tax_{lvl}`, `y1_tax_{lvl}`, `y1_profit_after_tax_{lvl}`.
  - **Monthly series (14 items each):** `series_{revenue|costs|profit|cum_cash|subs|mau}_base`.
  - **Scenarios:** `scen_cost_m12_{replit_sonnet|haiku|mixed|aws_credits|aws_nocredits}`.
  - **API:** `api_price_per_1k`, `api_y1_revenue`.
  - **Storage:** `storage_cost_m12`.

The formulas are pinned here, and Task 4 must write the same ones in Excel:
- **Cost per answer (per model):**
  ```
  ((in_tok*tf - cache_tok*tf)*p_in + cache_tok*tf*p_cache + (out_tok*tf + think)*p_out)/1e6
      + non_english_share*keyword_call_cost
  ```
  The base case uses `cost_per_answer_measured` in place of the Sonnet formula; the formula is the sensitivity. `mixed = haiku_share*haiku + (1-haiku_share)*sonnet`.
- **Subscriber cost per month:**
  ```
  q_per_day*30.4*cost_answer + hosting_per_mau + revenuecat_per_sub
  ```
  Premium adds `voice_min*(stt+tts per min) + attachments*(attachment tokens*p_in*tf/1e6 + storage per file)`.
- **Price (VAT-inclusive store price):**
  ```
  P = cost/(1-margin) / ((1-store_fee)/(1+vat))
  ```
  Then `ROUNDUP` to the next `x.99` in USD per band. Annual price is `monthly_price*annual_months_charged`, rounded the same way.
- **Cash timing:**
  - Store proceeds arrive `ROUND(payout_lag_days/30)` months after sale.
  - Stripe proceeds arrive in the same month.
  - Annual subscriptions are paid in full in the month of sale.
- **Peak cash:**
  ```
  -MIN(0, cumulative cash flow over M-1..M12)
  ```
  One-off costs are included: Apple $99, Google $25, legal and accounting setup.
- **Tax:**
  - Computed on YA2027 chargeable income: the sum of M-1..M12 profit, floored at 0.
  - Start-up exemption tiers and the 17% rate come from `singapore_tax`.
  - The CIT rebate is included only if announced for YA2027.
- **Base marketing spend:**
  - `max_cpi = free_to_paid_conv * (net price - cost) * payback_months_target`, per band.
  - Monthly installs = `spend_band/CPI_band + organic`.
  - Lean and Push scale spend by 0.5 and 2.
- **Team accounts:** `team_premium_accounts * cost_premium_sub_m` every month.
- **Hire:** salary plus SG→BD transfer fee from the first month in which subscribers ≥ `hire_threshold_subs`.

- [ ] **Step 1: Write failing tests with hand-computed values**
  - `test_cost_answer_sonnet55_formula`: with in 7400, out 800, cache 1500, tf 1.3, think 150, prices 2/10/0.1 and non-English 0, the result equals `((7400*1.3-1500*1.3)*2 + 1500*1.3*0.1 + (800*1.3+150)*10)/1e6` to 1e-9.
  - `test_price_rounds_up_to_99`: cost 1.00, margin 0.30, fee 0.15, VAT 0.09 gives exactly `1.99`. Unrounded it is 1.8323; rounded up to x.99 that is 1.99.
  - `test_price_never_below_cost_after_fees`: for every band and tier, `price/(1+vat)*(1-fee) >= cost`.
  - `test_payout_lag_delays_cash`: a single sale in M1 with a 60-day lag shows its cash in M3 and none in M1–M2.
  - `test_peak_cash_includes_prelaunch`: with zero sales, `peak_cash_base` equals the sum of all M-1..M12 costs.
  - `test_cap_sensitivity_exceeds_average`: `cost_plus_sub_at_cap_m > cost_plus_sub_m`.
  - `test_startup_exemption_tiers`: chargeable S$150,000 gives tax equal to the hand calculation from the `singapore_tax` tiers. The test reads the tier values from research, not literals.
  - `test_spend_levels_ordered`: `peak_cash_lean <= peak_cash_base <= peak_cash_push`.
  - `test_series_lengths`: every `series_*` has 14 items.
- [ ] **Step 2: Run them and make sure they fail.** Run: `…/pytest outputs/gtm-book/tests/test_model_ref.py -v`
- [ ] **Step 3: Implement `compute`**, plus `REQUIRED_KEYS` listing every input key it reads.
- [ ] **Step 4: Run the Task 2 and Task 3 tests.** Expected: all PASS, including `test_all_model_keys_resolve`.
- [ ] **Step 5: Commit** with `"Add reference GTM model"`.

### Task 4: Excel workbook builder

**Files:**
- Create: `outputs/gtm-book/build/build_xlsx.py`
- Create: `outputs/gtm-book/build/recalc.py`
- Test: `outputs/gtm-book/tests/test_xlsx.py`

**Interfaces:**
- Consumes: `load_inputs()`, the output names of `compute`, and `load_research` (for the Sources sheet).
- Produces: `build_workbook(path: Path) -> None`.
  - **Sheets, in this order:** Dashboard, Inputs, Unit costs, Pricing, Countries, P&L, Money flow & tax, API, Scenarios, Marketing plan, Sources & checks.
  - **Defined names:** every Input has a workbook defined name `in_<key>`. Every `compute` output has a defined name of the same name. Series outputs are 14-cell row ranges.
- Produces: `recalc(path: Path) -> dict[str, float | list[float]]`. It evaluates the workbook with `formulas`, returns every output defined name's value, and raises `FormulaError` listing any cell that evaluates to an Excel error.

- [ ] **Step 1: Write the failing tests**
  - `test_recalc_has_no_errors`: `recalc()` raises nothing.
  - `test_matches_reference_model`: for every output name, the result is within 0.01% relative (or 1e-6 absolute) of `compute(inputs_dict())`.
  - `test_calc_sheets_have_no_hardcoded_numbers`: on every sheet except Inputs and Sources & checks, no cell holds a bare numeric constant. Allowed exceptions: column/period labels and the 0.5/2 spend multipliers, which must be on Inputs anyway.
  - `test_only_allowed_functions`: every formula's function names are in the allow-list from Global Constraints.
  - `test_inputs_are_styled_and_sourced`: every Inputs row has a yellow fill, blue font, and non-empty source and date columns.
  - `test_full_calc_on_load`: `wb.calculation.fullCalcOnLoad is True`.
- [ ] **Step 2: Run them and make sure they fail.**
- [ ] **Step 3: Implement the builder.**
  - The Dashboard shows the headline names.
  - The Countries sheet shows a scored ranking: `score = weights · normalised(Muslim population, smartphone penetration, PPP, 1/CPI)`. Weights are inputs.
  - Waves are assigned by rank: Wave 1 is the top 5 at M1 (Ramadan), Wave 2 the next 5 at M4, and Wave 3 the rest at M7.
  - The Marketing plan sheet has channel splits per wave as inputs, plus a campaign calendar with Ramadan, Eid al-Fitr, Dhul Hijjah/Eid al-Adha and the Islamic New Year, dated from research.
  - The Sources & checks sheet lists every research record, plus a check log that Task 7 fills in.
  - **The API sheet** has three packages: Starter, Growth and Scale.
    - **Each package sets:** a monthly answer allowance, a price per 1,000 answers, an overage rate and a rate limit.
    - **Price per 1,000 answers:** `cost_answer*1000/(1-margin)/(1-stripe_fee_pct)`, plus the fixed fee.
    - **Target customers:** Islamic finance apps, Quran and prayer apps, halal marketplaces, and Islamic schools and learning platforms.
    - **Its own P&L** starts at `api_start_month`.
  - **The Money flow & tax sheet** shows the store payout reaching the SG bank (fees and FX spread), then the costs of salary transfers to Bangladesh. It also lists storage-reduction options with their monthly saving.
- [ ] **Step 4: Run the tests.** Run: `…/pytest outputs/gtm-book/tests/test_xlsx.py -v`. Expected: PASS.
- [ ] **Step 5: Commit** the build script, tests and the generated `IQRA_GTM_Book.xlsx` with `"Build the GTM Excel model"`.

### Task 5: Values export and the Word book

**Files:**
- Create: `outputs/gtm-book/build/export_values.py`, which writes `outputs/gtm-book/build/values.json` from `recalc()`.
- Create: `outputs/gtm-book/build/narrative/01-executive-summary.md` … `12-sources.md`.
- Create: `outputs/gtm-book/build/build_docx.py`
- Create: `outputs/gtm-book/build/charts.py`
- Test: `outputs/gtm-book/tests/test_docx.py`

**Interfaces:**
- Consumes: `recalc`.
- Produces: `values.json`, a flat dict of output names. Money is rounded to 2 dp for display only; raw values are kept.
- Produces: `fmt(name: str, kind: Literal["usd","sgd","pct","int","month"]) -> str`.
- Produces: `render(text: str, values: dict) -> str`, which replaces `{{name|kind}}` and raises `KeyError` on an unknown name.
- Produces: `charts.py` functions `waterfall_png`, `breakeven_png`, `scenarios_png` and `waves_png`, as `(values, out: Path) -> Path`.

**The narrative:**
- **Structure:** the spec's 12 sections, each opening with a three-line "At a glance".
- **Numbers:** they appear only as `{{…}}` placeholders, never typed.
- **Voice:** written as IQRA's CMO, in plain English.
- **Countries section:** names the launch waves and says why each country is in its wave.
- **Risks section must cover:**
  - store rejection;
  - AWS Activate eligibility after EraseAI's credits, and how to ask AWS;
  - Haiku quality, which needs a scholar blind test;
  - AWS credit eligibility;
  - knowledge-base licensing for the API;
  - employer registration in Bangladesh;
  - payout FX risk;
  - storage cost growth;
  - the 5-message wall hurting ratings, and its mitigation.

- [ ] **Step 1: Write the failing tests**
  - `test_no_unresolved_placeholders`: the built docx text contains no `{{` and no `}}`.
  - `test_unknown_placeholder_raises`: `render("{{nope|usd}}", values)` raises `KeyError`.
  - `test_all_twelve_sections_present`: Heading 1 texts equal the spec's 12 section titles, in order.
  - `test_tax_sections_carry_caveat`: sections 5 and 6 contain "confirm with your Singapore accountant".
- [ ] **Step 2: Run them and make sure they fail.**
- [ ] **Step 3: Implement the export, the narrative, the charts and the docx builder.** Use Arial, with tables from values and charts as PNG at 150 dpi.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** with `"Generate the GTM Word book from model values"`.

### Task 6: HTML one-pager and the cross-format checker

**Files:**
- Create: `outputs/gtm-book/build/onepager_template.html`
- Create: `outputs/gtm-book/build/build_html.py`
- Create: `outputs/gtm-book/build/check_consistency.py`
- Test: `outputs/gtm-book/tests/test_html.py`, `outputs/gtm-book/tests/test_consistency.py`

**Interfaces:**
- Consumes: `values.json`, `render` and `fmt`.
- Produces: `IQRA_GTM_OnePager.html`.
  - **Sections:** headline numbers; one price card per tier; the subscriber waterfall; the break-even curve; launch waves; scenario savings bars; the campaign timeline.
  - **Charts:** inline SVG generated in Python.
  - **Styling:** colour tokens on `:root` with dark-mode overrides, a 16px side gutter, and no horizontal scroll at 375px.
  - **Title:** `IQRA GTM Book`.
- Produces: `check(docx: Path, html: Path, values: dict) -> list[str]`. It extracts every currency, percentage and month figure from body text, excluding headings, dates, page numbers and the narrative's fixed facts listed in `ALLOWED_LITERALS`, such as "5 free messages" and "15%". It returns figures that don't equal some `fmt(name, kind)` of a value.

- [ ] **Step 1: Write the failing tests**
  - `test_html_has_no_placeholders_or_external_scripts`: no `{{`, and no `<script src=`.
  - `test_html_dark_mode_tokens`: contains `@media (prefers-color-scheme: dark)` and `:root[data-theme="dark"]`.
  - `test_consistency_clean`: `check(...) == []`.
  - `test_consistency_catches_typed_number`: inject "$123.45" into a copy of the HTML, and `check` reports it.
- [ ] **Step 2: Run them and make sure they fail.**
- [ ] **Step 3: Implement the template, the builder and the checker.** Then look at the page in the built-in browser at 1280px and 375px wide, in light and dark.
- [ ] **Step 4: Run the full test suite.** Run: `…/pytest outputs/gtm-book/tests -v`. Expected: all PASS.
- [ ] **Step 5: Commit** with `"Generate the GTM one-pager and cross-format check"`.

### Task 7: Independent verification and delivery

**Files:**
- Create: `outputs/gtm-book/build/make_all.sh`, which runs build_xlsx → export_values → build_docx → build_html → check_consistency → pytest.
- Modify: the Excel check log on Sources & checks, via `build_xlsx.py`, from `outputs/gtm-book/build/check_log.json`.

- [ ] **Step 1: Run `make_all.sh`.** Expected: every stage succeeds and pytest is all green.
- [ ] **Step 2: Independent recomputation.** Dispatch a fresh reviewer subagent that has not seen `model_ref.py`. Give it the spec, `inputs_dict()` dumped as JSON and the pinned formulas from Task 3. It recomputes these headline outputs in its own script:
  - the 12 prices;
  - the three peak cash figures;
  - the break-even months;
  - Y1 profit after tax for Base.
  Any difference above 0.01% is a bug to fix in whichever side is wrong, then rerun Step 1.
- [ ] **Step 3: Source audit.** Dispatch a fresh reviewer subagent to open every `high`/`medium` research URL and confirm the value. Mismatches go back into the research JSON with the new date, then rerun Step 1.
- [ ] **Step 4: Record checks.** Write the results of Steps 2–3 into `check_log.json`, then rebuild.
- [ ] **Step 5: Read-through.** I read all three deliverables as the founder would, checking:
  - one-look clarity of the one-pager;
  - prices that look sensible against competing apps;
  - no contradictions between sections.
- [ ] **Step 6: Publish the one-pager as a private claude.ai Artifact.** First load the artifact-design skill. Icon "chart".
- [ ] **Step 7: Commit and push the branch:** `git add outputs/gtm-book docs/superpowers && git commit -m "Verify and deliver the IQRA GTM book" && git push -u origin docs/gtm-book`
