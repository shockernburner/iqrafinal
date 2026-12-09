# Pricing

> Plus costs {{price_plus_m_hi|usd}} a month in higher-income countries, {{price_plus_m_mid|usd}} in middle-income and {{price_plus_m_low|usd}} in lower-income ones.
> In higher-income countries, Plus costs about what similar apps charge. Elsewhere, prices are our estimates of what people would pay.
> Haiku makes this possible. On Sonnet, IQRA cannot be sold anywhere at market prices.

## The price list

@table prices | Prices in US dollars, including VAT (sales tax)

The yearly plan costs about the same as {{in_annual_months_charged|int}} monthly payments. Offer it to people who already use IQRA every week. The stores convert these prices into local currency.

**In Singapore,** Plus comes to about {{price_plus_m_hi|sgd}} a month and Premium to {{price_premium_m_hi|sgd}}.

## How the prices were set

Each monthly price had to pass two tests.

1. **Does it cover its costs?** The lowest workable price covers the subscriber, the free users who come along with each subscriber, refunds, store commission, VAT and a {{in_target_margin|pct}} margin.
2. **Would people pay it?** The highest price is our estimate of what people would pay, based on similar apps in the United States and scaled down for other countries.

IQRA sells in a group of countries only when the lowest price is no higher than the highest. The list price is then the highest one, because a subscription also has to help pay the fixed costs.

**Yearly prices are lower per month, and every one still covers its costs.** The thinnest is yearly Premium in lower-income countries, at {{price_premium_y_low|usd}}. It keeps about {{margin_premium_y_low|pct0}}, less than the {{in_target_margin|pct}} target.

@table floors | Why the AI model decides where IQRA can sell

With Haiku, every monthly price works. With a mix of Haiku and Sonnet, IQRA could not be sold in lower-income countries. With Sonnet, Plus could not be sold anywhere. Sonnet's one near miss is Premium in higher-income countries, where the lowest price is exactly at the limit. IQRA would have to sell Premium with no Plus beside it, so the plan counts Sonnet as not sold.

## What similar apps charge

@table competitors | Prices of similar apps, from their store pages and websites

At {{price_plus_m_hi|usd}} a month and {{price_plus_y_hi|usd}} a year, Plus is inside the range these apps charge.

**Test the yearly price after launch.** Show some new users a lower one and others a higher one, and keep the price that brings in more money in total.

## Where one payment goes

@chart waterfall | One month of Plus in a higher-income country: {{wf_gross|usd}} paid, {{wf_profit|usd}} left | Waterfall chart. Of {{wf_gross|usd}} paid, {{wf_vat|usd}} is VAT, {{wf_store_fee|usd}} goes to Apple or Google, {{wf_cost|usd}} is running cost and fees, {{wf_tax|usd}} is company tax at the full rate, and {{wf_profit|usd}} is left.

**Why is so much left?** The deductions do not all come off the full price. The store takes {{fee_store|pct}} of {{wf_net_price|usd}}, the price before sales tax. Company tax is {{in_cit_rate|pct}} of the {{wf_before_tax|usd}} profit on the payment, not of the price. Apple's {{in_apple_fee_small_business|pct}} needs its Small Business Program, because its standard rate is {{in_apple_fee_standard|pct}}. That rate also applies once all your apps together earn more than {{in_apple_small_business_limit_usd|usd0}} a year (section 5). For the tax, confirm with your Singapore accountant.

Each subscriber is profitable. What IQRA lacks is enough of them to pay the fixed costs, about {{be_fixed_normal|usd0}} a month. The average subscriber leaves far less than the {{wf_before_tax|usd}} this payment leaves before tax, because many pay lower prices; section 6 shows how many are needed.
