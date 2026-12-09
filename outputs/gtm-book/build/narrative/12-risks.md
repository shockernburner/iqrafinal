# Risks and mitigations

> The biggest risk is too few installs, not too much cost.
> The most urgent one is quality: today's users may already be getting Haiku answers that no scholar has checked.
> Three checks decide the launch: the scholars' verdict on Haiku, whether Haiku is really answering, and store approval.

## Check now

### Haiku's answers may not be good enough

The live app was published with Haiku as its first choice on {{code_checked|date}}. Scholars have only reviewed Sonnet's answers. In a religious app, one wrong answer can cost the trust of a whole community.

**What to do now:** have scholars check Haiku's answers this week. Until they have, the answers can be switched back to Sonnet: a developer takes Haiku off the app's list of models and publishes again.

**How to check:** run a blind test. Put the same real questions to both models, mix the answers without labels, and ask the scholars to mark each one. Include Bengali, Arabic and Urdu. Stay on Haiku only if they accept its answers. If it fails on hard questions, send those to Sonnet.

### Replit may not offer Haiku 5.5

The app would quietly fall back to Sonnet, which costs {{sonnet_times_haiku|int}} times as much.

**What to do:** look in the logs for "Answered with claude-haiku-5-5". If it is missing, use IQRA's own Anthropic key.

## Check before launch

### Apple or Google may reject the app

Digital subscriptions sold in the apps must use the stores' own payment systems, and Apple does not allow a company to take donations in the app. Apple may also find that the iOS version is too much like a website.

**What to do:** remove the donation pages, test a real purchase on both phones, and submit in January to leave time for a second try.

### The free limit may hurt store ratings

People who meet a paywall after {{in_free_lifetime_msgs|int}} messages may leave one-star reviews.

**What to do:** keep the free daily question, and say clearly on the first screen what is free. Ask for a review after a helpful answer, never at the paywall.

## Watch after launch

### Fewer people install or subscribe than planned

This is the risk that decides the profit. Both figures are estimates until real users arrive.

**What to do:** read the numbers in section 1 each month, and change one thing at a time.

### The database keeps growing

It would end the forecast at {{db_size_end|num}} GiB, and Replit's limit is {{in_replit_db_limit_gib|int}}. At the limit, IQRA could not add knowledge.

**What to do:** find out why it is so large before adding more files (section 4).

### Exchange rates move

Customers pay in their own currency, and Vantward receives Singapore dollars. If a currency falls, IQRA earns less there, because the stores do not adjust subscription prices for exchange rates. The bank's currency margin, about {{in_sg_bank_fx_spread_pct|pct}}, is an estimate.

**What to do:** check the prices in each country every three months.

## Settle before you need it

### Amazon may refuse credits

EraseAI has already had start-up credits, so IQRA may not qualify.

**What to do:** ask AWS Activate openly (section 8). The plan does not depend on the answer.

### The knowledge base may not be licensed for resale

Using a source inside IQRA is not the same as selling its content to other companies.

**What to do:** check the rights before the first API contract (section 9).

### Hiring in Bangladesh may need a registration

Employing someone there directly could mean registering as an employer, or having to pay tax there.

**What to do:** take local legal advice before the first hire. A local employer service is the simple alternative, but it costs about {{in_eor_bd_monthly_fee_usd|usd0}} a month, roughly as much as the salary.
