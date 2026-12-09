# The worst case

> With one price in every country and Haiku answering, {{wc_haiku_mix_subs|int}} paying subscribers make a month positive, in the planned mix of plans.
> With Sonnet, no number is enough: each subscriber costs more than they bring in, mostly through the free users they carry.
> At {{in_wc_example_subs|int}} subscribers on Haiku, about {{wc_haiku_ex_bd|usd0}} a month reaches Bangladesh after every fee and tax.

## What it assumes

One price everywhere, so nobody buys cheaply in one country to resell in another. Everyone pays through Apple or Google, which take {{in_wc_store_fee|pct}}. VAT is {{in_wc_vat|pct}}, the highest launch-country rate. Only {{wc_conv|pct}} of installs subscribe, so each subscriber carries many free users. Company tax is the full {{in_wc_cit_rate|pct}}. Only the AI model changes.

@table wc_needed | Paid subscribers needed for a positive month

Never means each subscriber loses money. The price in brackets only covers that subscriber's own costs.

@table wc_example | One month with {{in_wc_example_subs|int}} paying subscribers, in the planned mix of plans

Profit after Singapore tax goes to the shareholders in Bangladesh as a dividend, which Bangladesh may tax at {{in_wc_bd_dividend_tax_pct|pct}}. Paying the Bangladesh team fees instead may cost less: fees cut the Singapore profit, and IT-services income is tax-free in Bangladesh until {{in_bd_ites_exemption_end_date|date}}. For both routes, confirm with your Singapore accountant and a Bangladeshi one.

**Check before launch:** nobody has confirmed that Apple and Google pay into an Airwallex account. The account name must match exactly.

## The working

@table wc_haiku | One subscriber, one month, with Haiku (yearly plans spread over their months)

@table wc_sonnet | One subscriber, one month, with Sonnet (yearly plans spread over their months)

@table wc_fixed | Fixed costs a month

@table wc_api | The API, per 1,000 answers
