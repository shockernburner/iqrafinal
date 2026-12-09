# IQRA go-to-market book: design

Date: 2 December 2026 · Status: draft for approval


## Changes since approval (3 Dec 2026)

These replace anything below that disagrees with them.

- **Haiku 5.5 is the main plan** (founder's decision). Sonnet 5.5 and a mix are comparisons. Scholars still need to check a sample of Haiku's answers. The live app now asks Haiku first (PR #16); whether Replit offers it is confirmed from the logs after republishing.
- **List prices sit at the market price** wherever that is above the lowest price that covers costs. Prices built from cost alone never paid back the fixed costs. Both prices are shown.
- **2.1% of installs become subscribers**, the published median for apps with a free version. The first model assumed 5%.
- **Ads are judged per country.** Lean has none. Base runs ads only where they pay back within 6 months, plus a one-off $500 test. Push runs them anyway, to show the cost of forcing growth.
- **IQRA answers in the user's own language.** Only the menus are English.
- **The API list price** is an assumption ($20 per 1,000 answers), shown beside its cost.

## Intent

IQRA is moving from a free, donation-funded web app to a **self-sustaining paid app** on Google Play and the Apple App Store, published by Vantward Solutions Pte Ltd (Singapore). The goal is for subscription and API income to pay all running costs with a profit after Singapore tax. The goal is not investor-style growth.

The founder needs a go-to-market (GTM) book, written from the CMO's point of view, that shows at a glance:
- what each subscription must cost to be profitable after store cuts and taxes;
- how much money is needed to get onto the stores and reach break-even (the "number to spend");
- where to launch, how to market, and in what order;
- how much AWS (with startup credits) and Claude Haiku would save.

## Decisions already made by the founder

- **Free tier:** 5 free messages, then a subscription is required. The founder asked for a view on whether that hurts marketing. The book adopts the agreed suggestion: after the 5, users get **1 free question a day** (protects store ratings and IQRA's reputation; ~$0.75/month per daily free user on Sonnet 5.5).
- **Paid tiers (monthly and annual), sold through Apple and Google in-app purchase:**
  - **Plus:** unlimited text chat, with a quiet fair-use cap (~100 questions/day).
  - **Premium:** Plus, plus live voice chat and attachment upload.
- **All donation features are removed from the app:** Donate page, Donors page and the corporate-sponsor marquee. Apple only allows in-app donations for registered nonprofits, and Vantward is a company.
- **IQRA API** for companies and developer teams, sold separately and billed directly (not through the stores).
- **Prices are derived from costs**, not chosen first. The launch budget is an *output* of the model, not an input.
- **Build approach:** one Excel model is the single source of truth. The Word book and the HTML one-pager are generated from its calculated values, so every number in all three versions matches.

## Goals

1. **Unit economics:** cost to serve one Plus subscriber, one Premium subscriber, one free user and one API call, per month.
2. **Price setting:** monthly and annual prices per tier, per country price band, that hit the target margin after store fees, store-collected GST/VAT and Singapore tax.
3. **Store launch budget and cash need:** one-off setup costs plus operating losses until break-even, with the peak cash requirement shown as the headline "number to spend".
4. **12-month P&L:** monthly, from installs to subscribers, revenue, store cuts, taxes, costs and profit.
5. **Money flow:** customer → Apple/Google → Singapore bank → occasional onward transfers, with each fee, FX spread and withholding step costed.
6. **Tax and VAT:** what Vantward owes in Singapore (corporate tax, GST registration), and what Apple and Google collect on its behalf abroad.
7. **Cost-down scenarios:** Replit + Sonnet 5.5 (today); own Anthropic key + Haiku 5.5; mixed routing (Haiku for everyday questions, Sonnet for complex ones); AWS (Bedrock + hosting) with AWS Activate credits.
8. **GTM plan:** launch countries in waves, positioning, channels, campaign calendar, marketing budget per wave, KPIs.
9. **API business:** pricing, packages, target customers, and the API's own P&L.

## Non-goals

- Building the paid features, the paywall or the API. The book prices and plans them; building them is separate work.
- Formal tax or legal advice. Tax treatment is researched from official sources and flagged "confirm with your Singapore accountant" wherever the answer depends on facts about Vantward.
- Investor fundraising material.

## Anti-goals (a failure even if it's delivered)

- Any number that differs between the Excel, Word and HTML versions.
- Any hard-coded result in the Excel where a formula belongs, or any formula error.
- Any price, fee or tax rate without a source and a date.
- Mixing up "people online at once" and "monthly active users". The earlier budgets differed by about 45× because of this. **The book uses monthly active users (MAU)** as its user unit and states daily usage assumptions explicitly.
- Prices that look profitable only because free-user costs, voice/attachment costs or refunds were left out.

## Constraints and known facts (from the codebase and earlier work)

- **Measured AI cost:** $0.0245 per answer on Claude Sonnet 5.5 with prompt caching (from production logs; `docs/cost-reductions.md`). Modelled cost is $0.0274; the book uses the measured figure and shows the modelled one as a sensitivity.
- **Token profile per question:** ~7,400 input tokens (Sonnet 4.6 tokenizer; ×1.3 for 5.x models), ~800 output, ~1,500 cacheable system-prompt tokens, ~150 thinking tokens at low effort (`outputs/IQRA_AppStore_Launch_Budget_3mo.xlsx`, Inputs tab).
- **Non-English questions** add a Haiku 4.5 keyword call at ~$0.0005 each.
- **Haiku 5.5** is ~16× cheaper per answer but is not on Replit's model list. It needs IQRA's own Anthropic API key. The scholars have never reviewed Haiku answers, so the book treats Haiku as a scenario that needs a blind quality test first, not as the base case.
- **Hosting today:** Replit Autoscale, Replit Postgres (now ~106k knowledge files; see the real usage figures below — storage is the largest current cost), Replit object storage, Resend email, Replit Core plan. Replit restructured plans in Feb 2026 (Pro replaced Teams) and cut cloud prices in Aug 2026. Replit does not document how its AI integration is billed; this must be confirmed before it is used as a number.
- **Voice transcription is a stub** (returns 501). There is no attachment upload and no public API. Their running costs must come from vendor pricing, not measurements.
- **Mobile wrappers:** Android via Trusted Web Activity, iOS via Capacitor. In-app subscriptions need Google Play Billing and StoreKit, typically through RevenueCat. RevenueCat's fee must be costed.
- **Publisher:** Vantward Solutions Pte Ltd, Singapore; payouts land in its Singapore bank account.
- **Timing:** Ramadan 2027 begins around early-to-mid February 2027, about 10 weeks from today. It is the year's peak for Islamic apps; the plan must say whether launch can hit it. The exact date is to be verified.

## Approaches considered

1. **One Excel model drives everything (chosen).** Inputs and formulas live in the workbook. After recalculation, a script reads the computed values and generates the Word book and the HTML one-pager. Research runs in parallel subagents, and an independent reviewer agent checks formulas, recomputes key outputs and audits every source. Slower, but the only way to meet "no mistakes" across three formats.
2. **Write the three versions separately.** Faster, but numbers drift between files. Rejected.
3. **Interactive HTML calculator as the master version.** Good for playing with prices, but Excel and Word become snapshots and Word readers can't recalculate. Rejected.

## Design

### Outputs

All in `outputs/gtm-book/`:
- `IQRA_GTM_Book.xlsx`: the model.
- `IQRA_GTM_Book.docx`: the written book.
- `IQRA_GTM_OnePager.html`: the one-look visual view. It is also published as a private claude.ai Artifact so it can be shared by link.
- `build/`: the generator scripts (Python), so the book can be regenerated after any input change.

### Excel model: sheets

1. **Dashboard:** headline numbers: prices per tier, break-even month, peak cash need ("number to spend"), year-1 revenue/profit, cost-down scenario savings.
2. **Inputs:** every assumption in one place, as yellow input cells with blue text, each with its unit, source URL and the date it was checked.
3. **Unit costs:**
   - **Per answer:** cost by model (Sonnet 5.5, Haiku 5.5, mixed routing).
   - **Voice:** cost per minute of speech-to-text plus text-to-speech, using named vendors.
   - **Attachments:** storage, plus extra input tokens for a document or image.
   - **Hosting, database, email and RevenueCat:** cost per MAU.
   - **Totals:** monthly cost per free user, per Plus subscriber and per Premium subscriber, at stated usage levels (questions/day, voice minutes, attachments).
4. **Pricing:**
   - **Price formula:** price is worked back from cost, store fee, store-held GST/VAT and target margin (default 30%), then rounded to valid Apple/Google price points per country band.
   - **Store fees:** Apple Small Business Program (15% under $1M/year) and Google Play subscriptions (15%), with the higher rates noted.
   - **Annual price:** shown with its discount versus 12 monthly payments.
5. **Countries:**
   - **Data for each candidate market:** Muslim population, smartphone reach, purchasing-power band, typical cost per install, store price tier, and main languages (English, Bengali and Arabic are supported today).
   - **Output:** a scored ranking that drives the launch waves.
6. **P&L, 12 months, monthly:**
   - **Growth:** installs (paid and organic), conversion from free to paid, the Plus/Premium mix and the monthly/annual mix, with churn and refunds.
   - **Revenue:** gross, then the store fee, then store-collected taxes, giving net proceeds.
   - **Costs:** AI for all users including free ones, voice, attachments, hosting, database and tools, plus fixed costs (store accounts, scholar review, accounting and company secretary, legal), marketing, and payout and FX costs.
   - **Bottom line:** profit before tax, Singapore corporate tax, and profit after tax.
7. **Money flow and tax:**
   - **Payout path:** the Apple/Google payout schedule and currency, bank charges and FX spread into the Singapore account, and costs of onward transfers to other banks (e.g. Bangladesh), including any withholding or inbound rules.
   - **Singapore tax:** corporate income tax at 17%, with the start-up or partial exemption Vantward qualifies for; GST registration threshold and treatment.
   - **Taxes collected by the stores:** where Apple and Google collect GST/VAT abroad, it is deducted before payout.
8. **API:**
   - **Packages:** price per 1,000 answers, with volume tiers, rate limits and SLAs.
   - **Fees and tax:** Stripe fees and GST treatment for business customers in Singapore and overseas.
   - **P&L:** a target-customer list by segment and the API's own P&L, kept separate from consumer apps.
9. **Scenarios:** side by side: (a) Replit + Sonnet 5.5; (b) own Anthropic key + Haiku 5.5; (c) mixed routing; (d) AWS Bedrock + AWS hosting with Activate credits. Each shows monthly cost, price impact and break-even impact, including migration effort and the month the credits run out.
10. **Marketing plan:** waves by country, channels (Meta/Instagram, TikTok, YouTube, Google App Campaigns, Apple Search Ads, mosque/scholar partnerships, influencers, ASO), monthly budget per wave, the Ramadan campaign, and KPIs (cost per install, conversion to paid, payback period).
11. **Sources and checks:** every source with URL and date, plus a check log: formula audit, recalculation result, and the independent recomputation of headline outputs.

### Word book: structure

Twelve sections, each opening with a three-line "at a glance" summary:
1. Executive summary.
2. The product and its tiers.
3. Unit costs.
4. Pricing.
5. Money flow, tax and VAT.
6. The 12-month P&L and break-even.
7. Cost-down scenarios.
8. The API business.
9. Launch countries.
10. GTM and campaigns.
11. Risks and mitigations.
12. Sources.

Tables and charts are generated from the Excel values.

### HTML one-pager

One screen on a laptop, scrolling on a phone:
- headline numbers;
- a price card per tier;
- a revenue-to-profit waterfall for one subscriber, showing the store cut, tax, costs and margin;
- the break-even curve;
- a map or ranked list of launch waves;
- the scenario savings bars;
- the campaign timeline.

It works in light and dark themes and is readable at phone width. Values come from the Excel.

### Research (parallel subagents, primary sources only)

1. **Apple and Google:** subscription fees, Small Business Program rules, price-point tiers, tax collection by country, payout timing and currency.
2. **Singapore:** corporate tax rate and exemptions, GST registration and the overseas vendor rules, and the tax treatment of payouts from the stores (IRAS).
3. **Banking:** SG bank charges for receiving international payouts, FX spreads, onward transfers (e.g. to Bangladesh), and recipient-side rules.
4. **AI and voice:** Anthropic API prices (Sonnet 5.5, Haiku 5.5, caching), AWS Bedrock prices for the same models, and speech-to-text / text-to-speech vendor prices.
5. **Hosting:** Replit plan and usage prices, including AI integration billing; AWS equivalents (App Runner/ECS, RDS/Aurora, S3) and AWS Activate credit tiers and eligibility.
6. **Markets and marketing:** Muslim population and smartphone data, cost per install by country and channel, benchmark conversion rates for subscription apps (e.g. RevenueCat's yearly report), and the Ramadan 2027 dates.

Each research result records value, unit, source URL, date checked and confidence. Anything that can't be confirmed from a primary source is marked as an assumption in the Inputs sheet.

### Verification (before anything is handed over)

- **Recalculation:** recalculate the workbook (LibreOffice headless) with zero formula errors.
- **Independent check:** a reviewer subagent that didn't build the model recomputes the headline outputs in plain Python from the Inputs, and they must match.
- **Cross-format check:** a script compares every number in the Word and HTML versions against the Excel values.
- **Source audit:** a reviewer opens each cited source and confirms the figure.
- **Final read-through:** I read all three as the founder would.

## Founder's answers after the builder check (3 Dec 2026)

- **People costs:**
  - **Unpaid:** the founder, CTO, other partners, scholars and educators. Each gets a free Premium account, and the model costs those accounts as a team line.
  - **Paid:** salaries go to staff in Bangladesh. See the calls below.
- **The website:**
  - **iqra.live stays** as IQRA's main site and backend, on Replit for now and possibly on AWS later.
  - **chat.iqra.live** becomes the desktop web chat.
- **Launch readiness:** everything else is ready, and the apps launch as soon as the Android and iOS versions are finished.
  - **Store accounts:** already approved under Vantward.
  - **Ramadan 2027:** the plan treats it as the target launch window.
- **Vantward:**
  - **Incorporated:** February 2026, so its first Year of Assessment is 2027. The start-up tax exemption is modelled, flagged "confirm eligibility with the accountant".
  - **GST:** not registered.
  - **AWS credits:** EraseAI, another Vantward product, already received AWS startup credits. AWS Activate is usually granted once per company, so IQRA may not get new credits.
    - **Scenario (d)** is shown both with and without credits.
    - **The book explains how to ask AWS** whether IQRA qualifies.
- **Transfers abroad:** these are salaries to Bangladesh. Costs include Singapore-side transfer fees and the FX spread. Bangladesh tax on employees is the recipient's matter and is noted, not costed. Whether Vantward has to register as an employer abroad is a flagged risk.
- **Real usage from Replit (Sep 5 – Dec 3 2026, iqra project, $100.46 total):**

  | Item | Cost |
  |---|---|
  | AI | $11.82 |
  | Hosting | $3.92 |
  | Traffic and data | $0.62 |
  | **Storage** | **$84.11** |

  - **Admin dashboard (3 Dec):** 58 users, 496 questions answered, 100,747 of ~106,490 knowledge files indexed, and $10 in donations.
  - **Measured AI cost:** $11.82 ÷ 496 ≈ $0.024 per answer, which matches the $0.0245 from the logs.
  - **Storage, not AI, is today's biggest cost, and it is growing.** The knowledge base is now about 106k files, far more than the 6 GiB in the earlier budget. The model must project storage from the real figure. The book must also show storage-reduction options, such as dropping unused columns or indexes and moving cold data to cheap storage, and AWS storage prices.
  - **The model must check what "Storage" covers on Replit:** database storage, object storage, or both.
- **Current traffic is tiny,** with 58 users. Month 1 of the P&L starts essentially from zero, and the 58 existing users and the scholars' networks are an early seeding channel, not a revenue base.

## Calls made after the builder check (the founder can change these)

- **Web subscriptions:** chat.iqra.live has the same free limit (5 messages, then 1 a day). It sells Plus and Premium through Stripe, which avoids the 15% store cut.
  - **One account, every device:** a subscription bought on any platform works everywhere.
  - **Revenue mix:** the model assumes a share of subscribers buy on the web.
  - **Store rules:** the apps can't link to the web price, except where the store rules allow it, such as the US. The book states this.
- **Salaries:** there are no salaried staff at launch. The model adds a Bangladesh support/marketing hire once paying subscribers pass a set level. The level and the salary are inputs, so the founder can set or remove them.

- **The marketing budget is set by payback, not by a cash limit.** The model shows three spend levels: Lean, Base and Push. Base spends on ads only while the cost of winning a paying subscriber is paid back within 6 months.
  - **For each level, the model shows:** peak cash needed, break-even month, and profit after 12 months.
  - **Headline "number to spend":** Base's peak cash.
- **The API is a small revenue line in year 1,** starting in month 6, with conservative volumes.
  - **Risk to check:** whether the knowledge-base sources and the scholars' answers can be licensed for commercial resale. Until it's confirmed, the API is shown as upside, not something the plan relies on.
- **Replit costs:** if the founder supplies recent Replit invoices, they replace the researched estimates; otherwise the estimates stay, marked as such.

## Left to the builder

- Exact sheet layout, styling and chart types, within the structure above.
- Choice of named voice vendors and AWS services, as long as each is sourced and justified.
- Base-case usage assumptions (questions/day per tier, voice minutes, attachments), stated in Inputs with reasoning, and with sensitivity ranges shown.
- The country scoring weights, stated in the Countries sheet.
