"""Sheets: one monthly profit-and-loss forecast per AI case, each with Base, Lean and Push spending."""
from build.model_ref import BANDS, N
from build.xl_kit import CASE, CONFIRM, GROUP, MONTH, NUM, PCT, SGD0, SHORT, Grid, by_band, header, title, widths
from openpyxl.utils import get_column_letter as L

LEVEL = {"base": "Base spending (ads only where they pay back)", "lean": "Lean spending (no ads)",
         "push": "Push spending (extra ads, even where they do not pay back)"}
SERIES = ["revenue", "costs", "profit", "cum_cash", "subs", "mau"]


def pnl(book, p):
    sheet, _ = CASE[p]
    ws = book[sheet]
    title(ws, f"Profit and loss by month, {SHORT[p]}", "US dollars. M1 is the launch month; the two months before it are preparation. "
          "Yearly plans count as income over their 12 months, but the cash arrives at sale.", 12, 30)
    widths(ws, 60, 14, 2, *[10.5] * N)
    header(ws, 3, ["", "Total or result", "", *[None] * N], 18)
    header(ws, 4, ["Month number", "", "", *[None] * N], 18)
    for i in range(N):
        c = L(4 + i)
        ws[f"{c}3"].value, ws[f"{c}4"].value = f"=INDEX(month_name,{c}6)", f"=INDEX(month_no,{c}6)"
        ws[f"{c}4"].number_format = MONTH
    ws.freeze_panes = "D5"

    g = Grid(book, ws, 5)
    g.heading("Calendar")
    g.row("pos", "Position in the 14-month window", "[pos-1]+1", fmt=NUM)
    g.row("m", "Month number (M1 = launch)", "INDEX(month_no,[pos])", fmt=MONTH)
    for lvl, label in LEVEL.items():
        _level(g, p, lvl, label)
    _markets(g, p)
    g.write()
    book.rows |= {(sheet, *k): r for k, r in g.at.items()}


def _level(g, p, lvl, label):
    out = lambda name: f"{p}{name}_{lvl}"
    series = lambda k: [f"{p}series_{k}_base"] if lvl == "base" else []
    ps, web = f"{p}premium_share_{{b}}", "in_web_share_of_subs"
    stripe = "(in_stripe_fee_pct+in_stripe_intl_card_extra_pct+in_stripe_fx_fee_pct)"
    keep = f"(1-in_refund_rate)*((1-{web})*(1-fee_store)+{web})"  # share of ex-VAT sales left after commission and refunds

    g.heading(f"{label}: results", lvl)
    g.row("r_peak", "Cash needed (lowest point of the cash line)", total="-MIN(0,MIN([cum$]))", total_name=out("peak_cash"), bold=True)
    g.row("r_peak_sgd", "Cash needed, Singapore dollars", total="[r_peak]*in_usd_sgd", fmt=SGD0)
    g.row("r_be", "First month that stays profitable (0 = not within the forecast)", total="IF(MIN([be_first$])=99,0,MIN([be_first$]))", total_name=out("breakeven_month"), fmt="0")
    g.row("r_back", "Month all cash is paid back (0 = not within the forecast)", total="IF(MIN([cash_first$])=99,0,MIN([cash_first$]))", total_name=out("cum_cash_positive_month"), fmt="0")
    g.row("r_rev", "Income over the 14 months", total="SUM([revenue$])", total_name=out("y1_revenue"))
    g.row("r_pre", "Profit before tax", total="SUM([profit$])", total_name=out("y1_profit_pre_tax"))
    g.row("r_tax", f"Company tax. {CONFIRM}", total=f"{p}tax_total_{lvl}", total_name=out("y1_tax"))
    g.row("r_net", f"Profit after tax. {CONFIRM}", total="[r_pre]-[r_tax]", total_name=out("y1_profit_after_tax"), bold=True)
    g.row("r_net_sgd", "Profit after tax, Singapore dollars", total="[r_net]*in_usd_sgd", fmt=SGD0)

    g.heading(f"{label}: users")
    g.row("inst", "New installs", "SUM([installs:])", "SUM([inst$])", NUM)
    g.row("subs", "Paying subscribers", "SUM([mon:])+SUM([ann:])", fmt=NUM, names=series("subs"), bold=True)
    g.row("prem", "of which Premium", by_band(f"{ps}*([mon.{{b}}]+[ann.{{b}}])"), fmt=NUM)
    g.row("free", "Free users", "[free-1]*in_free_user_monthly_retention+" + by_band("[installs.{b}]*(1-conv_{b})"), fmt=NUM)
    g.row("team", "Free accounts for the team and scholars", "IF([m]>=1,in_team_premium_accounts,0)", fmt=NUM)
    g.row("mau", "Monthly active users", "[subs]+[free]+[team]+in_current_users", fmt=NUM, names=series("mau"))
    g.row("answers", "Answers given", "(([subs]-[prem])*in_q_per_day_plus+[prem]*in_q_per_day_premium+[free]*in_q_per_day_free_active+[team]*in_q_per_day_premium)*in_days_per_month+in_replit_90d_answers/3", "SUM([answers$])", NUM)

    g.heading(f"{label}: from customer payments to income")
    tot = lambda k: f"SUM([{k}$])"
    g.row("gross", "Customers pay (including VAT)", "SUM([gmon:])+SUM([gann:])", tot("gross"))
    g.row("ex", "Sales before VAT", "SUMPRODUCT(([gmon:]+[gann:])/(1+[vat:]))", tot("ex"))
    g.row("vat_paid", "less VAT", "[gross]-[ex]", tot("vat_paid"))
    g.row("comm", "less Apple and Google commission", f"(1-{web})*[ex]*fee_store", tot("comm"))
    g.row("refund", "less refunds", f"in_refund_rate*([ex]-[comm])", tot("refund"))
    g.row("card", "less card fees on web sales", f"{web}*[gross]*{stripe}+in_stripe_fee_fixed_usd*{web}*(SUM([mon:])+SUM([annsale:]))", tot("card"))
    g.row("net", "Money from sales that IQRA keeps", "[gross]-[vat_paid]-[comm]-[refund]-[card]", tot("net"))
    g.row("net_ann", "of which yearly plans", f"SUMPRODUCT([gann:]/(1+[vat:]))*{keep}-{web}*SUM([gann:])*{stripe}-in_stripe_fee_fixed_usd*{web}*SUM([annsale:])", tot("net_ann"))
    g.row("revenue", "Income (yearly plans spread over 12 months)", "[net]-[net_ann]+SUM([net_ann~12])/12", tot("revenue"), names=series("revenue"), bold=True)

    g.heading(f"{label}: costs")
    sgd = "/in_usd_sgd"
    base = "(in_replit_90d_hosting+in_replit_90d_traffic)/3"
    costs = [
        ("users", "AI, voice and hosting for users", f"([subs]-[prem])*{p}cost_plus_sub_m+[prem]*{p}cost_premium_sub_m+[free]*{p}cost_free_user_m+in_replit_90d_answers/3*({p}cost_answer_case+hosting_per_answer)"),
        ("c_team", "Free accounts for the team and scholars", f"[team]*{p}cost_premium_sub_m"),
        ("platform", "Replit plan and today's hosting", f"in_replit_core_monthly+{base}"),
        ("db", "Database running time", "IF([m]>=1,in_db_active_hours_month*in_replit_pg_compute_per_hour,0)"),
        ("storage", "Database storage", "INDEX(storage_cost,[pos])"),
        ("credit", "Replit credits used", f"-MIN(in_replit_credits_available_to_iqra,[answers]*hosting_per_answer+{base}+[db]+[storage])"),
        ("resend", "Email service", "IF([mau]*in_emails_per_mau_month>in_resend_free_emails_month,in_resend_pro_monthly,0)"),
        ("rcat", "Subscription service (RevenueCat)", "IF([ex]*(1-in_refund_rate)>=in_revenuecat_free_threshold_usd,in_revenuecat_fee_pct*[ex]*(1-in_refund_rate),0)"),
        ("bank", "Bank account", f"in_sg_bank_business_account_monthly_fee_sgd{sgd}"),
        ("admin", "Company filing, secretary and accounting", f"(in_acra_annual_return_fee_sgd+in_corp_secretary_sgd_year+in_accounting_tax_filing_sgd_year)/12{sgd}"),
        ("payout", "Currency and bank fees on store payouts", f"in_sg_bank_fx_spread_pct*([apple]+[google])+in_sg_bank_inward_tt_fee_sgd{sgd}*(IF([apple]>0,1,0)+IF([google]>0,1,0))"),
        ("people", "Paid scholar review and founder salary", "in_scholar_review_usd_month+in_founder_salary_usd_month"),
        ("hire", "Bangladesh hire, with transfer fees", f"[hired]*(in_bd_hire_salary_usd_month+in_sg_to_bd_swift_fee_sgd{sgd}+in_sg_to_bd_swift_agent_fee_usd)"),
        ("ads", "Advertising", "SUM([spend:])+[adtest]"),
        ("oneoff", "Store accounts and legal set-up", "IF([pos]=1,in_apple_dev_usd_year+in_google_play_usd_once+in_legal_setup_usd,0)+IF([pos]=13,in_apple_dev_usd_year,0)"),
    ]
    for k, lab, f in costs:
        g.row(k, lab, f, tot(k))
    g.row("costs", "Total costs", "+".join(f"[{k}]" for k, *_ in costs), tot("costs"), names=series("costs"), bold=True)
    g.row("profit", "Profit before tax", "[revenue]-[costs]", tot("profit"), names=series("profit"), bold=True)

    g.heading(f"{label}: cash")
    store = f"(1-{web})*(1-fee_store)*(1-in_refund_rate)"
    g.row("apple_sale", "Owed by Apple for this month's sales", f"{store}*SUMPRODUCT(([gmon:]+[gann:])/(1+[vat:])*[ios:])", tot("apple_sale"))
    g.row("google_sale", "Owed by Google for this month's sales", f"{store}*SUMPRODUCT(([gmon:]+[gann:])/(1+[vat:])*(1-[ios:]))", tot("google_sale"))
    for k, lab in (("apple", "Apple pays out"), ("google", "Google pays out")):
        lag = f"ROUND(in_{k}_payout_lag_days/30,0)"
        g.row(k, f"{lab} (after the waiting time)", f"IF([pos]>{lag},INDEX([{k}_sale$],[pos]-{lag}),0)", tot(k))
    g.row("receipts", "Cash received, with web sales", "[apple]+[google]+[net]-[apple_sale]-[google_sale]", tot("receipts"))
    g.row("cash", "Cash in minus cash out", "[receipts]-[costs]", tot("cash"))
    g.row("cum", "Cash position since the start", "[cum-1]+[cash]", names=series("cum_cash"), bold=True)

    g.heading(f"{label}: working by country group")
    for b in BANDS:
        g.row(f"spend.{b}", f"Ad spend, {GROUP[b].lower()}", _ads(lvl, b, "adspend", "in_push_ad_budget_usd_month"), tot(f"spend.{b}"))
    for b in BANDS:
        g.row(f"paid.{b}", f"Installs from ads, {GROUP[b].lower()}", _ads(lvl, b, "adinst", "in_push_ad_budget_usd_month/INDEX(ctry_cpi,MAX(1,[best]))"), tot(f"paid.{b}"), NUM)
    g.row("adtest", "One-off ad test", "0" if lvl == "lean" else "IF(AND([m]=3,[best]>0),in_ad_test_budget_usd,0)", tot("adtest"))
    for b in BANDS:
        g.row(f"installs.{b}", f"Installs, {GROUP[b].lower()}", f"[paid.{b}]+[organic.{b}]", tot(f"installs.{b}"), NUM)
    for b in BANDS:
        g.row(f"mon.{b}", f"Monthly-plan subscribers, {GROUP[b].lower()}", f"[mon.{b}-1]*(1-in_monthly_plan_churn)+[installs.{b}]*conv_{b}*(1-in_annual_share_of_subs)", fmt="#,##0.0")
    for b in BANDS:
        new = f"[installs.{b}]*conv_{b}*in_annual_share_of_subs"
        g.row(f"annsale.{b}", f"Yearly plans sold, {GROUP[b].lower()}", lambda t, new=new, b=b: new + (f"+[annsale.{b}-12]*in_annual_renewal_rate" if t >= 12 else ""), tot(f"annsale.{b}"), "#,##0.0")
    for b in BANDS:
        g.row(f"ann.{b}", f"Yearly-plan subscribers, {GROUP[b].lower()}", f"SUM([annsale.{b}~12])", fmt="#,##0.0")
    for k, lab, n, per in (("gmon", "Monthly-plan sales", "mon", "m"), ("gann", "Yearly-plan sales", "annsale", "y")):
        for b in BANDS:
            s = ps.replace("{b}", b)
            g.row(f"{k}.{b}", f"{lab}, {GROUP[b].lower()}", f"[{n}.{b}]*((1-{s})*{p}price_plus_{per}_{b}+{s}*{p}price_premium_{per}_{b})", tot(f"{k}.{b}"))
    g.row("ex_ann", "Yearly-plan sales before VAT", "SUMPRODUCT([gann:]/(1+[vat:]))", tot("ex_ann"))
    g.row("hired", "Bangladesh hire in place? (1 = yes)", "IF(OR([hired-1]=1,[subs]>=in_hire_threshold_subs),1,0)", fmt="0")
    for k, src, lab in (("be", "profit", "loss"), ("cash", "cum", "negative cash")):
        g.row(f"{k}_bad", f"Months of {lab} from here to the end", f"[{k}_bad+1]+IF([{src}]<0,1,0)", fmt="0")
        g.row(f"{k}_first", "Month number if none are left (99 = some left)", f"IF(AND([{k}_bad]=0,[m]>=1,[m]<=12),[m],99)", fmt="0")


def _ads(lvl, b, row, push):
    """Ad spend or ad installs of one country group: countries that pay back, plus Push's extra country from M4."""
    if lvl == "lean":
        return "0"
    extra = f'+IF(AND([m]>=4,[best]>0),IF(INDEX(ctry_band,MAX(1,[best]))="{b}",{push},0),0)' if lvl == "push" else ""
    return f"[{row}.{b}]{extra}"


def _markets(g, p):
    """Which countries are live each month and where ads run (same for all spend levels)."""
    g.heading("Live countries and advertising (all spending levels)", "")
    on = f'(ctry_band="{{b}}")*({p}ctry_wave>0)*([m]>={p}ctry_live)'
    live = f"{on}*ctry_pop"
    avg = lambda arr: f"IF([pop.{{b}}]>0,SUMPRODUCT({live}*{arr})/[pop.{{b}}],0)"
    rows = [
        ("pop", "Muslim population live (millions)", f"SUMPRODUCT({live})", "#,##0.0"),
        ("vat", "VAT", avg("ctry_vat"), PCT),
        ("ios", "iPhone share", avg("ctry_ios"), PCT),
        ("adspend", "Ad spend where ads pay back", f"SUMPRODUCT({on}*{p}ad_spend)", "$#,##0"),
        ("adinst", "Installs from those ads", f"SUMPRODUCT({on}*{p}ad_installs)", NUM),
        ("organic", "Free installs", "IF(pop_total_{b}>0,in_organic_installs_month*in_organic_weight_{b}*[pop.{b}]/pop_total_{b},0)", NUM),
    ]
    for k, lab, f, fmt in rows:
        for b in BANDS:
            g.row(f"{k}.{b}", f"{lab}, {GROUP[b].split()[0].lower()}", f.replace("{b}", b), fmt=fmt)
    top = f"SUMPRODUCT(MAX(({p}ctry_wave>0)*([m]>={p}ctry_live)*(100-{p}ad_order)))"
    g.row("best", "Live country closest to paying back (position on Countries)", f"IF({top}=0,0,MATCH(100-{top},{p}ad_order,0))", fmt="0")
