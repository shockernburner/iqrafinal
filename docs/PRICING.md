# IQRA pricing — start here

Ball-park prices for question packs, Plus, the iOS and Android apps, and the partner API.
Recompute after changing any input: `python3 docs/pricing_calc.py`.
Last worked out: 15 December 2026.

## The founder's rules

- Paid answers come from **Claude Sonnet**.
- **No price may lose money**, counting the highest fees and costs.
- **One price in every country**, so nobody can resell cheap accounts abroad.
- Fees and tax:
  - **30%** store fee on every sale, Apple or Google;
  - **20% VAT**, included in the price the customer pays;
  - **17%** Singapore company tax.
- Only **5% of users buy**. Their purchases also pay for every free user.
- Free use:
  - **5 Sonnet questions within the first 3 months**, as a trial;
  - after that, **1 free Haiku question a day**.
- Profit and discounts:
  - about **40% profit** at full price;
  - a **20% Ramadan discount** must still leave **20% profit**, after all costs and free users.
- Admins and past donors have no limits.

## Assumptions added to work out the prices (check these)

- **Cost per answer**, the worst case:
  - Sonnet: **$0.07**;
  - Haiku: **$0.004**;
  - hosting: $0.0003.

  These are estimates for today's longer answers. Measure the real cost from the server's `Answered with` log lines, or the Anthropic bill. The GTM book still uses older, lower figures: $0.0276 for Sonnet and $0.0015 for Haiku.
- **One free user costs at most $0.129 a month.** That is the larger of:
  - the trial: 5 Sonnet answers over 3 months, $0.117 a month;
  - every daily Haiku question used: 30 a month, $0.129.
- **Each buyer carries $2.58 a month of free use.** That is 19 free users plus their own free use (1 ÷ 5% = 20 users).
- **Each buyer makes one purchase a month**, and that purchase carries the whole $2.58. This is why small packs cost so much more per question.
- **How the cuts apply:** VAT comes out first, then the store takes 30% of the rest. So **58.3% of the price** reaches IQRA.
- **What profit means:** profit after Singapore tax, as a share of all costs.
- **The API carries no free users.** The rules' 30% store fee and 20% VAT are applied to it too, although partners would pay by invoice, not through a store.

## The formula

1. Costs = questions × $0.0703, plus $2.58 for free users (not for the API).
2. Ramadan revenue must leave 20% after tax: revenue reaching IQRA ≥ costs × (1 + 0.20 ÷ 0.83) ÷ 0.8 = costs × 1.551.
3. Price = that revenue ÷ 0.583 = **costs × 2.66**, rounded up to .99.

**A 40% profit is not enough.** After 17% tax, a 20% discount on a 40% price leaves only about 15%. To keep 20% at Ramadan, the full price has to leave **46–50%**.

## Ball-park prices

| Product | All costs | Price | Ramadan (−20%) | Profit: full / Ramadan |
|---|---|---|---|---|
| 20 questions | $3.99 | **$10.99** | $8.79 | 50% / 24% |
| 100 questions | $9.61 | **$25.99** | $20.79 | 48% / 22% |
| 200 questions (= Plus, one month) | $16.64 | **$44.99** | $35.99 | 48% / 22% |
| 1,000 questions | $72.88 | **$193.99** | $155.19 | 46% / 20% |
| API, 1,000 answers | $70.30 | **$186.99** | $149.59 | 46% / 20% |

A yearly Plus plan at 200 questions a month would cost 12 times the 200 row: about **$531**.

## Today's prices, under these rules

| Live now | Price | Reaches IQRA (58.3%) | Costs | Result |
|---|---|---|---|---|
| 20 questions | $2.99 | $1.74 | $3.99 | loss |
| 100 questions | $9.99 | $5.83 | $9.61 | loss |
| Plus monthly (200) | $17.99 | $10.49 | $16.64 | loss |
| Plus yearly (200 a month) | $179.99 | $105.00 | $199.68 | loss |
| API, 1,000 (GTM book) | $99 | $57.75 | $70.30 | loss |

Today's web prices were set against Stripe's fee only (2.9% + $0.30), with no VAT, tax or free users. That was a mistake. They are **not changed yet**, and need the founder's approval of the new prices first. The code:
- `artifacts/api-server/src/lib/billing.ts`: `PRODUCTS`;
- `PLUS_QUESTIONS_PER_MONTH` in `lib/entitlements.ts`;
- the price guard test: `lib/__tests__/billing-prices.test.ts`. It checks Stripe fees only, so update it to these rules.

The free trial in the code also differs from the rules. Today a user gets 5 free Sonnet questions with no time limit, then 1 free question a month, not a day (`FREE_SONNET_QUESTIONS`, `FREE_MONTHLY_QUESTIONS`).

## What lowers the prices

Change the inputs in `pricing_calc.py` to see the effect of each:
- **More buyers than 5%.** At 10%, each buyer carries $1.29 instead of $2.58.
- **Fewer free questions**, for example 1 Haiku question a week instead of a day.
- **A lower measured cost per answer**, once real logs replace the $0.07 estimate.
- **Selling on the web through Stripe** instead of the stores: about 81% of the price reaches IQRA, instead of 58%. Store rules on pointing users to the web vary by country and change often.
- **The API by invoice:** no store fee, and often no VAT between businesses.

## iOS and Android: still to build

IQRA is an installable web app today. Selling in the stores needs:
- native builds;
- in-app purchases, through StoreKit and Google Play Billing, or a service such as RevenueCat;
- server-side receipt checks that grant the same entitlements as Stripe;
- refunds.

Stores set prices from fixed price points in each country. Choose one US-dollar point, and turn off automatic local price changes where possible, to keep one price everywhere. Store fees and rates are in `outputs/gtm-book/research/stores.json`. The Apple Small Business Program and Google's subscription rate (15%) would beat the 30% assumed here.

## Partner API

The GTM book (`outputs/gtm-book`, Ruling 52) prices the API at $99 per 1,000 Sonnet answers, with these packages:

| Package | Answers a month | Price multiplier | Rate limit (requests a minute) |
|---|---|---|---|
| Starter | 5,000 | ×1.3 | 30 |
| Growth | 20,000 | ×1.15 | 60 |
| Scale | 100,000 | ×1.0 | 300 |

Overage is charged at ×1.2. Under the rules above, the API needs about **$187 per 1,000**. Update the book's `api_list_price_per_1k` once the price is agreed. The API itself is not built.

## The GTM book

`outputs/gtm-book` (workbook, Word book and one-page HTML) still prices Plus and Premium country by country, from when answers came from Haiku. The founder has since moved to flat prices, Sonnet, question packs and the rules above. Bring the book in line once these prices are approved.
