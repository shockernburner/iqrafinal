"""Sheets: Money flow & tax, API, Scenarios, Scenario working."""
from openpyxl.utils import get_column_letter as L

from build.model_ref import BANDS
from build.xl_kit import (CASE, CONFIRM, GROUP, MONTH, MUTED, NUM, NUM1, PCT, SGD, SGD0, SHORT, USD, USD0, Grid, header, note, put, section,
                          title, widths)

ACCOUNTANT = "Confirm with your Singapore accountant. This is a planning estimate, not tax advice."
LEVELS3 = [("lean", "Lean"), ("base", "Base"), ("push", "Push")]


def rows_table(book, ws, r, rows, cols, fmt=USD):
    """rows = [(label, {col: formula} or function(col), format, bold, name function)]"""
    for label, f, rfmt, bold, name in rows:
        put(ws, f"A{r}", label, bold=bold, wrap=True)
        for c in cols:
            v = f(c)
            put(ws, f"{L(c)}{r}", None if v is None else "=" + v, rfmt or fmt, bold=bold, align="right")
            if name and name(c):
                book.name(name(c), ws, f"{L(c)}{r}")
        r += 1
    return r


def money_flow(book):
    ws = book["Money flow & tax"]
    title(ws, "Money flow & tax", ACCOUNTANT, 10, 18)
    widths(ws, 58, *[15] * 9)
    ws.freeze_panes = "B4"
    cases = list(CASE)

    r = 4
    section(ws, r, "From the customer to the Singapore bank: one month of app-store sales", 10)
    r += 1
    put(ws, f"A{r}", "Month shown (month 12, or the last month in the window)")
    put(ws, f"B{r}", "=INDEX(month_name,MIN(14,launch_pos+11))", bold=True, align="right")
    r += 1
    header(ws, r, ["Base spending", *[f"{SHORT[p]}, {cur}" for p in cases for cur in ("USD", "SGD")]], 44)
    r0 = r + 1

    def flow(key):
        def f(c):
            p = cases[(c - 2) // 2]
            sheet = CASE[p][0]
            get = lambda k: f"INDEX('{sheet}'!$D${book.rows[sheet, 'base', k]}:$Q${book.rows[sheet, 'base', k]},MIN(14,launch_pos+11))"
            if (c - 2) % 2:
                return f"{L(c - 1)}{r0 + key}*in_usd_sgd"
            x = L(c)
            stores = "(1-in_web_share_of_subs)"
            fee = f"in_sg_bank_inward_tt_fee_sgd/in_usd_sgd*(IF({get('apple_sale')}>0,1,0)+IF({get('google_sale')}>0,1,0))"
            return [f"{stores}*{get('gross')}", f"{stores}*{get('vat_paid')}", get("comm"),
                    f"in_refund_rate*({stores}*{get('ex')}-{get('comm')})",
                    f"{x}{r0}-{x}{r0 + 1}-{x}{r0 + 2}-{x}{r0 + 3}", f"in_sg_bank_fx_spread_pct*{x}{r0 + 4}", fee,
                    f"{x}{r0 + 4}-{x}{r0 + 5}-{x}{r0 + 6}"][key]
        return f
    labels = ["Customers pay in the app stores", "less VAT, which Apple and Google pay to governments", "less Apple and Google commission",
              "less refunds", "Apple and Google pay out", "less the bank's currency margin", "less the bank's fee for incoming transfers",
              "Lands in the Singapore bank account"]
    r = rows_table(book, ws, r0, [(t, flow(i), USD, i in (0, 4, 7), None) for i, t in enumerate(labels)], range(2, 8))
    for c in range(2, 8, 2):
        ws_fmt = SGD
        for k in range(8):
            ws[f"{L(c + 1)}{r0 + k}"].number_format = ws_fmt
    put(ws, f"A{r}", "Share of the customer's payment that lands")
    for c in range(2, 8):
        put(ws, f"{L(c)}{r}", None if c % 2 else f"=IF({L(c)}{r0}>0,{L(c)}{r0 + 7}/{L(c)}{r0},0)", PCT)
    r += 1
    note(ws, r, '="Apple pays about "&in_apple_payout_lag_days&" days after the sale month and Google about "&in_google_payout_lag_days&" days after, '
         'so the cash arrives later. Web sales are paid by card through Stripe and are not in this table."', 10)

    r += 2
    section(ws, r, "Paying by card on the website instead (Stripe)", 10)
    r += 1
    header(ws, r, ["One Plus payment, USD", *(GROUP[b] for b in BANDS)], 30)
    for per, when in (("m", "one month"), ("y", "one year")):
        for lab, f in ((f"Customer pays, {when}", "{x}"),
                       (f"Stripe's fee on the website, {when}", "{x}*(in_stripe_fee_pct+in_stripe_intl_card_extra_pct+in_stripe_fx_fee_pct)+in_stripe_fee_fixed_usd"),
                       (f"Apple or Google commission in the app, {when}", "{x}/(1+vat_band_{b})*fee_store")):
            r += 1
            put(ws, f"A{r}", lab)
            for c, b in zip("BCD", BANDS):
                put(ws, f"{c}{r}", "=" + f.format(x=f"price_plus_{per}_{b}", b=b), USD)
    r += 1
    note(ws, r, "Stripe's fee includes its extra charges for foreign cards and for changing currency.", 10, 18)

    r += 2
    section(ws, r, "Paying a salary to Bangladesh", 10)
    r += 1
    header(ws, r, ["One month, one employee", "USD", "SGD"], 18)
    r0 = r + 1
    sal = ["in_bd_hire_salary_usd_month", "in_sg_to_bd_swift_fee_sgd/in_usd_sgd", "in_sg_to_bd_swift_agent_fee_usd",
           f"SUM(B{r0}:B{r0 + 2})", f"in_sg_bank_fx_spread_pct*B{r0}"]
    for i, t in enumerate(["Salary", "Singapore bank's transfer fee", "Fee of the bank in the middle", "Total, as in the profit forecast",
                           "Possible currency margin (not in the forecast)"]):
        r += 1
        put(ws, f"A{r}", t, bold=i == 3)
        put(ws, f"B{r}", "=" + sal[i], USD, bold=i == 3)
        put(ws, f"C{r}", f"=B{r}*in_usd_sgd", SGD, bold=i == 3)
    r += 1
    put(ws, f"A{r}", "Employee receives, in taka (before any fees there)")
    put(ws, f"B{r}", "=in_bd_hire_salary_usd_month*in_usd_bdt", '"BDT "#,##0')
    r += 1
    put(ws, f"A{r}", "Can Wise Business pay out in taka instead?")
    put(ws, f"B{r}", '=IF(in_wise_business_supports_bdt_payout,"Yes","No")', align="right")
    r += 1
    put(ws, f"A{r}", "Alternative: a local employer service, per month")
    put(ws, f"B{r}", "=in_eor_bd_monthly_fee_usd", USD)
    put(ws, f"C{r}", f"=B{r}*in_usd_sgd", SGD)
    r += 1
    note(ws, r, "Employing someone in Bangladesh directly may mean registering there. Check before the first hire. "
         "The employee's own income tax is theirs to pay.", 10, 18)

    r += 2
    section(ws, r, "Singapore company tax (financial year ends 31 December)", 10)
    r += 1
    header(ws, r, ["Singapore dollars unless stated", *[f"{SHORT[p]}, {n}" for p in cases for _, n in LEVELS3]], 44)
    r = _tax(book, ws, r + 1, cases)
    note(ws, r, "The start-up exemption applies to the first three years if Vantward meets the conditions (see Inputs, Tax). "
         "January 2028 belongs to the next financial year, so it is shown at the 2027 rate.", 10)

    r += 2
    section(ws, r, "Singapore GST registration", 10)
    r += 1
    header(ws, r, ["Base spending", *[SHORT[p] for p in cases]], 30)

    def gst(i):
        def f(c):
            p = cases[c - 2]
            sheet = CASE[p][0]
            row = book.rows[sheet, "base", "ex"]
            x = L(c)
            return [f"SUM('{sheet}'!E{row}:P{row})*in_usd_sgd", "in_gst_registration_threshold_sgd", f"{x}{r + 1}/{x}{r + 2}",
                    f'IF(in_gst_registered,"Registered",IF({x}{r + 1}>{x}{r + 2},"Must register","Not required"))'][i]
        return f
    end = rows_table(book, ws, r + 1, [
        ("Sales before VAT, January to December 2027 (all countries)", gst(0), SGD0, False, lambda c: f"{cases[c - 2]}gst_sales"),
        ("Registration is required above", gst(1), SGD0, False, None),
        ("Share of the limit used", gst(2), PCT, False, None),
        ("GST registration", gst(3), None, True, None)], range(2, 5))
    r = end
    note(ws, r, "This counts every sale worldwide, which is the cautious way.", 10, 18)

    r += 2
    section(ws, r, "Ways to cut the storage bill (today's biggest bill; after launch, database running time is larger)", 10)
    r += 1
    header(ws, r, ["Option", "Saving a month, USD", "Saving a month, SGD", "What it takes"], 30)
    g = "INDEX(storage_gib,14)"
    opts = [
        ("Find out why the database is far bigger than expected", f"MAX(0,{g}-in_storage_expected_gib)*in_replit_pg_storage_per_gib_month", "Start here. This is the most that could be saved; compare with the size the team expected (Inputs)."),
        ("Move rarely read text to cheap file storage", f"in_storage_cold_share*{g}*(in_replit_pg_storage_per_gib_month-in_replit_object_storage_per_gib_month)", "Developer work; search must still find the text."),
        ("Delete unused columns and indexes", f"in_storage_cut_unused_share*{g}*in_replit_pg_storage_per_gib_month", "About a day of developer work, after a backup."),
        ("Keep the database on Amazon disks", f"{g}*(in_replit_pg_storage_per_gib_month-in_aws_rds_gp3_per_gb_month)", "Only as part of a full move to Amazon, which adds server costs (see Scenarios)."),
    ]
    for t, f, how in opts:
        r += 1
        put(ws, f"A{r}", t)
        put(ws, f"B{r}", "=" + f, USD, bold=True)
        put(ws, f"C{r}", f"=B{r}*in_usd_sgd", SGD)
        put(ws, f"D{r}", how, color=MUTED)
        for c in "EFGHIJ":
            put(ws, f"{c}{r}", None)
    r += 1
    note(ws, r, "Worked out on the database size at the end of the forecast. The options overlap, so do not add them up.", 10, 18)
    r += 1
    put(ws, f"A{r}", "Database size at the end of the forecast (GiB)")
    put(ws, f"B{r}", f"={g}", NUM1)
    r += 1
    put(ws, f"A{r}", "Replit's size limit (GiB)")
    put(ws, f"B{r}", "=in_replit_db_limit_gib", NUM1)


def _tax(book, ws, r0, cases):
    key = [(p, lvl) for p in cases for lvl, _ in LEVELS3]
    steps = [
        ("p26", "Profit, December 2026 (USD)", None, USD0),
        ("c26", "Taxable profit for 2026", "MAX(0,{p26})*in_usd_sgd", SGD0),
        ("e26", "Exempt part of it", "{ex:c26:1}", SGD0),
        ("g26", "Tax before rebate", "in_cit_rate*({c26}-{e26})", SGD0),
        ("t26", "Tax for 2026 (assessed 2027), after rebate", "{g26}-MIN({g26}*in_cit_rebate_ya2027,in_cit_rebate_cap_sgd_ya2027)", SGD0),
        ("p27", "Profit, January to December 2027 (USD)", None, USD0),
        ("l26", "less the 2026 loss brought forward (USD)", "MAX(0,-{p26})", USD0),
        ("c27", "Taxable profit for 2027", "MAX(0,{p27}-{l26})*in_usd_sgd", SGD0),
        ("x1", "Exempt, first tier", "{ex1:c27:2}", SGD0),
        ("x2", "Exempt, second tier", "{ex2:c27:2}", SGD0),
        ("t27", "Tax for 2027 (assessed 2028)", "in_cit_rate*({c27}-{x1}-{x2})", SGD0),
        ("eff", "Tax as a share of 2027 profit", "IF({p27}>0,{t27}/in_usd_sgd/{p27},0)", PCT),
        ("p28", "Profit, January 2028 (USD)", None, USD0),
        ("t28", "Tax on January 2028 at the 2027 rate", "MAX(0,{p28})*{eff}*in_usd_sgd", SGD0),
        ("tot", "Total tax in the forecast", "{t26}+{t27}+{t28}", SGD0),
        ("usd", "Total tax in the forecast (USD)", "{tot}/in_usd_sgd", USD0),
    ]
    at = {k: r0 + i for i, (k, *_) in enumerate(steps)}

    def tiers(x, ya, parts=(1, 2)):
        def pick(t, what):
            return f"IF({ya}<=in_startup_exemption_years,in_startup_exemption_tier{t}_{what},in_partial_exemption_tier{t}_{what})"
        one = f"{pick(1, 'pct')}*MIN({x},{pick(1, 'cap_sgd')})"
        two = f"{pick(2, 'pct')}*MIN(MAX({x}-{pick(1, 'cap_sgd')},0),{pick(2, 'cap_sgd')})"
        return "+".join([one, two][i - 1] for i in parts)

    def cell(k, f):
        def g(c):
            p, lvl = key[c - 2]
            sheet = CASE[p][0]
            row = book.rows[sheet, lvl, "profit"]
            src = {"p26": f"'{sheet}'!D{row}", "p27": f"SUM('{sheet}'!E{row}:P{row})", "p28": f"'{sheet}'!Q{row}"}
            if k in src:
                return src[k]
            x = L(c)
            s = f.replace("{ex:c26:1}", tiers(f"{x}{at['c26']}", 1)).replace("{ex1:c27:2}", tiers(f"{x}{at['c27']}", 2, (1,))) \
                .replace("{ex2:c27:2}", tiers(f"{x}{at['c27']}", 2, (2,)))
            for kk, rr in at.items():
                s = s.replace("{" + kk + "}", f"{x}{rr}")
            return s
        return g
    return rows_table(book, ws, r0, [
        (lab, cell(k, f), fmt, k in ("t26", "t27", "tot", "usd"),
         (lambda c: f"{key[c - 2][0]}tax_total_{key[c - 2][1]}") if k == "usd" else None)
        for k, lab, f, fmt in steps], range(2, 11))


def api_sheet(book):
    ws = book["API"]
    title(ws, "API for other companies", "Other apps pay IQRA to answer questions inside their own product. This is extra income: "
          "it is not counted in any profit forecast in this workbook.", 10, 30)
    widths(ws, 50, *[11] * 13)
    r = 4
    section(ws, r, "Packages (US dollars, billed by card, before any GST)", 14)
    r += 1
    header(ws, r, ["", "Starter", "Growth", "Scale"], 18)
    a = r + 1
    fees = "in_stripe_fee_pct+in_stripe_intl_card_extra_pct+in_stripe_fx_fee_pct"
    keys = ["starter", "growth", "scale"]
    rows = [
        ("Answers included per month", lambda k, x: f"in_api_pkg_{k}_answers", NUM),
        ("Price per 1,000 answers", lambda k, x: f"api_price_per_1k*in_api_pkg_{k}_mult", USD),
        ("Monthly price", lambda k, x: f"ROUNDUP(ROUND({x}{a}/1000*{x}{a + 1},6),0)", USD0),
        ("Monthly price in Singapore dollars", lambda k, x: f"{x}{a + 2}*in_usd_sgd", SGD0),
        ("Extra answers, per 1,000", lambda k, x: f"{x}{a + 1}*in_api_overage_mult", USD),
        ("Requests allowed per minute", lambda k, x: f"in_api_pkg_{k}_rate", NUM),
        ("Profit margin after card fees, AI and hosting", lambda k, x: f"1-{x}{a}*(MAX(in_cost_per_answer_measured,cost_answer_sonnet55)+hosting_per_answer)/({x}{a + 2}*(1-{fees})-in_stripe_fee_fixed_usd)", PCT),
    ]
    for lab, f, fmt in rows:
        r += 1
        put(ws, f"A{r}", lab, bold=lab == "Monthly price")
        for x, k in zip("BCD", keys):
            put(ws, f"{x}{r}", "=" + f(k, x), fmt, bold=lab == "Monthly price")
    r += 2
    put(ws, f"A{r}", "Lowest price per 1,000 answers (costs + margin)")
    put(ws, f"B{r}", f"=ROUNDUP(ROUND((MAX(in_cost_per_answer_measured,cost_answer_sonnet55)+hosting_per_answer)*1000/(1-in_target_margin)/(1-({fees})),6),0)", USD)
    book.name("api_floor_per_1k", ws, f"B{r}")
    r += 1
    put(ws, f"A{r}", "Price used per 1,000 answers", bold=True)
    put(ws, f"B{r}", "=MAX(api_floor_per_1k,in_api_list_price_per_1k)", USD, bold=True)
    book.name("api_price_per_1k", ws, f"B{r}")
    r += 1
    note(ws, r, "The price is a first guess: no competitor prices were researched. Test it with the first customers.", 14, 18)

    r += 2
    section(ws, r, "Forecast for the first 12 months (at the price per 1,000 answers above)", 14)
    r += 1
    header(ws, r, ["Month after launch", *[None] * 12, "12 months"], 18)
    h = r
    for m in range(1, 13):
        c = ws.cell(r, m + 1, m)
        c.number_format = MONTH
    cust = r + 1
    fl = [
        ("Customers", "IF({x}{h}>=in_api_start_month,in_api_customers_by_m12*({x}{h}-in_api_start_month+1)/MAX(1,13-in_api_start_month),0)", NUM1),
        ("Answers", "{x}{c}*in_api_answers_per_customer_month", NUM),
        ("Income", "{x}{c1}*api_price_per_1k/1000", USD0),
        ("less card fees", f"{{x}}{{c2}}*({fees})+{{x}}{{c}}*in_stripe_fee_fixed_usd", USD0),
        ("less AI and hosting", "{x}{c1}*(MAX(in_cost_per_answer_measured,cost_answer_sonnet55)+hosting_per_answer)", USD0),
        ("Profit before tax", "{x}{c2}-{x}{c3}-{x}{c4}", USD0),
    ]
    for i, (lab, f, fmt) in enumerate(fl):
        r += 1
        put(ws, f"A{r}", lab, bold=i in (2, 5))
        for c in range(2, 14):
            s = f.replace("{x}", L(c)).replace("{h}", str(h)).replace("{c}", str(cust))
            for k in range(1, 5):
                s = s.replace(f"{{c{k}}}", str(cust + k))
            put(ws, f"{L(c)}{r}", "=" + s, fmt, bold=i in (2, 5))
        put(ws, f"N{r}", f"=SUM(B{r}:M{r})" if i else None, fmt, bold=True)
    book.name("api_y1_revenue", ws, f"N{cust + 2}")

    r += 2
    section(ws, r, "Who would buy it", 14)
    for t, why in [("Islamic finance apps", "Answer customers' questions about zakat, savings and halal investing"),
                   ("Quran and prayer apps", "Add questions and answers without building their own knowledge base"),
                   ("Halal marketplaces", "Explain halal rules for products at the moment of buying"),
                   ("Islamic schools and learning platforms", "A study helper that shows its sources")]:
        r += 1
        put(ws, f"A{r}", t, bold=True)
        put(ws, f"B{r}", why, color=MUTED)
        for c in range(3, 15):
            put(ws, f"{L(c)}{r}", None)
    r += 2
    section(ws, r, "Before selling it", 14)
    for t in ["Check that the knowledge sources and the scholars' answers may be resold. Until that is confirmed, do not sign customers.",
              "Singapore GST: not charged while Vantward is not registered. Overseas business customers are usually zero-rated after "
              "registration. Confirm with your Singapore accountant.",
              "Service level to offer at first: answers during normal operation, best effort, with support by email within one working day."]:
        r += 1
        note(ws, r, t, 14, 18)
    ws.freeze_panes = "B4"


SCEN = [("haiku", "The plan: Replit and Claude Haiku", "plan"), ("replit_sonnet", "Earlier: Replit and Claude Sonnet", "today"),
        ("mixed", "Replit, mix of Haiku and Sonnet", "mixed"), ("aws_credits", "Amazon and Haiku, with the most credits", "aws_cr"),
        ("aws_nocredits", "Amazon and Haiku, no credits", "aws")]


def scenario_working(book):
    ws = book["Scenario working"]
    title(ws, "Scenario working", "Month-by-month working behind the Scenarios sheet. Every option uses the same users as "
          "the plan (Claude Haiku) with Base spending. US dollars.", 12, 18)
    widths(ws, 50, 14, 2, *[10.5] * 14)
    header(ws, 3, ["", "Total or result", "", *[None] * 14], 18)
    sheet = CASE[""][0]
    for i in range(14):
        ws[f"{L(4 + i)}3"].value = f"=INDEX(month_name,{L(4 + i)}5)"
    ws.freeze_panes = "D4"
    g = Grid(book, ws, 4)
    g.heading("Volumes")

    def src(*keys):
        return lambda t: "+".join(f"'{sheet}'!{L(4 + t)}{book.rows[sheet, 'base', k]}" for k in keys)
    total = lambda k: f"SUMPRODUCT([in12$]*[{k}$])"
    g.row("pos", "Position in the 14-month window", "[pos-1]+1", fmt=NUM)
    g.row("m", "Month number (M1 = launch)", "INDEX(month_no,[pos])", fmt=MONTH)
    g.row("in12", "In the first 12 months? (1 = yes)", "IF(AND([m]>=1,[m]<=12),1,0)", fmt="0")
    g.row("ans", "Answers given", src("answers"), fmt=NUM)
    g.row("prem", "Premium and team users", src("prem", "team"), fmt=NUM)
    g.row("income", "Income", src("revenue"))
    g.heading("Cost of each option")
    g.row("ai", "AI cost in the plan", "[ans]*cost_answer_haiku55+[prem]*attach_read")
    g.row("host", "Hosting cost in the plan", lambda t: "[ans]*hosting_per_answer+" + src("platform", "db", "storage", "credit")(t))
    g.row("aws_ai", "AI cost on Amazon", "[ans]*cost_answer_bedrock+[prem]*attach_read*in_bedrock_haiku55_in/in_anthropic_haiku55_in")
    g.row("aws_host", "Hosting cost on Amazon", "in_aws_fargate_tasks*in_aws_hours_month*(in_aws_task_vcpu*in_aws_fargate_vcpu_hour+in_aws_task_mem_gb*in_aws_fargate_gb_hour)+in_aws_rds_pg_db_t4g_medium_hour*in_aws_hours_month+INDEX(storage_gib,[pos])*in_aws_rds_gp3_per_gb_month+in_aws_s3_gb*in_aws_s3_standard_per_gb_month+[ans]*in_data_per_answer_mb/1024*in_aws_egress_per_gb")
    g.row("open", "Amazon credits at the start of the month", "IF([pos]=1,in_aws_credits_usd_scenario,[left-1])")
    g.row("used", "Amazon credits used", "IF(AND([in12]=1,[m]<=in_aws_activate_credit_validity_months),MIN([open],[aws_host]+IF(in_aws_bedrock_credit_eligible,[aws_ai],0)),0)", total("used"))
    g.row("left", "Amazon credits left", "[open]-[used]")
    g.row("out", "Month number once credits are gone (99 = not yet)", "IF(AND([in12]=1,[left]=0),[m],99)", "IF(MIN([out$])=99,0,MIN([out$]))", "0", total_name="aws_credits_runout_month")
    cost = {"plan": src("costs"), "today": "[plan]-[ai]+[ans]*cost_answer_base+[prem]*sonnet_attach_read",
            "mixed": "[plan]-[ai]+[ans]*cost_answer_mixed+[prem]*mixed_attach_read",
            "aws": "[plan]-[ai]-[host]+[aws_ai]+[aws_host]", "aws_cr": "[aws]-[used]"}
    for name, lab, k in SCEN:
        g.row(k, lab, cost[k], total(k), bold=True, total_name=f"scen_cost_y1_{name}")
    g.heading("First month each option stays profitable")
    for name, lab, k in SCEN:
        g.row(f"{k}_bad", f"Months of loss from here: {lab}", f"[{k}_bad+1]+IF([income]-[{k}]<0,1,0)", fmt="0")
        g.row(f"{k}_first", "Month number if none are left (99 = some left)", f"IF(AND([{k}_bad]=0,[in12]=1),[m],99)",
              f"IF(MIN([{k}_first$])=99,0,MIN([{k}_first$]))", "0", total_name=f"scen_breakeven_{name}")
    g.write()
    book.rows |= {("Scenario working", *k): r for k, r in g.at.items()}


def month_or_never(x):
    return f'IF({x}=0,"not within the forecast","Month "&{x}&" ("&INDEX(month_name,MAX(1,launch_pos+{x}-1))&")")'


def scenarios(book):
    ws = book["Scenarios"]
    title(ws, "Scenarios", "Cheaper ways to run the same app for the same users, then how much to spend on advertising.", 6, 18)
    widths(ws, 50, *[21] * 9)
    section(ws, 4, "Ways to run the app (same users, same prices, US dollars)", 6)
    header(ws, 5, ["", *[lab for _, lab, _ in SCEN]], 32)
    names = [n for n, *_ in SCEN]
    floor = {"replit_sonnet": "sonnet_floor_plus_m_hi", "mixed": "mixed_floor_plus_m_hi"}
    w, pl = "Scenario working", CASE[""][0]
    ads12 = f"SUMPRODUCT('{w}'!$D${book.rows[w, '', 'in12']}:$Q${book.rows[w, '', 'in12']}*'{pl}'!$D${book.rows[pl, 'base', 'ads']}:$Q${book.rows[pl, 'base', 'ads']})"
    rows = [
        ("Total cost in month 12, fixed costs and ads included", lambda c: f"INDEX('{w}'!$D${book.rows[w, '', SCEN[c - 2][2]]}:$Q${book.rows[w, '', SCEN[c - 2][2]]},MIN(14,launch_pos+11))", USD0, True, lambda c: f"scen_cost_m12_{names[c - 2]}"),
        ("Total cost, first 12 months", lambda c: f"scen_cost_y1_{names[c - 2]}", USD0, True, None),
        ("Total cost, first 12 months (SGD)", lambda c: f"scen_cost_y1_{names[c - 2]}*in_usd_sgd", SGD0, False, None),
        ("of which advertising", lambda c: ads12, USD0, False, None),
        ("Total cost without advertising, first 12 months", lambda c: f"scen_cost_y1_{names[c - 2]}-{ads12}", USD0, True, None),
        ("Saved compared with Sonnet serving the same users", lambda c: f"scen_cost_y1_replit_sonnet-scen_cost_y1_{names[c - 2]}", USD0, False, None),
        ("Lowest Plus price, higher-income countries", lambda c: floor.get(names[c - 2], "floor_plus_m_hi"), USD, False, None),
        ("First month that stays profitable", lambda c: month_or_never(f"scen_breakeven_{names[c - 2]}"), None, False, None),
        ("Month the Amazon credits run out", lambda c: month_or_never("aws_credits_runout_month") if names[c - 2] == "aws_credits" else None, None, False, None),
    ]
    r = rows_table(book, ws, 6, rows, range(2, 7))
    put(ws, f"A{r}", "What it takes", wrap=True)
    for c, t in zip("BCDEF", ["The code already asks for Haiku first. After publishing, check the logs: if Replit does not offer it, IQRA needs its own Anthropic account (about a day). Scholars should review Haiku's answers now.",
                              "Nothing: this is how IQRA ran before the switch to Haiku, and still the fallback.",
                              "The same as the plan, plus rules that send hard questions to Sonnet (about a week of work).",
                              '="Move the app and database to Amazon (several weeks). Vantward already had credits for another product, so ask Amazon first. The full amount is for selected companies; self-funded ones start at $"&in_aws_activate_self_funded_start_usd&"."',
                              "The same move, without help from credits."]):
        put(ws, f"{c}{r}", t, color=MUTED, wrap=True)
    ws.row_dimensions[r].height = 150
    r += 1
    note(ws, r, "Here every option serves the plan's users at the plan's prices. On the Dashboard each AI model has its own prices and countries, so its first profitable month can differ. "
         "The lowest price for Amazon assumes its Haiku price equals Anthropic's, as it does today. Work estimates are rough.", 6)
    r += 2
    section(ws, r, "How much to spend on advertising (14 months, including preparation)", 10)
    r += 1
    header(ws, r, ["", *[f"{SHORT[p]}, {n}" for p in CASE for _, n in LEVELS3]], 32)
    key = [(p, lvl) for p in CASE for lvl, _ in LEVELS3]
    nm = lambda k: (lambda c: f"{key[c - 2][0]}{k}_{key[c - 2][1]}")
    ads = lambda c: f"'{CASE[key[c - 2][0]][0]}'!B{book.rows[CASE[key[c - 2][0]][0], key[c - 2][1], 'ads']}"
    r = rows_table(book, ws, r + 1, [
        ("Advertising over the 14 months", ads, USD0, False, None),
        ("Cash needed at the lowest point (Push is still falling at the end of the forecast)", nm("peak_cash"), USD0, True, None),
        ("Cash needed at the lowest point (SGD)", lambda c: nm("peak_cash")(c) + "*in_usd_sgd", SGD0, False, None),
        ("First month that stays profitable", lambda c: month_or_never(nm("breakeven_month")(c)), None, False, None),
        ("Month all cash is paid back", lambda c: month_or_never(nm("cum_cash_positive_month")(c)), None, False, None),
        ("Income over the 14 months", nm("y1_revenue"), USD0, False, None),
        (f"Profit after tax, 14 months. {CONFIRM}", nm("y1_profit_after_tax"), USD0, True, None),
        (f"Profit after tax, 14 months (SGD). {CONFIRM}", lambda c: nm("y1_profit_after_tax")(c) + "*in_usd_sgd", SGD0, False, None)], range(2, 11))
    note(ws, r, "Lean: no ads. Base: ads only where they pay back, plus money set aside for a one-off test in month 3 (the Marketing plan names the countries worth testing, if any). Push: Base plus a fixed monthly ad budget from month 4 in the country closest to paying back, to show what forcing growth costs.", 10, 18)
    ws.freeze_panes = "B4"
