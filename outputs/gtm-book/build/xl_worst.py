"""Sheet: Worst case. One price in every country, every subscriber buying in the stores, Sonnet against Haiku."""
from build.model_ref import WC_FIXED, WC_MODELS, WC_PACKAGES
from build.xl_kit import CASE, CONFIRM, MUTED, NUM, PCT, USD, USD0, USD4, header, note, put, section, title, widths

SHEET = CASE[""][0]
MODEL = {"sonnet": "Sonnet", "haiku": "Haiku"}
PACKAGE = {"plus_m": "Plus, monthly", "plus_y": "Plus, yearly", "premium_m": "Premium, monthly", "premium_y": "Premium, yearly"}
PCOL = dict(zip(WC_PACKAGES, "BCDE"))     # one column per package, F = the planned mix
MCOL = dict(zip(WC_MODELS, "BC"))         # one column per model
NEVER_FMT = '#,##0;-#,##0;"Never"'
ROUNDUP = "ROUNDUP(ROUND({x},6),0)"
TO_99 = "CEILING(ROUND({x},6)+0.01,1)-0.01"
UNCONFIRMED = ("Not yet confirmed: that Apple and Google pay into an Airwallex account. The account name must match exactly. "
               "Check before launch, with a small test payout.")


def worst_case(book):
    ws = book["Worst case"]
    cell = lambda key, c="Q": f"'{SHEET}'!{c}{book.rows[SHEET, 'base', key]}"
    title(ws, "The worst case: one price everywhere, Sonnet or Haiku",
          "US dollars a month. Every subscriber pays the same price in every country, through Apple or Google. The stores take their "
          "highest share, VAT is the highest of the launch countries, and company tax is the full rate. Only the AI model changes.", 7, 44)
    widths(ws, 58, 17, 17, 17, 17, 17, 17)
    ws.merge_cells("A3:G3")
    put(ws, "A3", '=IF(wc_haiku_mix_subs=0,"With Haiku, no number of subscribers is enough.","With Haiku, "&wc_haiku_mix_subs&" paying subscribers '
        'make a month positive, in the planned mix of plans.")&IF(wc_sonnet_mix_subs=0," With Sonnet, every subscriber costs more than they '
        'bring in, so no number is enough."," With Sonnet, "&wc_sonnet_mix_subs&" are needed.")&" This is the worst case for fees, taxes and AI cost, not for demand. One price lifts '
        'the average payment, but in poorer countries fewer people will pay it than the planned local price."&" So treat the number as a minimum, not a '
        'forecast. Unlike the hardest case on Break-even, nobody is hired."', bold=True, wrap=True, border=False)

    # ---- the answer
    r = 5
    section(ws, r, "Paid subscribers needed for a positive month", 7)
    r += 1
    header(ws, r, ["Package", "Price", "With Sonnet", "With Haiku", "Price Sonnet would need", "Price Haiku would need"], 32)
    answer = {}
    for k in [*WC_PACKAGES, "mix"]:
        r += 1
        answer[k] = r
    r += 1
    api_row = r
    note(ws, r + 1, "Never means each subscriber costs more than they bring in. The price shown would only cover that "
         "subscriber's own costs; more are still needed for the fixed costs.", 7)
    r += 3

    # ---- one month at the example number of subscribers
    section(ws, r, '="One month with "&TEXT(in_wc_example_subs,"#,##0")&" paying subscribers, in the planned mix of plans"', 7)
    r += 1
    header(ws, r, ["US dollars", "With Sonnet", "With Haiku"], 20)
    example = {}
    for k, label, bold in (("pay", "What customers pay (yearly plans spread over 12 months)", False),
                           ("arrives", "Arrives in Airwallex, after VAT, the stores and refunds", True),
                           ("running", "Running costs: those that grow with subscribers, plus fixed costs", False),
                           ("profit", "Profit before tax", True), ("sg_tax", "Singapore company tax", False),
                           ("left", "Left in Airwallex", True), ("send", "Sending it to Bangladesh: fees and currency", False),
                           ("bd_tax", "Bangladesh tax on the dividend", False), ("bd", "Arrives in Bangladesh", True)):
        r += 1
        example[k] = r
        put(ws, f"A{r}", label, bold=bold)
    note(ws, r + 1, '="The profit left after Singapore tax is paid to the shareholders in Bangladesh as a dividend. Singapore takes no tax on it '
         'there. Bangladesh taxes it at up to "&ROUND(in_wc_bd_dividend_tax_pct*100,0)&"%. A loss shows as a negative number, with nothing sent. '
         f'{CONFIRM} and a Bangladeshi accountant."', 7, 44)
    note(ws, r + 2, '="Another way, which may cost less tax: pay the Bangladesh team fees or a salary before profit is taxed. Fees are '
         'deducted from the Singapore profit, and income from IT services is tax-free in Bangladesh until "&DAY(DATEVALUE(in_bd_ites_exemption_end_date))&" "&TEXT(DATEVALUE(in_bd_ites_exemption_end_date),"mmmm yyyy")&". '
         'Confirm with both accountants."', 7, 44)
    r += 4

    # ---- one subscriber, one month
    rows, shared = {}, {}
    for m in WC_MODELS:
        section(ws, r, f"One subscriber, one month: {MODEL[m]}", 7)
        r += 1
        header(ws, r, ["US dollars a month (yearly plans spread over 12 months)", *PACKAGE.values(), "The planned mix"], 32)
        for key, label, fmt, bold in (("price", "Price paid", USD, False), ("vat", "VAT or sales tax", USD, False),
                                      ("store", "Apple or Google's share", USD, False), ("refund", "Refunds", USD, False),
                                      ("arrives", "Arrives in Airwallex", USD, True),
                                      ("bank", "Airwallex: receiving and currency cost", USD, False),
                                      ("rcat", "RevenueCat, counted even below its free limit", USD, False),
                                      ("users", "AI, voice, uploads and server time for this subscriber", USD, False),
                                      ("free", "Free users this subscriber carries", USD, False),
                                      ("left", "Left to pay fixed costs", USD, True),
                                      ("subs", "Paid subscribers needed for a positive month", NEVER_FMT, True),
                                      ("price0", "Price at which one subscriber pays their own way", USD, False)):
            r += 1
            rows[m, key] = r
            put(ws, f"A{r}", label, bold=bold)
        r += 2

    section(ws, r, "Fixed costs a month", 7)
    r += 1
    header(ws, r, ["US dollars a month", "With Sonnet", "With Haiku"], 20)
    fixed = {}
    for k, label in (("team", "Free accounts for the team and scholars"), ("webnow", "Answers for today's web users"),
                     ("platform", "Replit plan and today's hosting"), ("db", "Database running time"), ("storage", "Database storage"),
                     ("credit", "Replit credits used"), ("resend", "Email service"), ("ads", "Monthly advertising"),
                     ("apple", "Apple developer account, one month's share"), ("gst", "Singapore GST that overseas suppliers add"),
                     ("admin", "Company filing, secretary and accounting"), ("people", "Paid scholar review and founder salary"),
                     ("plan", "Airwallex account"), ("inward", "Airwallex fees for the store payouts (estimate)"), ("fixed", "Total fixed costs")):
        r += 1
        fixed[k] = r
        put(ws, f"A{r}", label, bold=k == "fixed")
    note(ws, r + 1, "The planned case's costs in its last month, with each model's AI cost. Airwallex replaces the bank account. "
         "Nobody is hired.", 7)
    r += 3

    section(ws, r, "The API, per 1,000 answers", 7)
    r += 1
    header(ws, r, ["US dollars", "With Sonnet", "With Haiku"], 20)
    api = {}
    for k, label, fmt in (("price", "Price", USD), ("card", "Card fees (Stripe)", USD), ("cost", "AI and server time", USD),
                          ("left", "What is left", USD), ("customers", "API customers needed alone for a positive month", NEVER_FMT),
                          ("price0", "Price per 1,000 answers that would pay its own way", USD0)):
        r += 1
        api[k] = r
        put(ws, f"A{r}", label, bold=k in ("left", "customers"))
    note(ws, r + 1, '="Each API customer is counted at "&TEXT(in_api_answers_per_customer_month,"#,##0")&" answers a month, paying once a month."', 7)
    r += 3

    section(ws, r, "How the figures are worked out", 7)
    r += 1
    header(ws, r, ["", "With Sonnet", "With Haiku"], 20)
    work = {}
    for k, label, fmt in (("answer", "AI cost of one answer", USD4), ("plus", "One Plus subscriber's own use", USD),
                          ("premium", "One Premium subscriber's own use", USD), ("free_user", "One free user", USD4),
                          ("load", "Free users one subscriber carries, before GST", USD)):
        r += 1
        work[k] = r
        put(ws, f"A{r}", label)
    r += 1
    header(ws, r, ["The same for both models", "Value"], 20)
    for k, label, fmt in (("conv", "Installs that subscribe (the lower-income figure)", PCT),
                          ("gst", "Overseas bills, times (GST included when the input is TRUE)", "0.00"),
                          ("keep", "Share of a price kept after VAT, the stores, refunds and fees", PCT),
                          ("prem", "Planned mix in its last month: share on Premium", PCT),
                          ("year", "Planned mix in its last month: share on yearly plans", PCT),
                          *((f"mix_{k}", f"Planned mix: {PACKAGE[k]}", PCT) for k in WC_PACKAGES)):
        r += 1
        work[k] = r
        put(ws, f"A{r}", label)
        shared[k] = (r, fmt)
    note(ws, r + 1, "Sonnet's cost per answer is the higher of the measured one and the one worked out from its price list. "
         "Free users: new free installs per new subscriber, times how long a free user stays, times how often subscribers leave. "
         "Uploads are read at each model's own price. The planned mix takes the shares on Premium and on yearly plans as independent.", 7, 44)
    note(ws, r + 2, '="The fee per store payout, S$"&in_wc_airwallex_inward_fee_sgd&", is the dearer end of S$0 to S$25: Airwallex Singapore lists none. '
         'Check with Airwallex."', 7)
    r += 1
    note(ws, r + 2, UNCONFIRMED, 7)

    # ---- formulas: the working first, then everything that uses it
    W = lambda k, col="B": f"{col}{work[k]}"
    shared_f = {
        "conv": ("in_free_to_paid_conv*in_conv_mult_low", "wc_conv"),
        "gst": ("1+in_gst_rate*IF(in_wc_include_gst,1,0)", "wc_gst_factor"),
        "keep": ("(1-in_refund_rate)/(1+in_wc_vat)*((1-in_wc_store_fee)*(1-in_airwallex_receive_usd_sgd_global_account_fee_pct"
                 "-in_airwallex_fx_margin_usd_sgd_pct)-in_revenuecat_fee_pct)", None),
        "prem": (f"IF({cell('subs')}=0,0,{cell('prem')}/{cell('subs')})", None),
        "year": (f"IF({cell('subs')}=0,0,({cell('ann.hi')}+{cell('ann.mid')}+{cell('ann.low')})/{cell('subs')})", None),
        "mix_plus_m": (f"(1-{W('prem')})*(1-{W('year')})", "wc_mix_plus_m"), "mix_plus_y": (f"(1-{W('prem')})*{W('year')}", "wc_mix_plus_y"),
        "mix_premium_m": (f"{W('prem')}*(1-{W('year')})", "wc_mix_premium_m"), "mix_premium_y": (f"{W('prem')}*{W('year')}", "wc_mix_premium_y"),
    }
    for k, (f, name) in shared_f.items():
        rr, fmt = shared[k]
        put(ws, f"B{rr}", "=" + f, fmt, align="right")
        if name:
            book.name(name, ws, f"B{rr}")
    g = "wc_gst_factor"
    for m, col in MCOL.items():
        a = f"({col}{work['answer']}+hosting_per_answer)"
        p = "sonnet_" if m == "sonnet" else ""
        for k, f, fmt in (("answer", "MAX(in_cost_per_answer_measured,cost_answer_sonnet55)" if m == "sonnet" else "cost_answer_haiku55", USD4),
                          ("plus", f"in_q_per_day_plus*{a}*in_days_per_month", USD),
                          ("premium", f"in_q_per_day_premium*{a}*in_days_per_month+voice_m+{p}attach_read+attach_store", USD),
                          ("free_user", f"in_q_per_day_free_active*{a}*in_days_per_month", USD4),
                          ("load", f"IF(wc_conv>0,{col}{work['free_user']}*(1-wc_conv)/wc_conv/(1-in_free_user_monthly_retention)*in_monthly_churn,0)", USD)):
            put(ws, f"{col}{work[k]}", "=" + f, fmt, align="right")
        for k, name in (("answer", f"wc_answer_cost_{m}"), ("plus", f"wc_{m}_cost_plus"), ("premium", f"wc_{m}_cost_premium"),
                        ("free_user", f"wc_{m}_cost_free"), ("load", f"wc_{m}_free_load")):
            book.name(name, ws, f"{col}{work[k]}")

        # fixed costs
        overseas = ("team", "webnow", "platform", "db", "storage", "credit", "resend", "ads", "apple")
        fx = {"team": f"in_team_premium_accounts*{col}{work['premium']}", "webnow": f"in_replit_90d_answers/3*{a}",
              "platform": cell("platform"), "db": cell("db"), "storage": cell("storage"), "credit": cell("credit") + "+0",
              "resend": cell("resend"), "ads": f"{cell('ads')}-{cell('adtest')}", "apple": "in_apple_dev_usd_year/12",
              "gst": f"({g}-1)*SUM({col}{fixed['team']}:{col}{fixed['apple']})", "admin": cell("admin"), "people": cell("people"),
              "plan": "in_airwallex_plan_explore_monthly_fee_sgd/in_usd_sgd",
              "inward": "in_wc_store_payouts_month*in_wc_airwallex_inward_fee_sgd/in_usd_sgd",
              "fixed": f"SUM({col}{fixed['team']}:{col}{fixed['inward']})"}
        assert list(fx)[:len(overseas)] == list(overseas) and list(fx)[:-1] == WC_FIXED
        for k, f in fx.items():
            put(ws, f"{col}{fixed[k]}", "=" + f, USD, bold=k == "fixed", align="right")
            book.name(f"wc_{m}_fix_{k}" if k != "fixed" else f"wc_{m}_fixed", ws, f"{col}{fixed[k]}")
        F = f"wc_{m}_fixed"

        # one subscriber, one month
        R = lambda key, c: f"{c}{rows[m, key]}"
        for k, c in PCOL.items():
            months = 12 if k.endswith("_y") else 1
            tier = k.split("_")[0]
            if m == "sonnet":
                body = {"price": f"in_wc_price_{k}" + ("/12" if months == 12 else ""), "vat": f"{R('price', c)}*in_wc_vat/(1+in_wc_vat)",
                        "store": f"in_wc_store_fee*({R('price', c)}-{R('vat', c)})",
                        "refund": f"in_refund_rate*({R('price', c)}-{R('vat', c)}-{R('store', c)})",
                        "arrives": f"{R('price', c)}-{R('vat', c)}-{R('store', c)}-{R('refund', c)}",
                        "bank": f"{R('arrives', c)}*(in_airwallex_receive_usd_sgd_global_account_fee_pct+in_airwallex_fx_margin_usd_sgd_pct)",
                        "rcat": f"in_revenuecat_fee_pct*({R('price', c)}-{R('vat', c)})*(1-in_refund_rate)"}
            else:
                body = {key: f"wc_{k}_{key}" for key in ("price", "vat", "store", "refund", "arrives", "bank", "rcat")}
            body |= {"users": f"wc_{m}_cost_{tier}*{g}", "free": f"wc_{m}_free_load*{g}",
                     "left": f"{R('arrives', c)}-{R('bank', c)}-{R('rcat', c)}-{R('users', c)}-{R('free', c)}",
                     "subs": f"IF({R('left', c)}<=0,0,{ROUNDUP.format(x=f'{F}/{R('left', c)}')})",
                     "price0": f"IF({W('keep')}<=0,0,{TO_99.format(x=f'{months}*({R('users', c)}+{R('free', c)})/{W('keep')}')})"}
            for key, f in body.items():
                fmt = NEVER_FMT if key == "subs" else USD
                put(ws, f"{c}{rows[m, key]}", "=" + f, fmt, bold=key in ("arrives", "left", "subs"), align="right")
                if m == "sonnet" and key in ("price", "vat", "store", "refund", "arrives", "bank", "rcat"):
                    book.name(f"wc_{k}_{key}", ws, f"{c}{rows[m, key]}")
                elif key in ("users", "free", "left", "subs", "price0"):
                    book.name(f"wc_{m}_{k}_{key}", ws, f"{c}{rows[m, key]}")
        mix = "+".join(f"wc_mix_{k}*{{c}}{{r}}".replace("{c}", PCOL[k]) for k in WC_PACKAGES)
        for key in ("price", "vat", "store", "refund", "arrives", "bank", "rcat", "users", "free", "left"):
            put(ws, f"F{rows[m, key]}", "=" + mix.replace("{r}", str(rows[m, key])), USD, bold=key in ("arrives", "left"), align="right")
        put(ws, f"F{rows[m, 'subs']}", f"=IF(F{rows[m, 'left']}<=0,0,{ROUNDUP.format(x=f'{F}/F{rows[m, 'left']}')})", NEVER_FMT, bold=True, align="right")
        book.name(f"wc_{m}_mix_left", ws, f"F{rows[m, 'left']}")
        book.name(f"wc_{m}_mix_subs", ws, f"F{rows[m, 'subs']}")

        # the API
        once = "in_stripe_fee_fixed_usd*1000/in_api_answers_per_customer_month"
        pct = "(in_stripe_fee_pct+in_stripe_intl_card_extra_pct+in_stripe_fx_fee_pct)"
        A = lambda k: f"{col}{api[k]}"
        body = {"price": "in_wc_api_price_per_1k", "card": f"{A('price')}*{pct}+{once}" if m == "sonnet" else "wc_api_card",
                "cost": f"{a}*1000*{g}", "left": f"{A('price')}-{A('card')}-{A('cost')}",
                "customers": f"IF({A('left')}<=0,0,{ROUNDUP.format(x=f'{F}/({A('left')}*in_api_answers_per_customer_month/1000)')})",
                "price0": ROUNDUP.format(x=f"({A('cost')}+{once})/(1-{pct})")}
        for k, f in body.items():
            fmt = NEVER_FMT if k == "customers" else USD0 if k == "price0" else USD
            put(ws, f"{A(k)}", "=" + f, fmt, bold=k in ("left", "customers"), align="right")
            if k == "card" and m == "sonnet":
                book.name("wc_api_card", ws, A(k))
            elif k in ("cost", "left", "customers", "price0"):
                book.name(f"wc_{m}_api_{k}", ws, A(k))

        # one month at the example number
        mixed = lambda key: f"in_wc_example_subs*F{rows[m, key]}"
        E = lambda k: f"{col}{example[k]}"
        send = ("in_wc_bd_transfers_month*(in_airwallex_bdt_local_payout_fee_sgd/in_usd_sgd+in_wc_bd_bank_inward_fee_bdt/in_usd_bdt)")
        body = {"pay": mixed("price"), "arrives": mixed("arrives"),
                "running": f"in_wc_example_subs*(F{rows[m, 'bank']}+F{rows[m, 'rcat']}+F{rows[m, 'users']}+F{rows[m, 'free']})+{F}",
                "profit": f"{E('arrives')}-{E('running')}", "sg_tax": f"MAX(0,{E('profit')})*in_wc_cit_rate",
                "left": f"{E('profit')}-{E('sg_tax')}",
                "send": f"IF({E('left')}<=0,0,{E('left')}*in_airwallex_fx_margin_usd_bdt_pct+{send})",
                "bd_tax": f"IF({E('left')}<=0,0,MAX(0,{E('left')}-{E('send')})*in_wc_bd_dividend_tax_pct)",
                "bd": f"IF({E('left')}<=0,0,{E('left')}-{E('send')}-{E('bd_tax')})"}
        for k, f in body.items():
            put(ws, E(k), "=" + f, USD0, bold=k in ("arrives", "profit", "left", "bd"), align="right")
            book.name(f"wc_{m}_ex_{k}", ws, E(k))

    # ---- the answer table, from the working below it
    for k, rr in answer.items():
        put(ws, f"A{rr}", PACKAGE.get(k, "The planned mix of plans"), bold=k == "mix")
        put(ws, f"B{rr}", f"=in_wc_price_{k}" if k != "mix" else "=" + "+".join(f"wc_mix_{x}*wc_{x}_price" for x in WC_PACKAGES),
            USD, align="right")
        if k == "mix":
            book.name("wc_mix_price", ws, f"B{rr}")
        for m, c, c0 in (("sonnet", "C", "E"), ("haiku", "D", "F")):
            put(ws, f"{c}{rr}", f"=wc_{m}_{k}_subs", NEVER_FMT, bold=True, size=12, align="center")
            put(ws, f"{c0}{rr}", f'=IF(wc_{m}_{k}_subs=0,wc_{m}_{k}_price0,"")' if k != "mix" else '=""', USD, align="center")
    put(ws, f"A{answer['mix']}", "The planned mix of plans (price: the average a month)", bold=True)
    put(ws, f"A{api_row}", "API customers alone (price per 1,000 answers)")
    put(ws, f"B{api_row}", "=in_wc_api_price_per_1k", USD, align="right")
    for m, c, c0 in (("sonnet", "C", "E"), ("haiku", "D", "F")):
        put(ws, f"{c}{api_row}", f"=wc_{m}_api_customers", NEVER_FMT, bold=True, size=12, align="center")
        put(ws, f"{c0}{api_row}", f'=IF(wc_{m}_api_customers=0,wc_{m}_api_price0,"")', USD, align="center")
    ws.freeze_panes = "B4"
