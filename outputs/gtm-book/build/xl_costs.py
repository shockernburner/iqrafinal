"""Sheets: Unit costs, Pricing, Countries."""
from openpyxl.formatting.rule import FormulaRule
from openpyxl.styles import Font
from openpyxl.utils import get_column_letter as L

from build.inputs import COUNTRIES, inputs_dict
from build.model_ref import BANDS, ISO, MONTHS, N, TIERS
from build.xl_kit import (CASE, GROUP, MONTH, MUTED, NUM, NUM1, NUM3, PCT, SHORT, TIER, USD, USD0, USD4, header, note,
                          put, section, title, widths)

NAMES3 = [n for _, n in CASE.values()]
MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


def unit_costs(book):
    ws = book["Unit costs"]
    title(ws, "Unit costs", "What one answer and one user cost IQRA. Change the yellow cells on Inputs, not here. "
          "All amounts are US dollars.", 5)
    widths(ws, 54, 19, 19, 19, 74)
    r = 4
    section(ws, r, "AI cost of one answer", 5)
    tokens = "(tok_fresh*{i}+tok_cached*{c}+tok_out*{o})/1000000+keyword_cost"
    rows = [
        ("New input tokens per answer", "tok_fresh", "(in_tokens_in_per_answer-in_tokens_cached_per_answer)*in_tokenizer_factor_5x", NUM, "Question, knowledge text and instructions, in the newer model's token count"),
        ("Re-used (cached) input tokens per answer", "tok_cached", "in_tokens_cached_per_answer*in_tokenizer_factor_5x", NUM, "Fixed instructions, read at a much lower price"),
        ("Output tokens per answer", "tok_out", "in_tokens_out_per_answer*in_tokenizer_factor_5x+in_tokens_thinking_per_answer", NUM, "The answer plus the model's short thinking"),
        ("Keyword search for non-English questions", "keyword_cost", "in_non_english_share*in_keyword_call_cost", "$0.000000", "Average over all answers"),
        ("Claude Sonnet (earlier), measured on IQRA", "cost_answer_base", "in_cost_per_answer_measured", USD4, "From IQRA's own usage logs"),
        ("Claude Sonnet, worked out from token prices", "cost_answer_sonnet55", tokens.format(i="in_anthropic_sonnet55_in", c="in_anthropic_sonnet55_cache_read", o="in_anthropic_sonnet55_out"), USD4, "A check on the measured cost; not used in the forecasts"),
        ("Claude Haiku", "cost_answer_haiku55", tokens.format(i="in_anthropic_haiku55_in", c="in_anthropic_haiku55_cache_read", o="in_anthropic_haiku55_out"), USD4, "The plan. Worked out from list prices: nothing has been measured on Haiku yet"),
        ("Mix of Haiku and Sonnet", "cost_answer_mixed", "in_haiku_share_mixed*cost_answer_haiku55+(1-in_haiku_share_mixed)*cost_answer_base", USD4, "Haiku for everyday questions, Sonnet for hard ones"),
        ("Claude Haiku bought through Amazon (AWS Bedrock)", "cost_answer_bedrock", tokens.format(i="in_bedrock_haiku55_in", c="(in_anthropic_haiku55_cache_read*in_bedrock_haiku55_in/in_anthropic_haiku55_in)", o="in_bedrock_haiku55_out"), USD4, "Worked out from Amazon's price list"),
        ("Hosting per answer", "hosting_per_answer", "in_hosting_active_seconds_per_answer*(in_hosting_instance_vcpu*in_replit_cu_per_vcpu_second+in_hosting_instance_ram_gib*in_replit_cu_per_gib_second)*in_replit_compute_unit_price_per_million/1000000+in_requests_per_answer*in_replit_request_price_per_million/1000000+in_data_per_answer_mb/1024*in_replit_egress_per_gib", USD4, "Server time, web requests and data sent"),
    ]
    for label, name, f, fmt, why in rows:
        r += 1
        put(ws, f"A{r}", label)
        put(ws, f"B{r}", "=" + f, fmt)
        for c in "CD":
            put(ws, f"{c}{r}", None)
        put(ws, f"E{r}", why, color=MUTED)
        book.name(name, ws, f"B{r}")

    r += 2
    section(ws, r, "Cost of one user per month", 5)
    r += 1
    header(ws, r, ["US dollars per month", *NAMES3, "How it is worked out"])
    p_in = {"": "in_anthropic_haiku55_in", "sonnet_": "in_anthropic_sonnet55_in",
            "mixed_": "in_haiku_share_mixed*in_anthropic_haiku55_in+(1-in_haiku_share_mixed)*in_anthropic_sonnet55_in"}
    ans = {"": "cost_answer_haiku55", "mixed_": "cost_answer_mixed", "sonnet_": "cost_answer_base"}
    per = "({p}cost_answer_case+hosting_per_answer)*in_days_per_month"
    rows = [
        ("AI cost per answer", "cost_answer_case", ans, USD4, "From the table above"),
        ("AI price for reading attachments (per million tokens)", "p_in_case", p_in, USD, "The model's input price"),
        ("Voice, per Premium subscriber", "voice_m", "in_voice_min_per_month_premium*(in_stt_vendor1_usd_per_min+in_tts_vendor2_usd_per_min)", USD, "Minutes x (speech to text + text to speech)"),
        ("Attachments read by the AI, per Premium subscriber", "attach_read", "in_attachments_per_month_premium*in_attachment_extra_input_tokens*in_tokenizer_factor_5x*{p}p_in_case/1000000", USD, "Attachments x extra tokens x price"),
        ("Attachment storage, per Premium subscriber", "attach_store", "in_attachments_per_month_premium*in_attachment_size_mb/1024*in_replit_object_storage_per_gib_month*in_attachment_retention_months", USD4, "Files kept for the months set on Inputs"),
        ("Free user", "cost_free_user_m", "in_q_per_day_free_active*" + per, USD, "Answers per day x days x cost per answer"),
        ("Plus subscriber", "cost_plus_sub_m", "in_q_per_day_plus*" + per, USD, "Answers per day x days x cost per answer"),
        ("Premium subscriber", "cost_premium_sub_m", "in_q_per_day_premium*" + per + "+{p}voice_m+{p}attach_read+{p}attach_store", USD, "The same, plus voice and attachments"),
        ("Plus subscriber who uses the full daily limit", "cost_plus_sub_at_cap_m", "in_fair_use_cap_per_day*" + per, USD, "The heaviest use: why the fair-use limit exists"),
    ]
    for label, name, f, fmt, why in rows:
        r += 1
        bold = label in ("Free user", "Plus subscriber", "Premium subscriber")
        put(ws, f"A{r}", label, bold=bold)
        for col, p in zip("BCD", CASE):
            put(ws, f"{col}{r}", "=" + (f[p] if isinstance(f, dict) else f.replace("{p}", p)), fmt, bold=bold)
            book.name(p + name, ws, f"{col}{r}")
        put(ws, f"E{r}", why, color=MUTED)

    r += 2
    section(ws, r, "Calendar and database storage", 5)
    r += 1
    header(ws, r, ["Month", "Month number (M1 = launch)", "Database size (GiB)", "Storage cost per month", "Note"])
    top = r + 1
    for i, m in enumerate(MONTHS):
        r += 1
        put(ws, f"A{r}", f"{MON[int(m[5:]) - 1]} {m[:4]}")
        put(ws, f"B{r}", f"=MATCH(G{r},month_code,0)-launch_pos+1", MONTH, align="right")
        put(ws, f"C{r}", "=in_storage_gib_now" if i == 0 else f"=C{r - 1}+IF(B{r}<=1,in_storage_growth_gb_month_initial,in_storage_growth_gb_month_steady)", NUM1)
        put(ws, f"D{r}", f"=in_replit_90d_storage/3+(C{r}-in_storage_gib_now)*in_replit_pg_storage_per_gib_month", USD)
        put(ws, f"E{r}", "Starts from the real Replit bill: the last 90 days divided by 3" if i == 0 else None, color=MUTED)
        put(ws, f"G{r}", m, color=MUTED, border=False)
    rng = {"month_name": "A", "month_no": "B", "storage_gib": "C", "storage_cost": "D", "month_code": "G"}
    for n, c in rng.items():
        book.name(n, ws, f"{c}{top}:{c}{top + N - 1}")
    book.name("storage_cost_m12", ws, f"D{top + N - 1}")
    put(ws, f"G{top - 1}", "Month code", color=MUTED, border=False)
    ws.column_dimensions["F"].width, ws.column_dimensions["G"].width = 3, 13
    r += 1
    put(ws, f"A{r}", "Position of the launch month in this list")
    put(ws, f"B{r}", "=MATCH(in_launch_month,month_code,0)", NUM)
    book.name("launch_pos", ws, f"B{r}")
    ws.freeze_panes = "B4"


def _tier_cols():
    return [(t, b, L(2 + i * 3 + j)) for i, t in enumerate(TIERS) for j, b in enumerate(BANDS)]


def pricing(book):
    ws = book["Pricing"]
    title(ws, "Pricing", "The lowest price covers the subscriber's running cost, their share of free users, store fees, VAT and "
          "the target margin. IQRA sells in a country group only if that price is at or below what people there would pay. "
          "All prices are US dollars and include VAT.", 7, 44)
    widths(ws, 52, *[17] * 6)
    cols = _tier_cols()
    heads = [f"{TIER[t]}: {GROUP[b].split()[0].lower()} countries" for t, b, _ in cols]
    header(ws, 4, ["", *heads], 44)
    r = 5
    section(ws, r, "Price list", 7)
    for p, (_, nm) in CASE.items():
        for per, lab in (("m", "per month"), ("y", "per year")):
            r += 1
            put(ws, f"A{r}", f"{nm}, {lab}", bold=per == "m")
            for t, b, c in cols:
                flag = f"{p}{'premium_' if t == 'premium' else ''}sellable_{b}"
                put(ws, f"{c}{r}", f'=IF({flag}=1,{p}price_{t}_{per}_{b},"not sold")', USD, bold=per == "m", align="right")
    r += 2
    section(ws, r, "Fees and buyers (same for every AI model)", 7)
    single = [
        ("Store commission", "fee_store", "MAX(in_apple_fee_small_business,in_google_fee_subscription)", PCT),
        ("All fees taken from the price before VAT", "fee_price", "1-(1-in_refund_rate)*((1-fee_store)*(1-in_sg_bank_fx_spread_pct)-in_revenuecat_fee_pct)", PCT),
        ("Months a new subscriber is expected to stay within the payback window", "payback_factor", "IF(in_monthly_churn>0,(1-(1-in_monthly_churn)^in_payback_months_target)/in_monthly_churn,in_payback_months_target)", "0.00"),
    ]
    for label, name, f, fmt in single:
        r += 1
        put(ws, f"A{r}", label, wrap=len(label) > 55)
        if len(label) > 55:
            ws.row_dimensions[r].height = 28
        put(ws, f"B{r}", "=" + f, fmt)
        for c in "CDEFG":
            put(ws, f"{c}{r}", None)
        book.name(name, ws, f"B{r}")
    band = [
        ("Muslim population of the group (millions)", "pop_total", 'SUMPRODUCT((ctry_band="{b}")*ctry_pop)', NUM1),
        ("VAT inside the price (population average)", "vat_band", 'IF(pop_total_{b}>0,SUMPRODUCT((ctry_band="{b}")*ctry_pop*ctry_vat)/pop_total_{b},0)', PCT),
        ("Share of installs that subscribe", "conv", "in_free_to_paid_conv*in_conv_mult_{b}", PCT),
    ]
    for label, name, f, fmt in band:
        r += 1
        put(ws, f"A{r}", label)
        for t, b, c in cols:
            put(ws, f"{c}{r}", "=" + (f.replace("{b}", b) if t == "plus" else f"{name}_{b}"), fmt)
            if t == "plus":
                book.name(f"{name}_{b}", ws, f"{c}{r}")

    for p, (_, nm) in CASE.items():
        r += 2
        section(ws, r, f"How the price is worked out, {SHORT[p]}", 7)
        r0 = r
        net = "{price}/(1+vat_band_{b})*(1-fee_price)"
        rows = [
            ("Running cost of the subscriber", None, "{p}cost_{t}_sub_m", USD),
            ("Free users each subscriber brings along", "free_load", "IF(conv_{b}>0,{p}cost_free_user_m*(1-conv_{b})/conv_{b}/(1-in_free_user_monthly_retention)*in_monthly_churn,0)", USD),
            ("Full cost per subscriber", "full_cost_{t}", "{c}%d+{c}%d" % (r0 + 1, r0 + 2), USD),
            ("Lowest price that covers costs and margin", "floor_{t}_m", "ROUND(CEILING(ROUND(({c}%d+IF(in_price_covers_free_users,{c}%d,0))/(1-in_target_margin)/((1-fee_price)/(1+vat_band_{b})),6)+0.01,1)-0.01,2)" % (r0 + 1, r0 + 2), USD),
            ("Highest price people there would pay", None, "in_price_ceiling_{t}_{b}", USD),
            ("Sold there? (1 = yes, 0 = no)", "{sell}", None, "0"),
            ("Price if set by cost instead of the market", None, "MIN(MAX({c}%d,ROUND(CEILING(ROUND({c}%d*in_price_mult_{b},6)+0.01,1)-0.01,2)),{c}%d)" % (r0 + 4, r0 + 4, r0 + 5), USD),
            ("Monthly price (grey = not sold, shows the lowest price)", "price_{t}_m", "IF({c}%d=0,{c}%d,IF(in_price_at_market,{c}%d,{c}%d))" % (r0 + 6, r0 + 4, r0 + 5, r0 + 7), USD),
            ("Yearly price", "price_{t}_y", "ROUND(CEILING(ROUND({c}%d*in_annual_months_charged,6)+0.01,1)-0.01,2)" % (r0 + 8), USD),
            ("Yearly plan discount against 12 monthly payments", None, "1-{c}%d/(12*{c}%d)" % (r0 + 9, r0 + 8), PCT),
            ("Profit margin, monthly plan", "margin_{t}_m", "1-{c}%d/(%s)" % (r0 + 3, net.replace("{price}", "{c}%d" % (r0 + 8))), PCT),
            ("Profit margin, yearly plan", "margin_{t}_y", "1-12*{c}%d/(%s)" % (r0 + 3, net.replace("{price}", "{c}%d" % (r0 + 9))), PCT),
            ("Share of subscribers who take Premium", "premium_share", "in_premium_share_of_subs*{c}%d" % (r0 + 6), PCT),
            ("Average monthly price, Plus and Premium", "avg_price", "(1-{p}premium_share_{b})*{p}price_plus_m_{b}+{p}premium_share_{b}*{p}price_premium_m_{b}", USD),
            ("Average full cost, Plus and Premium", "avg_cost", "(1-{p}premium_share_{b})*{p}full_cost_plus_{b}+{p}premium_share_{b}*{p}full_cost_premium_{b}", USD),
        ]
        for label, name, f, fmt in rows:
            r += 1
            bold = label.startswith(("Lowest", "Monthly price"))
            put(ws, f"A{r}", label, bold=bold)
            for t, b, c in cols:
                form = f
                if name == "{sell}":
                    ok = f"{c}{r0 + 4}<={c}{r0 + 5}"
                    form = f"IF({ok},1,0)" if t == "plus" else f"IF(AND({p}sellable_{b}=1,{ok}),1,0)"
                if (name, t) in (("premium_share", "plus"), ("avg_price", "premium"), ("avg_cost", "premium")):
                    put(ws, f"{c}{r}", None)
                    continue
                form = form.replace("{p}", p).replace("{t}", t).replace("{b}", b).replace("{c}", c)
                put(ws, f"{c}{r}", "=" + form, fmt, bold=bold)
                if name == "{sell}":
                    book.name(f"{p}{'premium_' if t == 'premium' else ''}sellable_{b}", ws, f"{c}{r}")
                elif name in ("free_load",) and t == "premium" or name is None:
                    pass
                else:
                    book.name(f"{p}{name.replace('{t}', t)}_{b}", ws, f"{c}{r}")
        ws.conditional_formatting.add(f"B{r0 + 7}:G{r0 + 15}", FormulaRule(formula=[f"B${r0 + 6}=0"], font=Font(color="FFA6A6A6")))
    ws.freeze_panes = "B5"


def countries(book):
    ws = book["Countries"]
    title(ws, "Countries", "Countries ranked by Muslim population, people online, purchasing power and cheap advertising. "
          "The weights are on Inputs. A country launches only if IQRA can sell there at a profit.", 9, 30)
    widths(ws, 24, 16, 18, 18, 18, 18, 18, 18, 18, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15)
    header(ws, 4, ["Country", "Rank", "Price group", "Score (0 to 1)", "Muslim population (millions)",
                   "Cost per install from ads", *[f"Launch, {SHORT[p]}" for p in CASE]], 46)
    base = 24  # header row of the working table
    first, last = base + 1, base + len(ISO)
    cols = ["Country", "Country code", "Price group code", "Score", "Rank", "Launch wave, Haiku plan", "Goes live in month, Haiku plan",
            "Launch wave, mix", "Goes live in month, mix", "Launch wave, Sonnet", "Goes live in month, Sonnet",
            "Muslim population (millions)", "People online", "Income per person (PPP)", "iPhone share", "Cost per install, Android",
            "Cost per install, iPhone", "Cost per install, blended", "VAT the store collects", "Country group sold? Haiku plan",
            "Country group sold? Mix", "Country group sold? Sonnet", "Main language"]
    for i in range(len(ISO)):
        r = 5 + i
        pos = f"MATCH(B{r},ctry_rank,0)"
        put(ws, f"A{r}", f"=INDEX(ctry_name,{pos})", bold=True)
        put(ws, f"B{r}", "=MIN(ctry_rank)" if i == 0 else f"=B{r - 1}+1", "0", align="center")
        put(ws, f"C{r}", f'=IF(INDEX(ctry_band,{pos})="hi","Higher-income",IF(INDEX(ctry_band,{pos})="mid","Middle-income","Lower-income"))')
        put(ws, f"D{r}", f"=INDEX(ctry_score,{pos})", "0.00")
        put(ws, f"E{r}", f"=INDEX(ctry_pop,{pos})", NUM1)
        put(ws, f"F{r}", f"=INDEX(ctry_cpi,{pos})", USD)
        for c, p in zip("GHI", CASE):
            w = f"INDEX({p}ctry_wave,{pos})"
            put(ws, f"{c}{r}", f'=IF({w}=0,"not launched","Wave "&{w}&" (M"&INDEX({p}ctry_live,{pos})&")")', align="center")
    section(ws, base - 1, "Working table (feeds the profit forecast)", len(cols))
    header(ws, base, cols, 46)
    rng = lambda c: f"${c}${first}:${c}${last}"
    langs = inputs_dict()
    for i, iso in enumerate(ISO):
        r = first + i
        put(ws, f"A{r}", COUNTRIES[iso])
        put(ws, f"B{r}", iso, align="center")
        put(ws, f"C{r}", f"=in_band_{iso}", align="center")
        put(ws, f"D{r}", f"=in_w_muslim_pop*L{r}/MAX({rng('L')})+in_w_smartphone*M{r}/MAX({rng('M')})+in_w_ppp*N{r}/MAX({rng('N')})+in_w_inv_cpi*MIN({rng('R')})/R{r}", NUM3)
        tie = f"+SUMPRODUCT((D${first}:D{r - 1}=D{r})*1)" if i else ""
        put(ws, f"E{r}", f"=1+SUMPRODUCT(({rng('D')}>D{r})*1){tie}", "0")
        for (w, live, sold), p in zip((("F", "G", "T"), ("H", "I", "U"), ("J", "K", "V")), CASE):
            order = f"1+SUMPRODUCT({rng(sold)}*({rng('E')}<E{r}))"
            put(ws, f"{w}{r}", f"=IF({sold}{r}=0,0,IF({order}<=in_wave_size,1,IF({order}<=2*in_wave_size,2,3)))", "0")
            put(ws, f"{live}{r}", f"=IF({w}{r}=0,0,IF({w}{r}=1,1,IF({w}{r}=2,in_wave2_start_month,in_wave3_start_month)))", "0")
            put(ws, f"{sold}{r}", f'=IF(C{r}="hi",{p}sellable_hi,IF(C{r}="mid",{p}sellable_mid,{p}sellable_low))', "0")
        for c, key, fmt in (("L", "muslim_pop_m", NUM1), ("M", "smartphone_pen", PCT), ("N", "gdp_ppp_pc", USD0),
                            ("O", "ios_share", PCT), ("P", "cpi_android", USD), ("Q", "cpi_ios", USD)):
            put(ws, f"{c}{r}", f"=in_{key}_{iso}", fmt)
        put(ws, f"R{r}", f"=O{r}*Q{r}+(1-O{r})*P{r}", USD)
        put(ws, f"W{r}", langs[f"primary_language_{iso}"])
        put(ws, f"S{r}", f"=IF(in_store_collects_vat_{iso},in_vat_rate_{iso},0)", PCT)
    for n, c in {"ctry_name": "A", "ctry_band": "C", "ctry_score": "D", "ctry_rank": "E", "ctry_wave": "F", "ctry_live": "G",
                 "mixed_ctry_wave": "H", "mixed_ctry_live": "I", "sonnet_ctry_wave": "J", "sonnet_ctry_live": "K",
                 "ctry_pop": "L", "ctry_ios": "O", "ctry_cpi": "R", "ctry_vat": "S", "waves": "F", "ctry_lang": "W"}.items():
        book.name(n, ws, f"{c}{first}:{c}{last}")
    book.name("country_scores", ws, f"B{first}:G{last}")
    note(ws, 21, "Wave 1 goes live at launch (M1); the later waves start in the months shown. "
         "The cost per install is an estimate that could be off by half either way.", 9, 18)
    r = last + 2
    for p in CASE:
        r = _ad_check(book, ws, r, p, first, last) + 2
    ws.freeze_panes = "B5"


def _ad_check(book, ws, r, p, first, last):
    """Do ads pay back in this country? Each country's own install cost, VAT and store mix."""
    section(ws, r, f"Do ads pay back? {SHORT[p]}", 15)
    r += 1
    header(ws, r, ["Country", "Launch wave", "An install from ads costs", "It may cost at most", "Verdict", "Pays back? (1 = yes)",
                   "Installs from ads a month", "Ad spend a month", "Order, best first", "Limit divided by cost",
                   "Average price there", "Average full cost there", "Installs that subscribe", "Fees taken from the price", "Countries to test in month 3 (so far)"], 46)
    top, end = r + 1, r + len(ISO)
    pick = lambda n, c: f'IF({c}="hi",{n}_hi,IF({c}="mid",{n}_mid,{n}_low))'
    rng = lambda c: f"${c}${top}:${c}${end}"
    for i in range(len(ISO)):
        r, src = top + i, first + i
        wave = f"IF(B{r}=1,in_ad_budget_wave1_usd_month,IF(B{r}=2,in_ad_budget_wave2_usd_month,in_ad_budget_wave3_usd_month))"
        tie = f"+SUMPRODUCT((J${top}:J{r - 1}=J{r})*1)" if i else ""
        fs = [("A", f"A{src}", None), ("B", f"INDEX({p}ctry_wave,{src - first + 1})", "0"), ("C", f"R{src}", USD),
              ("D", f"M{r}*(K{r}/(1+S{src})*(1-N{r})-L{r})*payback_factor", USD),
              ("E", f'IF(B{r}=0,"Not sold",IF(F{r}=1,"Run ads",IF(AND(D{r}>0,C{r}<=in_ad_test_max_ratio*D{r}),"Not yet: test first","No")))', None),
              ("F", f"IF(AND(B{r}>0,C{r}<=D{r}),1,0)", "0"),
              ("G", f"IF(F{r}=1,{wave}*L{src}/SUMPRODUCT({rng('F')}*({rng('B')}=B{r})*ctry_pop*ctry_cpi),0)", NUM),
              ("H", f"G{r}*C{r}", USD0), ("I", f"1+SUMPRODUCT(({rng('J')}>J{r})*1){tie}", "0"), ("J", f"D{r}/C{r}", "0.00"),
              ("K", pick(f"{p}avg_price", f"C{src}"), USD), ("L", pick(f"{p}avg_cost", f"C{src}"), USD),
              ("M", pick("conv", f"C{src}"), PCT),
              ("N", f"1-(1-in_refund_rate)*((1-O{src}*in_apple_fee_small_business-(1-O{src})*in_google_fee_subscription)*(1-in_sg_bank_fx_spread_pct)-in_revenuecat_fee_pct)", PCT),
              ("O", f'O{r - 1}&IF(AND(E{r}="Not yet: test first",INDEX({p}ctry_live,{i + 1})<=3),IF(O{r - 1}="","",", ")&A{r},"")' if i else
               f'IF(AND(E{r}="Not yet: test first",INDEX({p}ctry_live,1)<=3),A{r},"")', None)]
        for c, f, fmt in fs:
            put(ws, f"{c}{r}", "=" + f, fmt, align="center" if c in "BEFI" else None)
    for n, c in {"ad_limit": "D", "ad_verdict": "E", "ad_pass": "F", "ad_installs": "G", "ad_spend": "H", "ad_order": "I"}.items():
        book.name(p + n, ws, f"{c}{top}:{c}{end}")
    book.name(p + "ad_test_where", ws, f"O{end}")
    return end
