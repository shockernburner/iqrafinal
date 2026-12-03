"""Sheets: Dashboard, Marketing plan."""
from openpyxl.chart import BarChart, LineChart, Reference, Series
from openpyxl.chart.data_source import AxDataSource, StrRef
from openpyxl.chart.label import DataLabelList
from openpyxl.chart.shapes import GraphicalProperties
from openpyxl.chart.text import RichText
from openpyxl.drawing.line import LineProperties
from openpyxl.drawing.text import CharacterProperties, Font as DFont, Paragraph, ParagraphProperties
from openpyxl.utils import get_column_letter as L

from build.model_ref import BANDS, ISO, N, TIERS
from build.xl_kit import (CASE, GROUP, MUTED, NUM, PCT, SGD, SGD0, TIER, USD, USD0, header, note, put, section,
                          title, widths)
from build.xl_money import month_or_never

COLORS = {"": "257DE0", "mixed_": "F47230", "sonnet_": "00B894"}  # validated colour-blind-safe set
WARN = "FF9C2B00"


def sold_where(p):
    """'Higher and middle income' etc. from the three flags."""
    h, m, l = (f"{p}sellable_{b}=1" for b in BANDS)
    return (f'IF(AND({h},{m},{l}),"All country groups",IF(AND({h},{m}),"Higher and middle income",'
            f'IF(AND({h},{l}),"Higher and lower income",IF(AND({m},{l}),"Middle and lower income",'
            f'IF({h},"Higher income only",IF({m},"Middle income only",IF({l},"Lower income only","Nowhere yet")))))))')


def _rich(size=900, bold=False, color="666666"):
    cp = CharacterProperties(sz=size, b=bold, solidFill=color, latin=DFont(typeface="Arial"))
    return cp


def _finish(chart, text, w, h):
    from openpyxl.chart.title import Title
    from openpyxl.chart.text import Text
    from openpyxl.drawing.text import RegularTextRun
    p = Paragraph(pPr=ParagraphProperties(defRPr=_rich(1100, True, "191919")), r=[RegularTextRun(rPr=_rich(1100, True, "191919"), t=text)])
    chart.title = Title(tx=Text(rich=RichText(p=[p])), overlay=False)
    chart.roundedCorners = False
    chart.width, chart.height = w, h
    for ax in (chart.x_axis, chart.y_axis):
        ax.delete = False
        ax.txPr = RichText(p=[Paragraph(pPr=ParagraphProperties(defRPr=_rich()), endParaRPr=_rich())])
    chart.y_axis.majorGridlines.spPr = GraphicalProperties(ln=LineProperties(solidFill="E7E7E7", w=6350))
    chart.x_axis.tickLblPos = "low"
    if chart.legend:
        chart.legend.position, chart.legend.overlay = "b", False


def _labels(chart, ref):
    """Text categories (openpyxl's set_categories would store them as numbers)."""
    for s in chart.series:
        s.cat = AxDataSource(strRef=StrRef(f=str(ref)))


def _lines(book, key, text):
    ch = LineChart()
    for p, (sheet, nm) in CASE.items():
        ws = book[sheet]
        r = book.rows[sheet, "base", key]
        s = Series(Reference(ws, min_col=4, max_col=3 + N, min_row=r), title=nm)
        s.graphicalProperties = GraphicalProperties(ln=LineProperties(solidFill=COLORS[p], w=25400))
        s.smooth, s.marker.symbol = False, "none"
        ch.series.append(s)
    uc = book["Unit costs"]
    (_, ref), = book.wb.defined_names["month_name"].destinations
    top, end = (int(x.split("$")[2]) for x in ref.split(":"))
    _labels(ch, Reference(uc, min_col=1, min_row=top, max_row=end))
    ch.y_axis.number_format = "$#,##0"
    _finish(ch, text, 15, 8.5)
    return ch


def dashboard(book):
    ws = book["Dashboard"]
    title(ws, "IQRA launch dashboard", "The plan runs on the Claude Haiku AI model. The other two are comparisons. US dollars, with Singapore "
          "dollars beside the main amounts. Change the yellow cells on Inputs and everything here follows.", 7)
    widths(ws, 47, *[17] * 6)
    ws.merge_cells("A3:G3")
    put(ws, "A3", "Before launch: scholars should review Haiku's answers, because so far they have only reviewed Sonnet's.", bold=True, color=WARN, border=False)
    header(ws, 4, ["Results with Base spending", *[None] * 6])
    cols = list(zip((2, 4, 6), CASE))
    for c, p in cols:
        ws.merge_cells(start_row=4, start_column=c, end_row=4, end_column=c + 1)
        ws.cell(4, c).value = CASE[p][1]
    rows = [
        ("Where IQRA can sell", sold_where, None, None),
        ("Cash needed until sales cover the costs", lambda p: f"{p}peak_cash_base", USD0, SGD0),
        ("First month that stays profitable", lambda p: month_or_never(f"{p}breakeven_month_base"), None, None),
        ("Month all the cash is paid back", lambda p: month_or_never(f"{p}cum_cash_positive_month_base"), None, None),
        ("Year-1 profit after tax (with preparation months)", lambda p: f"{p}y1_profit_after_tax_base", USD0, SGD0),
    ]
    r = 4
    for label, f, fmt, sgd in rows:
        r += 1
        put(ws, f"A{r}", label, bold=True)
        for c, p in cols:
            put(ws, f"{L(c)}{r}", "=" + f(p), fmt, bold=True, align="center")
            if sgd:
                put(ws, f"{L(c + 1)}{r}", f"={L(c)}{r}*in_usd_sgd", sgd, align="center")
            else:
                put(ws, f"{L(c + 1)}{r}", None)
                ws.merge_cells(start_row=r, start_column=c, end_row=r, end_column=c + 1)
    r += 1
    header(ws, r, ["Price per month, including VAT", *["List price", "Lowest price that pays"] * 3])
    for t in TIERS:
        for b in BANDS:
            r += 1
            put(ws, f"A{r}", f"{TIER[t]}, {GROUP[b].lower()}")
            for c, p in cols:
                flag = f"{p}{'premium_' if t == 'premium' else ''}sellable_{b}"
                put(ws, f"{L(c)}{r}", f'=IF({flag}=1,{p}price_{t}_m_{b},"not sold")', USD, bold=True, align="center")
                put(ws, f"{L(c + 1)}{r}", f"={p}floor_{t}_m_{b}", USD, color=MUTED, align="center")
    r += 1
    note(ws, r, "The lowest price covers running costs, fees and margin, not fixed costs. Not sold: the lowest price that pays is more than people there would pay. Paid back counts yearly plans paid in advance. "
         "Haiku's running cost is worked out from list prices, not measured yet.", 7)
    r += 1
    put(ws, f"A{r}", "Input checks")
    put(ws, f"B{r}", '=IF(checks_open=0,"All fine",checks_open&" to look at: see Sources & checks")', bold=True)

    r += 2
    section(ws, r, "Where one Plus subscriber's monthly payment goes (the plan, higher-income countries)", 7)
    r += 1
    header(ws, r, ["", "USD", "SGD", "Share"], 18)
    top = r + 1
    for lab, n in [("The subscriber pays", "wf_gross"), ("VAT", "wf_vat"), ("Apple or Google commission", "wf_store_fee"),
                   ("Running cost, free users and other fees", "wf_cost"), ("Singapore company tax (full rate)", "wf_tax"), ("Profit", "wf_profit")]:
        r += 1
        bold = n in ("wf_gross", "wf_profit")
        put(ws, f"A{r}", lab, bold=bold)
        put(ws, f"B{r}", "=" + WF[n], USD, bold=bold)
        put(ws, f"C{r}", f"=B{r}*in_usd_sgd", SGD)
        put(ws, f"D{r}", f"=B{r}/B{top}", PCT)
        book.name(n, ws, f"B{r}")
    note(ws, r + 1, "Before fixed costs such as hosting, accounting and advertising.", 4, 18)

    bar = BarChart()
    bar.type, bar.gapWidth, bar.legend = "bar", 60, None
    s = Series(Reference(ws, min_col=2, min_row=top + 1, max_row=top + 5), title="USD")
    s.graphicalProperties = GraphicalProperties(solidFill=COLORS[""])
    s.dLbls = DataLabelList(showVal=True, showSerName=False, showCatName=False, showLegendKey=False, showPercent=False, numFmt="$0.00")
    bar.series.append(s)
    _labels(bar, Reference(ws, min_col=1, min_row=top + 1, max_row=top + 5))
    _finish(bar, "One Plus payment, split (USD)", 15, 8.5)
    bar.x_axis.scaling.orientation = "maxMin"
    bar.y_axis.delete, bar.y_axis.majorGridlines = True, None
    r += 3
    ws.add_chart(_lines(book, "profit", "Profit before tax each month (USD)"), f"A{r}")
    ws.add_chart(_lines(book, "cum", "Cash position since the start (USD)"), f"D{r}")
    ws.add_chart(bar, f"A{r + 18}")
    ws.freeze_panes = "B5"


_EX = "price_plus_m_hi/(1+vat_band_hi)"
_PRE = f"({_EX}*(1-fee_price)-full_cost_plus_hi)"
WF = {"wf_gross": "price_plus_m_hi", "wf_vat": f"price_plus_m_hi-{_EX}", "wf_store_fee": f"{_EX}*fee_store",
      "wf_cost": f"full_cost_plus_hi+{_EX}*(fee_price-fee_store)", "wf_tax": f"MAX(0,{_PRE})*in_cit_rate",
      "wf_profit": f"{_PRE}-MAX(0,{_PRE})*in_cit_rate"}


def marketing(book):
    ws = book["Marketing plan"]
    title(ws, "Marketing plan", "Launch at Ramadan, lead with free channels, and buy ads only where a new subscriber pays the ad back in time.", 6)
    widths(ws, 44, 24, 24, 24, 24, 62)
    sheet = CASE[""][0]
    cell = lambda k, lvl="base", s=sheet: f"INDEX('{s}'!$D${book.rows.get((s, lvl, k)) or book.rows[s, '', k]}:$Q${book.rows.get((s, lvl, k)) or book.rows[s, '', k]},MIN(14,launch_pos+11))"
    ads = {p: f"'{CASE[p][0]}'!B{book.rows[CASE[p][0], 'base', 'ads']}" for p in CASE}

    r = 4
    section(ws, r, "Should IQRA buy ads?", 6)
    for p in CASE:
        r += 1
        put(ws, f"A{r}", CASE[p][1], bold=True)
        ws.merge_cells(start_row=r, start_column=2, end_row=r, end_column=6)
        put(ws, f"B{r}", f'=IF({ads[p]}=0,"No paid ads: in no country group does a new subscriber pay the ad back within "&in_payback_months_target&" months. Use the free channels below.",'
            f'"Yes, but only where the table below says so. Everywhere else, use the free channels.")', wrap=True)
    r += 2
    header(ws, r, ["The plan, month 12, Base spending", "An install from ads costs", "It may cost at most", "Buy ads?", "Ad budget per month", "Why"])
    for b in BANDS:
        r += 1
        put(ws, f"A{r}", GROUP[b])
        put(ws, f"B{r}", "=" + cell(f"cpi.{b}", ""), USD, align="center")
        put(ws, f"C{r}", "=" + cell(f"maxcpi.{b}", ""), USD, align="center")
        put(ws, f"D{r}", f'=IF(E{r}>0,"Yes","No paid ads")', bold=True, align="center")
        put(ws, f"E{r}", "=" + cell(f"spend.{b}"), USD0, align="center")
        put(ws, f"F{r}", f'=IF(sellable_{b}=0,"Not sold there",IF(E{r}>0,"Pays back in time, with only "&ROUND((C{r}/B{r}-1)*100,0)&"% to spare","Ads cost more than a new subscriber brings in"))', color=MUTED)
    r += 1
    note(ws, r, "Ad prices by country are estimates that could be off by half, so a thin margin can vanish. Start with a small test and stop if an install costs more than the limit.", 6, 18)

    r += 2
    section(ws, r, "Free channels first: where the free installs should come from", 6)
    r += 1
    header(ws, r, ["Channel", "Target share", "Installs per month", "", "", "What to do"], 18)
    for lab, k, how in [
        ("App-store search", "store_search", "Title, keywords, screenshots and reviews in English, Bengali and Arabic"),
        ("Scholars and mosques", "scholars", "Scholars share IQRA after talks; posters with a code to scan"),
        ("Short videos", "short_video", "One question, one sourced answer, under a minute, every day in Ramadan"),
        ("Friends inviting friends", "referrals", "A share button under every answer"),
    ]:
        r += 1
        put(ws, f"A{r}", lab, bold=True)
        put(ws, f"B{r}", f"=in_free_share_{k}", PCT, align="center")
        put(ws, f"C{r}", f"=B{r}*{cell('organic.hi', '')}+B{r}*{cell('organic.mid', '')}+B{r}*{cell('organic.low', '')}", NUM, align="center")
        for c in "DE":
            put(ws, f"{c}{r}", None)
        put(ws, f"F{r}", how, color=MUTED, wrap=True)

    r += 2
    section(ws, r, "How to split any ad budget (the plan)", 6)
    r += 1
    header(ws, r, ["Channel", "Share", "Budget over the forecast", "Budget in SGD", "", "Use it for"], 18)
    for lab, k, how in [
        ("Facebook and Instagram", "meta", "Muslim communities by interest and language"), ("Google app ads", "google_app", "Android users across search, the Play store and YouTube"),
        ("TikTok", "tiktok", "Boost the short videos that already do well"), ("YouTube", "youtube", "Beside Islamic lectures"),
        ("Apple Search Ads", "apple_search", "People searching for Islamic apps"),
    ]:
        r += 1
        put(ws, f"A{r}", lab)
        put(ws, f"B{r}", f"=in_ad_share_{k}", PCT, align="center")
        put(ws, f"C{r}", f'=IF({ads[""]}=0,"no ad budget",B{r}*{ads[""]})', USD0, align="center")
        put(ws, f"D{r}", f'=IF({ads[""]}=0,"no ad budget",C{r}*in_usd_sgd)', SGD0, align="center")
        put(ws, f"E{r}", None)
        put(ws, f"F{r}", how, color=MUTED, wrap=True)

    r += 2
    section(ws, r, "Launch waves by country", 6)
    r += 1
    header(ws, r, ["Country (best first)", *[CASE[p][1] for p in CASE], "Price group", "Main language"])
    for i in range(len(ISO)):
        r += 1
        put(ws, f"A{r}", f"=Countries!A{5 + i}", bold=True)
        for c, src in zip("BCDE", "GHIC"):
            put(ws, f"{c}{r}", f"=Countries!{src}{5 + i}", align="center")
        put(ws, f"F{r}", f"=INDEX(ctry_lang,MATCH(Countries!B{5 + i},ctry_rank,0))", color=MUTED)

    r += 1
    note(ws, r, "IQRA answers in English, Bengali and Arabic today. Countries with another main language will grow more slowly until IQRA speaks it.", 6)

    r += 2
    section(ws, r, "Campaign calendar 2027 (moon sighting can move a date by a day)", 6)
    r += 1
    header(ws, r, ["Moment", "Starts", "Ends", "", "", "Campaign"], 18)
    for lab, a, b, how in [
        ("Before launch", "INDEX(month_name,1)", "INDEX(month_name,MAX(1,launch_pos-1))", "Scholars review Haiku's answers; store pages ready; early access for mosques"),
        ("Ramadan: launch campaign", "in_ramadan_2027_start", "in_ramadan_2027_end", "A question a day for fasting, prayer and zakat; scholars' short videos"),
        ("Eid al-Fitr", "in_eid_al_fitr_2027", None, "Offer the yearly plan to everyone who used IQRA in Ramadan"),
        ("Dhul Hijjah and Eid al-Adha", "in_eid_al_adha_2027", None, "Hajj and sacrifice questions; start about ten days before Eid"),
        ("Islamic New Year", "in_islamic_new_year_2027", None, "Learn-something-new goals; ask happy users for a store review"),
    ]:
        r += 1
        put(ws, f"A{r}", lab, bold=True)
        put(ws, f"B{r}", "=" + a, align="center")
        put(ws, f"C{r}", "=" + b if b else None, align="center")
        for c in "DE":
            put(ws, f"{c}{r}", None)
        put(ws, f"F{r}", how, color=MUTED, wrap=True)

    r += 2
    section(ws, r, "Numbers to watch (the plan)", 6)
    r += 1
    header(ws, r, ["Measure", "Target", "", "", "", "If it misses"], 18)
    for lab, f, fmt, how in [
        ("New installs per month, month 12", cell("inst"), NUM, "Work on store search and scholars first"),
        ("Paying subscribers, month 12", cell("subs"), NUM, "Check the price and the free limit"),
        ("Installs that subscribe, higher-income", "conv_hi", PCT, "Improve the moment the free messages run out"),
        ("Installs that subscribe, middle-income", "conv_mid", PCT, "Test a lower price"),
        ("Installs that subscribe, lower-income", "conv_low", PCT, "Test a lower price"),
        ("Monthly-plan subscribers who cancel each month", "in_monthly_plan_churn", PCT, "Ask why, and promote the yearly plan"),
        ("Months for an ad to pay back, at most", "in_payback_months_target", "0", "Stop that ad"),
    ]:
        r += 1
        put(ws, f"A{r}", lab)
        put(ws, f"B{r}", "=" + f, fmt, bold=True, align="center")
        for c in "CDE":
            put(ws, f"{c}{r}", None)
        put(ws, f"F{r}", how, color=MUTED)
    ws.freeze_panes = "B4"
