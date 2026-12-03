"""The 'What has to be true' table: a snapshot from compute() at build time (Ruling 31)."""
from datetime import date

from build.inputs import inputs_dict
from build.model_ref import compute_case
from build.xl_kit import MUTED, NUM, PCT, USD0, header, put, section

CONVERSIONS = [0.021, 0.035, 0.05]
INSTALLS = [1500, 3000, 5000]


NO_ADS = {f"ad_budget_wave{w}_usd_month": 0 for w in (1, 2, 3)}  # Ruling 33: rows differ only by conversion and installs


def plan(**changes):
    o = compute_case(inputs_dict() | NO_ADS | changes, "haiku")
    return o["y1_profit_after_tax_base"], o["breakeven_month_base"]


def breakeven_installs(limit=100_000):
    """Fewest free installs a month (to the next 100) that bring the plan's profit after tax to zero or more."""
    return next((n for n in range(100, limit, 100) if plan(organic_installs_month=n)[0] >= 0), 0)


def whatif_table(book, ws, r):
    """Numbers live here because this sheet may hold fixed values; the Dashboard links to them."""
    section(ws, r, "What has to be true (snapshot for the Dashboard)", 7)
    put(ws, f"A{r + 1}", "Worked out on this day, with that day's inputs and no monthly ad budget. It does not follow the yellow cells.", wrap=True)
    put(ws, f"B{r + 1}", f"{date.today():%-d %B %Y}", align="left", color=MUTED)
    book.name("what_date", ws, f"B{r + 1}")
    r += 2
    header(ws, r, ["Installs that subscribe, higher-income countries", "Free installs a month", "Profit after tax, 14 months", "First month that stays profitable (0 = none)"])
    for i, conv in enumerate(CONVERSIONS):
        for j, inst in enumerate(INSTALLS):
            r += 1
            profit, month = plan(free_to_paid_conv=conv, organic_installs_month=inst)
            for c, v, fmt, n in (("A", conv, PCT, "conv"), ("B", inst, NUM, "inst"), ("C", profit, USD0, "profit"), ("D", month, "0", "month")):
                put(ws, f"{c}{r}", v, fmt, align="left", color=MUTED)
                book.name(f"what_{n}_{i}_{j}", ws, f"{c}{r}")
    r += 1
    put(ws, f"A{r}", "Free installs a month for the 14-month forecast to break even")
    put(ws, f"B{r}", breakeven_installs(), NUM, align="left", color=MUTED)
    book.name("what_breakeven_installs", ws, f"B{r}")
    return r
