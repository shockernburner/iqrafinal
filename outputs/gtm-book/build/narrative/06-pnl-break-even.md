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

## How many subscribers cover the costs

**About {{be_subs_normal|int}} paying subscribers cover a month's costs. In the worst case it takes {{be_subs_worst|int}}.** The forecast reaches {{subs_m12|int}} in {{last_month_name|text}}, so it ends {{subs_short|int}} short.

@table breakeven | Subscribers needed to cover one month's costs, in US dollars

Fixed costs are the bills that stay the same however many people subscribe. Divide them by what each subscriber leaves to get the subscribers needed. One-off set-up costs and the ad test are left out. Prices stay the same in every case.

- **Why a subscriber leaves so little:** {{subs_low_share|pct0}} of subscribers are in lower-income countries, where prices are lower. {{in_annual_share_of_subs|pct}} of new subscribers choose the yearly plan, which is cheaper per month.
- **The higher store fee is cautious.** Only Apple's share can rise, not Google's (section 5).
- **Heavy use has a weak spot.** In the last two cases, a yearly Premium subscriber in lower-income countries loses IQRA about {{premium_low_loss|usd}} a month. If you see use like that, raise that price or stop selling that plan.
- **Haiku is essential.** On Sonnet, each subscriber costs more than they bring in at these prices. No number of subscribers would cover the costs.
- **There is no company tax at this point,** because the tax is on profit. To make a profit as well, use the yellow cells on the workbook's Break-even sheet. They count the full {{in_cit_rate|pct}} tax. Please confirm with your Singapore accountant.

## How much to spend on ads

@table spend | Three levels of spending over the forecast, in US dollars

**Choose Base.** It runs ads only where they pay back, which today is nowhere, and adds the one-off test. Push shows what happens if you buy growth anyway: the loss is {{loss_push|usd0}}, and income never catches up with costs within the forecast.

## What has to be true to make a profit

@table whatif | Profit after tax over the forecast, in US dollars

Each column is the share of installs that subscribe in higher-income countries. The plan is the top left figure. Reading down shows what more installs do, and reading across shows what better conversion does. **Conversion** is the share of people who install the app and then subscribe. This table was worked out on {{what_date|text}}.

The profit and tax figures here are planning estimates, so confirm with your Singapore accountant before you rely on them.
