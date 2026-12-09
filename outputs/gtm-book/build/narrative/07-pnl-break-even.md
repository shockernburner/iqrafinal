# The 12-month P&L and break-even

> Over {{n_months|int}} months the plan earns {{y1_revenue_base|usd0}} and loses {{loss_base|usd0}}.
> Income does not cover the monthly costs within the forecast. In {{last_month_name|text}} it is {{gap_m12|usd0}} short, with about {{subs_m12|int}} paying subscribers.
> More free installs fix this. Buying installs with ads makes it worse.

## Month by month

A P&L (profit and loss) shows the money coming in, the money going out and what is left. This one runs from {{first_month_name|text}} to {{last_month_name|text}}: {{n_prep|int}} months of preparation and a full year after launch.

@chart breakeven | Income, costs and cash in the plan | Two line charts. Income rises each month after launch and almost reaches costs by {{last_month_name|text}}. The cash position falls to its lowest point, {{peak_cash_base|usd0}} below the start, in {{peak_cash_when|text}}.

The two peaks in costs are the legal and store set-up before launch and the one-off ad test.

@table pnl | The plan in selected months, in US dollars

Installs start below {{in_organic_installs_month|int}} because not every country is open at launch. The yearly plans are counted as income month by month, although the cash comes in at once.

## Where the money goes

@table costs | All costs in the forecast, in US dollars

Most of the cost is the same however many people use IQRA. AI and voice for all users come to only {{users_cost|usd0}}. That is why growth helps so much: each new subscriber adds far more income than cost.

**The database running time is a fixed cost you can cut.** It is about {{db_cost_month|usd0}} a month, or {{db_hours_cost_share|pct0}} of the fixed costs. You can cut it in two ways: a database that sleeps when nobody is using it, or a fixed-price database or server. The Amazon option in section 8 already includes a fixed-price database.

## How many subscribers cover the costs

**About {{be_subs_normal|int}} paying subscribers cover a month's costs. In the hardest planned case it takes {{be_subs_worst|int}}.** The forecast reaches {{subs_m12|int}} in {{last_month_name|text}}, so it ends {{subs_short|int}} short. This looks different from the {{gap_m12|usd0}} gap above, because the two use different measures. The month-by-month P&L counts the actual income and costs of that month, while the count of {{be_subs_normal|int}} uses the average amount a subscriber leaves, {{be_left_normal|usd}}. At that average, {{subs_short|int}} subscribers are worth about {{short_at_average|usd0}}.

@table breakeven | Subscribers needed to cover one month's costs, in US dollars

Fixed costs are the bills that stay the same however many people subscribe. Divide them by what each subscriber leaves to get the subscribers needed. One-off set-up costs and the ad test are left out. Prices stay the same in every case.

- **Why a subscriber leaves so little:** {{subs_low_share|pct0}} of subscribers are in lower-income countries, where prices are lower. {{in_annual_share_of_subs|pct}} of new subscribers choose the yearly plan, which is cheaper per month.
- **The higher store fee is cautious.** Apple's fee goes from {{in_apple_fee_small_business|pct}} to {{in_apple_fee_standard|pct}} once all Vantward's apps together earn more than {{in_apple_small_business_limit_usd|usd0}} a year. Google's page states no higher rate for subscriptions (section 6).
- **Heavy use has a weak spot.** In the last two cases, a yearly Premium subscriber in lower-income countries loses IQRA about {{premium_low_loss|usd}} a month. If you see use like that, raise that price or stop selling that plan.
- **Haiku is essential.** On Sonnet, each subscriber costs more than they bring in at these prices. No number of subscribers would cover the costs.
- **No one is paid yet.** These counts leave out pay for the founder and scholars. Each {{in_pay_step_usd_month|usd0}} a month of pay needs about {{be_pay_step|int}} more subscribers.
- **Free users could be busier too.** If they also use IQRA {{in_worst_usage_multiplier|int}} times as much, the last two cases need about {{be_subs_busy_free|int}} and {{be_subs_worst_free|int}}.
- **The hire is a contractor.** Employing them through an employer-of-record service, at about {{in_eor_bd_monthly_fee_usd|usd0}} a month, raises the hardest planned case to about {{be_subs_worst_eor|int}}.
- **Overseas suppliers may add Singapore GST** that Vantward cannot claim back while it is not GST-registered: about {{be_gst_month|usd0}} a month, which raises the normal case to about {{be_subs_gst|int}}. The forecast leaves it out. Check the actual invoices, and confirm with your Singapore accountant.
- **At today's installs the hardest planned case is never reached.** If installs stay at {{installs_m12|int}} a month, subscribers reach about {{be_subs_m24|int}} by {{after_1y_name|text}} and {{be_subs_m60|int}} by {{after_4y_name|text}}, levelling off near {{be_subs_limit|int}}. The normal case is reached in {{be_reach_normal_name|text}}.
- **There is no company tax at this point,** because the tax is on profit. To make a profit as well, use the yellow cells on the workbook's Break-even sheet. They count the full {{in_cit_rate|pct}} tax. Please confirm with your Singapore accountant.

## How much to spend on ads

@table spend | Three levels of spending over the forecast, in US dollars

**Choose Base.** Today it has no regular ads, only the one-off {{in_ad_test_budget_usd|usd0}} test, because ads pay back in no country yet. Push shows what happens if you buy growth anyway: the loss is {{loss_push|usd0}}, income never catches up with costs within the forecast, and it keeps using cash after the forecast ends.

## What has to be true to make a profit

@table whatif | Profit after tax over the forecast, in US dollars

Each column is the share of installs that subscribe in higher-income countries. The plan is the top left figure. Reading down shows what more installs do, and reading across shows what better conversion does. **Conversion** is the share of people who install the app and then subscribe. This table was worked out on {{what_date|text}}.

The profit and tax figures here are planning estimates, so confirm with your Singapore accountant before you rely on them.
