# The worst case

> With one price in every country and Haiku answering, at least {{wc_haiku_mix_subs|int}} paying subscribers make a month positive, in the planned mix of plans.
> With Sonnet, no number is enough: each subscriber costs more than they bring in, mostly through the free users they carry.
> At {{in_wc_example_subs|int}} subscribers on Haiku, about {{wc_haiku_ex_bd|usd0}} a month reaches Bangladesh after every fee and tax.

## What it assumes

One price everywhere, so nobody can resell cheap accounts abroad. Apple and Google take {{in_wc_store_fee|pct}}, VAT is {{in_wc_vat|pct}} and company tax the full {{in_wc_cit_rate|pct}}. Only {{wc_conv|pct2}} of installs subscribe, {{in_conv_mult_low|pct0}} of the planned rate. Only the AI model changes.

This is the worst case for fees, taxes and AI cost, not for demand. One price lifts the average payment to {{wc_mix_price|usd}} a month, but in poorer countries fewer people will pay {{in_wc_price_plus_m|usd}} than {{price_plus_m_low|usd}}. So {{wc_haiku_mix_subs|int}} is a minimum, not a forecast. Nobody is hired, unlike the hardest planned case.

@table wc_needed | Paid subscribers needed for a positive month. Never: each subscriber loses money, and the price in brackets only covers their own costs

@table wc_example | One month with {{in_wc_example_subs|int}} paying subscribers, in the planned mix of plans

Profit after Singapore tax goes to the Bangladesh shareholders as a dividend, taxed at up to {{in_wc_bd_dividend_tax_pct|pct}}. Paying the team fees may cost less: IT-services income is tax-free in Bangladesh until {{in_bd_ites_exemption_end_date|date}}. For both routes, confirm with your Singapore accountant and a Bangladeshi one.

**Check before launch:** that Apple and Google pay into Airwallex, under the exact account name.

## The working

@table wc_haiku | One subscriber, one month, with Haiku (yearly plans spread over their months; uploads read at each model's own price)

@table wc_sonnet | One subscriber, one month, with Sonnet (yearly plans spread over their months; uploads read at each model's own price)

@table wc_fixed | Fixed costs a month

@table wc_api | The API, per 1,000 answers
