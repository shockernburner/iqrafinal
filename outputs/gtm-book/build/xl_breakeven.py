"""Sheet: Break-even. How many paying subscribers cover a month's costs, in four cases and in the founder's own case."""
from openpyxl.utils import get_column_letter as L
from openpyxl.worksheet.datavalidation import DataValidation

from build.model_ref import BE_CASES, N
from build.xl_kit import CASE, CONFIRM, MUTED, NUM, PCT, USD, USD0, fill, header, note, put, section, title, widths

SHEET = CASE[""][0]
COLS = dict(zip([*BE_CASES, "try"], "BCDEF"))
NEVER = "No number is enough"
TRY = [  # name, label, first value, format, smallest and largest allowed, what it means
    ("try_fee", "Share the stores take", 0.15, PCT, (0, 0.9), "Type 15% or 30%, for example"),
    ("try_use", "How many times the planned use", 1, "General", (0, 100), "1 is the plan. 2 means subscribers and team accounts use IQRA 2 times as much"),
    ("try_hires", "People hired in Bangladesh", 0, "0", (0, 100), "Each one costs the salary on Inputs, plus transfer fees"),
    ("try_profit", "Profit you want each month (USD)", 0, USD0, (0, 10_000_000), "After company tax at the full rate. 0 means just covering the costs"),
]


def breakeven(book):
    ws = book["Break-even"]
    cell = lambda key, c="Q", lvl="base": f"'{SHEET}'!{c}{book.rows[SHEET, lvl, key]}"
    title(ws, "How many subscribers cover the monthly costs?", "Plan with Haiku, in US dollars a month. One-off set-up costs and the ad test are left out. "
          "Prices stay the same in every case.", 7, 18)
    widths(ws, 54, *[20] * 6)
    ws.merge_cells("A3:G3")
    put(ws, "A3", f'=IF(be_subs_normal=0,"{NEVER} to cover the costs.","IQRA needs "&be_subs_normal&" paying subscribers to cover a month\'s costs"&IF(be_subs_worst=0,". In the worst case below, no number is enough.",'
        f'", and "&be_subs_worst&" in the worst case below."))&" The forecast reaches "&ROUND({cell("subs")},0)&" in "&INDEX(month_name,{N})&"."', bold=True, wrap=True, border=False)

    # ---- the answer
    heads = ['="Normal: stores take "&ROUND({fee}*100,1)&"%"', '="Stores take "&ROUND({fee}*100,1)&"%"',
             '="Stores take "&ROUND({fee}*100,1)&"%, and subscribers use IQRA "&{use}&" times as much"', "Worst case: the same, plus one Bangladesh hire"]
    at = {k: i for i, k in enumerate(("subs", "fixed", "income", "variable", "left", "now"), 6)}
    labels = [("subs", "Paying subscribers needed", NUM), ("fixed", "Fixed costs", USD0), ("income", "Income per subscriber, after VAT and store fees", USD),
              ("variable", "Costs that come with each subscriber", USD), ("left", "Left per subscriber", USD)]
    for k, label, fmt in labels:
        put(ws, f"A{at[k]}", label, bold=k == "subs")
        for c in BE_CASES:
            f = f'=IF(be_subs_{c}=0,"{NEVER}",be_subs_{c})' if k == "subs" else f"=be_{k}_{c}"
            put(ws, f"{COLS[c]}{at[k]}", f, fmt, bold=k == "subs", size=16 if k == "subs" else 10, align="center", wrap=k == "subs")
    put(ws, f"A{at['now']}", f'="Subscribers the forecast expects in "&INDEX(month_name,{N})')
    for c in BE_CASES:
        put(ws, f"{COLS[c]}{at['now']}", "=" + cell("subs"), NUM, align="center")
    note(ws, 12, "How to read it: fixed costs, divided by what each subscriber leaves, is the number of subscribers needed (rounded up).", 7)

    # ---- the founder's own case
    r = 14
    section(ws, r, "Try your own case: change the yellow cells", 7)
    for name, label, value, fmt, (lo, hi), hint in TRY:
        r += 1
        put(ws, f"A{r}", label)
        put(ws, f"B{r}", value, fmt, color="FF0000FF", align="center").fill = fill("FFFFFF00")
        ws.merge_cells(f"C{r}:G{r}")
        put(ws, f"C{r}", hint, color=MUTED)
        dv = DataValidation(type="decimal", operator="between", formula1=str(lo), formula2=str(hi), allow_blank=False, showErrorMessage=True,
                            errorTitle="Check this number", error=f"Type a number from {lo:g} to {hi:,g}.")
        dv.add(f"B{r}")
        ws.add_data_validation(dv)
        book.name(name, ws, f"B{r}")
    r += 1
    put(ws, f"A{r}", "Paying subscribers needed", bold=True)
    put(ws, f"B{r}", f'=IF(try_subs=0,"{NEVER}",try_subs)', NUM, bold=True, size=16, align="center", wrap=True)
    ws.merge_cells(f"C{r}:G{r}")
    put(ws, f"C{r}", f"{CONFIRM} before you rely on a profit figure", color=MUTED)

    # ---- the working
    top = r + 2
    rows = {}

    def line(key, label, f, fmt=USD, bold=False, name=False):
        """One working row. In f, [key] is another working row and the rest is the same for every case."""
        nonlocal r
        r += 1
        rows[key] = r
        put(ws, f"A{r}", label, bold=bold)
        for c, col in COLS.items():
            t = f[c] if isinstance(f, dict) else f
            for k, at_row in rows.items():
                t = t.replace(f"[{k}]", f"{col}{at_row}")
            put(ws, f"{col}{r}", "=" + t, fmt, bold=bold, align="right")
            if name:
                book.name(f"be_{key}_{c}" if c != "try" else f"try_{key}", ws, f"{col}{r}")

    per = lambda x: f"IF({cell('subs')}=0,0,({x})/{cell('subs')})"
    case = lambda own, *f: dict(zip(COLS, [*f, own]))
    r = top
    header(ws, r, ["What each case assumes", *[None] * 4, "Your own case"], 46)
    hired = cell("hired")
    line("fee", "Share the stores take", case("try_fee", "fee_store", *["in_apple_fee_standard"] * 3), PCT)
    line("use", "How many times the planned use", case("try_use", "1", "1", *["in_worst_usage_multiplier"] * 2), "General")
    line("hires", "People hired in Bangladesh", case("try_hires", *[hired] * 3, f"{hired}+1"), "0")
    line("premium", "Running cost of one Premium account", "[use]*({p}-{a})+{a}".format(p="cost_premium_sub_m", a="(attach_read+attach_store)"))
    line("need_pre", "Profit wanted, before company tax", case("try_profit/(1-in_cit_rate)", "0", "0", "0", "0"), USD0)
    for c, h in zip(BE_CASES, heads):
        text = h.format(fee=f"{COLS[c]}{rows['fee']}", use=f"{COLS[c]}{rows['use']}")
        ws[f"{COLS[c]}{top}"].value = text
    header(ws, 5, ["US dollars a month", *(f"={COLS[c]}{top}" for c in BE_CASES)], 46)

    def heading(text):
        nonlocal r
        r += 2
        section(ws, r, text, 7)

    heading("Fixed costs: the same however many people subscribe")
    sgd = "/in_usd_sgd"
    web_now = "in_replit_90d_answers/3*(cost_answer_case+hosting_per_answer)"
    hire_one = f"(in_bd_hire_salary_usd_month+in_sg_to_bd_swift_fee_sgd{sgd}+in_sg_to_bd_swift_agent_fee_usd)"
    plain = [("admin", "Company filing, secretary and accounting"), ("db", "Database running time"), ("storage", "Database storage"), ("bank", "Bank account"),
             ("platform", "Replit plan and today's hosting"), ("resend", "Email service"), ("credit", "Replit credits used"), ("people", "Paid scholar review and founder salary")]
    first = r + 1
    for k, label in plain[:5]:
        line(k, label, cell(k))
    line("team", "Free accounts for the team and scholars", f"{cell('team')}*[premium]")
    for k, label in plain[5:]:
        line(k, label, cell(k) + ("+0" if k == "credit" else ""))  # +0 turns -0 into 0
    line("apple", "Apple developer account, one month's share", "in_apple_dev_usd_year/12")
    line("webnow", "Answers for today's web users", web_now)
    line("ads", "Monthly advertising (without the one-off test)", f"{cell('ads')}-{cell('adtest')}")
    line("hire", "Bangladesh hire: salary and transfer fees", f"[hires]*{hire_one}")
    last = r
    line("fixed", "Total fixed costs", {c: f"SUM({x}{first}:{x}{last})" for c, x in COLS.items()}, bold=True, name=True)

    heading("Income from one average subscriber")
    ann = f"SUM({cell('ex_ann', 'F')}:{cell('ex_ann').split('!')[1]})/12"
    web, refund = "in_web_share_of_subs", "in_refund_rate"
    line("ex", "They pay, before VAT (yearly plans spread over 12 months)", per(f"{cell('ex')}-{cell('ex_ann')}+{ann}"))
    line("comm", "less Apple and Google's share", f"[fee]*(1-{web})*[ex]")
    line("card", "less card fees on the website", f"[ex]*(1-fee_store*(1-{web}))*(1-{refund})-{per(cell('revenue'))}")
    line("income", "Income per subscriber", "[ex]-[comm]-[card]", bold=True, name=True)

    heading("Costs that come with each subscriber")
    first = r + 1
    line("users", "AI, voice and servers for the subscriber", per(f"({cell('subs')}-{cell('prem')})*[use]*cost_plus_sub_m+{cell('prem')}*[premium]"))
    line("free", "The free users who come along", per(f"{cell('free')}*cost_free_user_m"))
    line("refund", "Refunds", f"{refund}*([ex]-[comm])")
    line("fx", "Currency fee on store payouts", f"in_sg_bank_fx_spread_pct*{per(cell('apple') + '+' + cell('google'))}*(1-[fee])/(1-fee_store)")
    line("rcat", "RevenueCat (free until sales reach its limit)", "0")  # filled in below, once the rows it needs exist
    line("wires", "Two bank transfer fees a month, shared", "0")
    end = r
    line("variable", "Total costs per subscriber", {c: f"SUM({x}{first}:{x}{end})" for c, x in COLS.items()}, bold=True, name=True)

    heading("How the number is worked out")
    line("wire_all", "Bank fees for the two store transfers a month", f"2*in_sg_bank_inward_tt_fee_sgd{sgd}")
    line("tracked", "Sales per subscriber that RevenueCat counts", per(f"{cell('ex')}*(1-{refund})"))
    line("each", "Left before RevenueCat and transfer fees", "[income]-[users]-[free]-[refund]-[fx]")
    line("first", "Subscribers needed before RevenueCat's fee", "IF([each]<=0,0,ROUNDUP(ROUND(([fixed]+[wire_all]+[need_pre])/[each],6),0))", NUM)
    line("each2", "Left before transfer fees", "[each]-[rcat]")
    line("left", "Left per subscriber", "[income]-[variable]", bold=True, name=True)
    line("subs", "Paying subscribers needed (0 = no number is enough)", "IF([each2]<=0,0,ROUNDUP(ROUND(([fixed]+[wire_all]+[need_pre])/[each2],6),0))", NUM, bold=True, name=True)
    for x in COLS.values():
        g = lambda k: f"{x}{rows[k]}"
        ws[g("rcat")].value = f"=IF({g('first')}*{g('tracked')}>=in_revenuecat_free_threshold_usd,in_revenuecat_fee_pct*{g('tracked')},0)"
        ws[g("wires")].value = f"=IF({g('subs')}=0,0,{g('wire_all')}/{g('subs')})"

    # ---- month by month
    r += 2
    section(ws, r, "Month by month: subscribers needed at each month's costs", 7)
    r += 1
    header(ws, r, ["Month", "Costs to cover, normal case", "Subscribers needed, normal case", "Subscribers in the forecast", "Forecast minus needed (red = too few)",
                   "Costs to cover, worst case", "Subscribers needed, worst case"], 46)
    m0 = r + 1
    w, n = COLS["worst"], COLS["normal"]

    def needed(cost, x):
        g = lambda k: f"${x}${rows[k]}"
        count = lambda e: f"ROUNDUP(ROUND(({cost}+{g('wire_all')})/({e}),6),0)"
        fee = f"in_revenuecat_fee_pct*{g('tracked')}"
        return (f"=IF({g('each')}<=0,0,IF({count(g('each'))}*{g('tracked')}<in_revenuecat_free_threshold_usd,{count(g('each'))},"
                f"IF({g('each')}<={fee},0,{count(g('each') + '-' + fee)})))")
    for i in range(N):
        r += 1
        c = L(4 + i)
        same = "+".join(cell(k, c) for k, _ in plain) + f"+{cell('ads', c)}-{cell('adtest', c)}+in_apple_dev_usd_year/12+{web_now}"
        put(ws, f"A{r}", f"=INDEX(month_name,{cell('pos', c, '')})", bold=True)
        put(ws, f"B{r}", f"={same}+{cell('team', c)}*${n}${rows['premium']}+{cell('hired', c)}*{hire_one}", USD0, align="center")
        put(ws, f"C{r}", needed(f"B{r}", n), NUM, bold=True, align="center")
        put(ws, f"D{r}", "=" + cell("subs", c), NUM, align="center")
        put(ws, f"E{r}", f"=ROUND(D{r},0)-C{r}", NUM, align="center")
        put(ws, f"F{r}", f"={same}+{cell('team', c)}*${w}${rows['premium']}+({cell('hired', c)}+1)*{hire_one}", USD0, align="center")
        put(ws, f"G{r}", needed(f"F{r}", w), NUM, bold=True, align="center")
    for k, c in (("costs", "B"), ("subs", "C"), ("gap", "E"), ("worst_costs", "F"), ("worst_subs", "G")):
        book.name(f"be_{k}_month", ws, f"{c}{m0}:{c}{r}")
    note(ws, r + 1, "IQRA is not on sale before launch, so those months are paid from savings. What each subscriber leaves is taken from the last month throughout.", 7)

    # ---- two checks the notes need, and the notes
    r += 3
    section(ws, r, "Good to know", 7)
    r += 1
    put(ws, f"A{r}", "What a subscriber would leave if Sonnet answered")
    put(ws, f"B{r}", f"=be_left_normal-{per(f'({cell('subs')}-{cell('prem')})*(sonnet_cost_plus_sub_m-cost_plus_sub_m)+{cell('prem')}*(sonnet_cost_premium_sub_m-cost_premium_sub_m)+{cell('free')}*(sonnet_cost_free_user_m-cost_free_user_m)')}", USD, align="center")
    book.name("be_sonnet_left", ws, f"B{r}")
    r += 1
    put(ws, f"A{r}", "Yearly Premium, lower-income countries, at heavier use")
    put(ws, f"B{r}", f"=price_premium_y_low/12/(1+vat_band_low)*(1-in_refund_rate)*((1-in_apple_fee_standard)*(1-in_sg_bank_fx_spread_pct)-in_revenuecat_fee_pct)-{COLS['busy']}{rows['premium']}", USD, align="center")
    book.name("be_premium_low_left", ws, f"B{r}")
    lower = per(f"{cell('mon.low')}+{cell('ann.low')}")
    pct = lambda x: f'"&ROUND({x}*100,0)&"%'
    for t in (
        f'="Why the average subscriber leaves less than one Plus payment in a higher-income country: {pct(lower)} of subscribers are in lower-income countries, and {pct("in_annual_share_of_subs")} of new ones choose the cheaper yearly plan."',
        f'="Apple takes {pct("in_apple_fee_standard")} once all your apps together earn more than US$"&in_apple_small_business_limit_usd/1000000&" million a year, not only IQRA. A subscriber who stays over a year goes back to {pct("in_apple_fee_subscription_after_year1")} at Apple. "'
        f'&"Google keeps subscriptions at {pct("in_google_fee_subscription")}, so counting {pct("in_apple_fee_standard")} for both stores is cautious."',
        f'="Company tax ({pct("in_cit_rate")}) is on profit, so it is zero when income only covers the costs. The tax exemption for new companies (SUTE), or the partial one (PTE), is shared by everything the company earns. "&"So a profit target counts the full rate. {CONFIRM}."',
        '=IF(be_sonnet_left<0,"If Haiku is not available, IQRA cannot be sold at these prices: each subscriber would cost more than they bring in, so no number of subscribers covers the costs.",'
        '"If Haiku is not available, each subscriber still leaves a little, but many more are needed.")',
        '=IF(be_premium_low_left<0,"If subscribers use IQRA "&in_worst_usage_multiplier&" times as much and the stores take the higher share, each yearly Premium subscriber in lower-income countries loses about $"&ROUND(-be_premium_low_left,2)&" a month. "&"Then raise that price, or stop selling it.",'
        '"Yearly Premium in lower-income countries still pays its way at the heavier use.")',
    ):
        r += 1
        note(ws, r, t, 7)
    ws.freeze_panes = "B4"
