# IQRA pricing — start here

These are the **agreed prices**, live in the app. They are flat US-dollar prices for every country, for the web, iOS and Android apps, and the partner API.

- Agreed by the founder on 15 December 2026.
- Check them after changing any rule or cost: `python3 docs/pricing_calc.py`.
- Change this document, the calculator, `artifacts/api-server/src/lib/billing.ts` and its price test together.

## What IQRA sells

| Product | Full price | Ramadan price (−40%) | Profit after tax: full / Ramadan |
|---|---|---|---|
| 20 questions | **$14.99** | $8.99 | 99% / 26% |
| 100 questions | **$34.99** | $20.99 | 93% / 23% |
| 200 questions | **$59.99** | $35.99 | 92% / 22% |
| 1,000 questions | **$259.99** | $155.99 | 90% / 21% |
| Partner API, 1,000 answers | **$249.99** | $149.99 | 89% / 20% |
| 20 attachment credits | **$9.99** | $5.99 | 219% / 98% |
| 100 attachment credits | **$29.99** | $17.99 | 99% / 26% |
| 30 voice call minutes | **$9.99** | $5.99 | 186% / 78% |
| 120 voice call minutes | **$29.99** | $17.99 | 119% / 38% |
| 300 voice call minutes | **$69.99** | $41.99 | 105% / 30% |

- **Packs only.** There is no Plus, Premium or any other plan or subscription. Packs are one-time purchases that never expire.
- **Add-on packs are paid only**, never part of free use, so they carry no free users:
  - **attachment credits** (built): a file uses 1 credit up to 2 MB and 10 pages, 3 up to 10 MB and 30 pages, 5 up to 20 MB and 50 pages. Each credit is costed at $0.08 (10 pages at $0.007, plus one re-read). A follow-up about the same file within 5 minutes uses no more credits. The question itself uses a bought question from a question pack (voice minutes too, once voice calls are built), never a free trial or daily question. Files are never stored;
  - **voice call minutes** (built, with Google Cloud Speech-to-Text and Text-to-Speech): 30 minutes for $9.99, 120 for $29.99, 300 for $69.99, costed at $0.06 a minute (speech-to-text, two short Sonnet replies, about 800 spoken characters). A call is billed in whole minutes, rounded up, for the time the user speaks plus the time the reply plays, **at least 30 seconds a question**, so a minute never pays for more than two answers. A question in a call uses minutes, not a question credit. Voice packs are sold only while `GOOGLE_CLOUD_API_KEY` is set. Audio is never stored.
- **Future paid features are priced on top of this table**, for example scanning.
- **The Ramadan discount is a planned promotion.** It is 40% off the full price. It is not built, and no date is set.
- **Admins and past donors ask without limit.**

## Free use

- Every account gets **5 free Sonnet questions, to use within 3 months (90 days) of its first question**. This trial lets people judge whether they will use IQRA.
- After the trial, every account gets **1 free question a day, answered by Haiku**.
- When there's a choice, questions come from:
  1. the trial;
  2. then bought questions;
  3. then the daily free question.

## The founder's rules behind the prices

- Paid answers come from **Claude Sonnet**.
- **No price may lose money**, counting the highest fees and costs.
- **One price in every country**, so nobody can resell cheap accounts abroad.
- **Fees and tax:**
  - 30% store fee on every sale, Apple or Google;
  - 20% VAT, included in the price;
  - 17% Singapore company tax.
- **Only 5% of users buy.** Their purchases pay for every free user too.
- **The Ramadan price (40% off) must still leave at least 20% profit**, after all costs and free users.

## Assumptions added to the rules (check these)

- **Cost per answer, the worst case:**
  - Sonnet: **$0.07**;
  - Haiku: **$0.004**;
  - hosting: $0.0003.

  These are estimates for today's longer answers. Measure the real cost from the server's `Answered with` log lines, or the Anthropic bill. The GTM book still uses older, lower figures: $0.0276 for Sonnet and $0.0015 for Haiku.
- **One free user costs at most $0.129 a month.** That is the larger of two figures:
  - the trial: $0.117 a month (5 Sonnet answers over 3 months);
  - a free user who asks every daily Haiku question: $0.129 a month.
- **Each buyer carries $2.58 a month of free use.** That is 19 free users plus their own free use: 1 ÷ 5% = 20 users.
- **Each buyer makes one purchase a month**, and that purchase carries the whole $2.58. This is why small packs cost more per question.
- **How the cuts apply:** VAT comes out first, then the store takes 30% of the rest. So **58.3% of the price** reaches IQRA.
- **What profit means:** profit after Singapore tax, as a share of all costs.
- **The API carries no free users.** The rules' 30% fee and 20% VAT are applied to it too, although partners would pay by invoice, not through a store.

## How the prices were set

1. **Costs:**
   - a pack: questions × $0.0703, plus $2.58 of free use;
   - the API: answers × $0.0703.
2. **Ramadan price:** the founder chose round figures for each product. Each must leave at least 20% after tax:

   costs × 1.551 ≤ Ramadan price × 0.583

3. **Full price:** Ramadan price ÷ 0.6, rounded to .99. That leaves 89–99% profit at full price.

## Where it lives in the code

- **Prices:** `artifacts/api-server/src/lib/billing.ts`, in `PRODUCTS`. Stripe Checkout in payment mode, with Checkout metadata `kind: "pack"`.
- **Free use:** `artifacts/api-server/src/lib/entitlements.ts`. These settings can be changed without a code change:
  - `FREE_TRIAL_QUESTIONS`;
  - `FREE_TRIAL_DAYS`;
  - `FREE_DAILY_QUESTIONS`;
  - `FREE_DAILY_MODEL`.
- **Attachments:** `artifacts/api-server/src/lib/attachments.ts` (size and page bands).
- **Voice calls:** `artifacts/api-server/src/lib/voice-billing.ts` (minutes) and `google-speech.ts`.
- **Price guard test:** `artifacts/api-server/src/lib/__tests__/billing-prices.test.ts`. It fails if any pack leaves less than 20% at the Ramadan price.
- **Prices shown to users:** `artifacts/iqra-assistant/src/components/plan-options.tsx`.

## What would lower prices later

Change the inputs in `pricing_calc.py` to see the effect of each:
- **More buyers than 5%.** At 10%, each buyer carries $1.29 instead of $2.58.
- **Fewer free questions.**
- **A lower measured cost per answer.**
- **Selling on the web through Stripe instead of a store:** about 81% of the price reaches IQRA, instead of 58%.
- **The API by invoice:** no store fee, and often no VAT between businesses.

## Android: Google Play Billing

The Android app (`android/README.md`) sells the same packs through Google Play, as Google Play requires for digital goods. In the app, Stripe, gifts and donations are hidden. Each Play product ID is the same as the server's (`pack20`, `attach20`, `voice30`, ...), and the server checks every purchase with Google before adding credits, and takes the credits back when Google refunds one. Google's fee on the first US$1 million of earnings a year is about 15% either way: for users in the US, UK and EEA (from 30 June 2026) it is a 10% service fee plus a 5% billing fee for using Play Billing, and elsewhere it stays 15% until Google's new fees reach those countries ([Expanded billing choice and lower fees on Google Play](https://android-developers.googleblog.com/2026/06/play-expanded-billing.html), [Google Play service fees](https://support.google.com/googleplay/android-developer/answer/112622)). Outside the US, UK and EEA the 15% needs enrolment in Google's 15% service fee tier in Play Console. Both are well under the 30% these prices allow for.

## iOS: still to build

Selling on iOS needs:
- a native build;
- in-app purchases through StoreKit;
- server-side receipt checks that add the same pack credits as Stripe;
- refunds.

Choose the store price point nearest each US-dollar price above. Turn off automatic local price changes where possible, to keep one price everywhere. Store fee details are in `outputs/gtm-book/research/stores.json`.

## Partner API

- **Price:** $249.99 per 1,000 Sonnet answers. The GTM book (`outputs/gtm-book`, Ruling 53) has been updated to match.
- **Packages:** the book multiplies the price by:
  - ×1.3 for Starter, 5,000 answers a month, 30 requests a minute;
  - ×1.15 for Growth, 20,000 answers a month, 60 requests a minute;
  - ×1.0 for Scale, 100,000 answers a month, 300 requests a minute.
- **Overage:** ×1.2.
- **Not built yet.**

## Out of date elsewhere

The GTM book's subscription model (`outputs/gtm-book`) still has Plus and Premium, priced country by country, from when answers came from Haiku. IQRA now sells packs only, at one price. That model still needs rewriting to the rules above. Only its API price has been updated.
