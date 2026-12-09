# Money flow, tax and VAT

> Apple and Google collect the money, keep {{fee_store|pct}} and, in most countries, pay the VAT. About {{payout_share|pct0}} of what customers pay reaches the bank.
> The forecast shows no Singapore company tax, because IQRA makes a loss.
> This section is a planning estimate, not tax advice. Please confirm with your Singapore accountant.

## From the customer to the bank

Customers pay Apple or Google, which take off VAT, commission and refunds. The rest goes to Vantward Solutions Pte Ltd in Singapore.

@table payout | Where the money goes in {{payout_month|text}}

**The money arrives late.** Google pays about {{in_google_payout_lag_days|int}} days after the month of the sale, and Apple within {{in_apple_payout_lag_days|int}}. The cash forecast allows for this.

**Two things to set up now:**

- Ask Apple to add Vantward to its Small Business Program. The {{in_apple_fee_small_business|pct}} commission depends on it. The standard rate is {{in_apple_fee_standard|pct}}.
- Have the stores pay into a Singapore dollar account. Both stores hold back small payments to US dollar accounts until they reach a minimum. The table still takes off {{in_sg_bank_fx_spread_pct|pct}} for changing currency, to be cautious.

**Apple's share can rise to {{in_apple_fee_standard|pct}}.** This happens when all your apps together, not only IQRA, earn more than {{in_apple_small_business_limit_usd|usd0}} a year. A subscriber who stays over a year goes back to {{in_apple_fee_subscription_after_year1|pct}}. Google takes {{in_google_fee_subscription|pct}} on subscriptions. In the US, Europe, the UK, Australia and Japan, Google's page states that rate only up to a yearly sales limit, and not what applies above it. Section 7 shows what a higher fee does to IQRA.

**RevenueCat,** the service that keeps track of subscriptions in the apps, is free until sales reach {{in_revenuecat_free_threshold_usd|usd0}} a month. The forecast stays below that.

## When customers pay on the website

Web sales come through Stripe and are not in the table above. Stripe takes {{stripe_pct|pct}} plus {{in_stripe_fee_fixed_usd|usd}} a payment, including its extra charges for foreign cards and for changing currency.

@table web | What the website and the stores take from one Plus payment

Stripe's fee is lower than the stores' commission, except on one month of Plus in lower-income countries. There, Stripe takes {{stripe_low_share|pct0}} of the payment. On the website, offer people there the yearly plan first.

## VAT and sales tax abroad

In most launch countries Apple and Google add the local VAT or sales tax, collect it and pay it to the government. IQRA never handles that money. Three cases need checking:

- **Singapore:** the stores leave GST, Singapore's own sales tax, to local companies such as Vantward. Vantward is not registered for GST, so it charges none today.
- **Pakistan:** we could not confirm that the stores collect the tax there.
- **Web sales:** IQRA may owe VAT in the customer's country. To be careful, the forecast sets aside the same VAT as for store sales.

Please confirm with your Singapore accountant.

## Singapore company tax

Vantward was incorporated in {{in_incorporation|date}}. The tax rate is {{in_cit_rate|pct}} of profit. New companies can leave out {{in_startup_exemption_tier1_pct|pct}} of their first {{in_startup_exemption_tier1_cap_sgd|sgd0}} of taxable profit, and {{in_startup_exemption_tier2_pct|pct}} of the next {{in_startup_exemption_tier2_cap_sgd|sgd0}}, for their first {{in_startup_exemption_years|int}} tax years. This is the start-up exemption (SUTE). Companies that do not get it have a smaller one, the partial exemption (PTE). Either is shared by everything Vantward earns, so your other apps may use it up.

The forecast loses money, so it shows {{tax_total_base|usd0}} of company tax. The loss can normally be set against later profit. Vantward still has to file its returns. The forecast looks at IQRA alone: EraseAI's results are not in it.

## GST in Singapore

A company has to register for GST when its taxable sales pass {{in_gst_registration_threshold_sgd|sgd0}} in a calendar year, or when it expects them to pass that in the next year. Counting every sale worldwide, IQRA's app sales in {{ramadan_year|text}} come to about {{gst_share|pct}} of that. EraseAI and any other Vantward sales count towards the same limit.

## Questions for the accountant

Confirm with your Singapore accountant:

- Does Vantward qualify for the new-company exemption? It depends on who owns the shares.
- Is the financial year end {{fye_name|text}}? The forecast assumes so.
- IQRA and EraseAI are both Vantward products, so IQRA's loss should reduce Vantward's total profit this year, EraseAI's included. Is that right, and how does any loss left over carry forward?
- What tax is due on web sales to customers abroad?

## Paying someone in Bangladesh

The forecast adds a first paid hire in Bangladesh only above {{in_hire_threshold_subs|int}} paying subscribers, which it does not reach. At a salary of {{in_bd_hire_salary_usd_month|usd0}} a month, the total with bank fees would be about {{hire_cost|usd0}}. The bank may also take about {{hire_fx_margin|usd0}} a month when it changes the currency, which is not in the forecast. Pay by bank transfer, because Wise does not let companies send taka. Employing someone there directly may mean registering as an employer, so take local advice first (section 12).

**Tax on the salary.** The employee's own income tax in Bangladesh is theirs to pay. Singapore normally takes no withholding tax (tax held back from a payment abroad) and no CPF (its pension contributions) for work done wholly in Bangladesh. Please confirm with your Singapore accountant.
