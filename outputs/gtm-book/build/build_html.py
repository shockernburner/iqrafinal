"""Build the one-page view from values.json:  .venv/bin/python -m build.build_html

The template writes {{name|kind}} for a figure and <!--@name--> for a part drawn below. The parts use {{name|kind}} too.
"""
import base64
import io
from datetime import date, timedelta
from html import escape
from pathlib import Path

from PIL import Image

from build.claims import require_claims
from build.export_values import ROOT, load_values, render
from build.tables import breakeven_cases, calendar, show

TEMPLATE = Path(__file__).with_name("onepager_template.html")
LOGO = ROOT.parent.parent / "artifacts/iqra-assistant/src/assets/logo.png"
INCOME = {"hi": "Higher", "mid": "Middle", "low": "Lower"}


def fig(name, kind):
    return f"{{{{{name}|{kind}}}}}"


def bar(*parts, height=18):
    """Bars on one line, each (class, start, end) as shares of the width. A bar that starts at zero is square there."""
    rects = "".join(f'<rect class="{c}" x="{a:.2%}" width="{b - a:.2%}" height="{height}" rx="4"/>'
                    + (f'<rect class="{c}" width="{min(0.02, b):.2%}" height="{height}"/>' if a == 0 else "") for c, a, b in parts)
    return f'<svg aria-hidden="true" height="{height}">{rects}</svg>'


def rows(items):
    return '<div class="rows">' + "".join(
        f'<div class="row{" total" if strong else ""}"><span>{label}</span>{svg}<b>{value}</b></div>' for label, svg, value, strong in items) + "</div>"


# -------------------------------------------------------------------------------------------------- parts

def logo(v):
    """The open book from IQRA's logo, without the words under it."""
    with Image.open(LOGO) as im:
        mark = im.convert("RGBA").crop((78, 32, 442, 332)).resize((146, 120), Image.LANCZOS)
    out = io.BytesIO()
    mark.save(out, "PNG", optimize=True)
    return f'<img alt="IQRA" src="data:image/png;base64,{base64.b64encode(out.getvalue()).decode()}">'


def gauge(v):
    return bar(("track", 0, 1), ("keep", 0, v["in_organic_installs_month"] / v["what_breakeven_installs"]), height=20)


def subscribers(v):
    cases = breakeven_cases(v)
    most = max(v[f"be_subs_{c}"] for c, _ in cases)
    return rows((f'{name}<br><small>{fig(f"be_fixed_{c}", "usd0")} fixed costs, {fig(f"be_left_{c}", "usd")} left per subscriber</small>',
                 bar(("keep" if c == "normal" else "out" if c == "worst" else "rest", 0, v[f"be_subs_{c}"] / most)), fig(f"be_subs_{c}", "int"), c in ("normal", "worst"))
                for c, name in cases)


def price_table(tier):
    body = "".join(f'<tr><th scope="row">{name} income</th><td class="n">{fig(f"price_{tier}_m_{b}", "usd")}</td><td class="n">{fig(f"price_{tier}_y_{b}", "usd")}</td></tr>'
                   for b, name in INCOME.items())
    return f'<table><thead><tr><th>Countries</th><th class="n">Month</th><th class="n">Year</th></tr></thead><tbody>{body}</tbody></table>'


def payment(v):
    out, level = [("The subscriber pays", bar(("keep", 0, 1)), fig("wf_gross", "usd"), True)], v["wf_gross"]
    for label, rate, name in (
            ("VAT (sales tax)", f'{fig("vat_band_hi", "pct0")} on average, added to the price before tax', "wf_vat"),
            ("Apple or Google", f'{fig("fee_store", "pct")} of {fig("wf_net_price", "usd")}, the price before sales tax', "wf_store_fee"),
            ("Running costs", "AI, hosting, free users, refunds and small fees", "wf_cost"),
            ("Company tax", f'{fig("in_cit_rate", "pct")} of {fig("wf_before_tax", "usd")}, the profit on this payment, not of the price', "wf_tax")):
        out.append((f"{label}<br><small>{rate}</small>", bar(("out", (level - v[name]) / v["wf_gross"], level / v["wf_gross"])), fig(name, "usd"), False))
        level -= v[name]
    return rows([*out, ("Left for fixed costs and profit", bar(("keep", 0, level / v["wf_gross"])), fig("wf_profit", "usd"), True)])


MARKS = ('<circle class="keep mark" cx="{x}" cy="{y}" r="6"/>', '<path class="rest mark" d="M{x} {y}m0-7l7 7l-7 7l-7-7z"/>',
         '<path class="rest mark" d="M{x} {y}m-6-6h12v12h-12z"/>')


def curve(v, width, height, css):
    """Profit by free installs, one line for each share of installs that subscribes, drawn at its real size."""
    xs, even = [v[f"what_inst_0_{j}"] for j in range(3)], v["what_breakeven_installs"]
    profits = [[v[f"what_profit_{i}_{j}"] for j in range(3)] for i in range(3)]
    lo, hi = min(map(min, profits)), max(map(max, profits))
    left, right, top, bottom = 10, 96 if css == "narrow" else 150, 14, 74
    px = lambda x: round(left + (x - xs[0]) / (xs[-1] - xs[0]) * (width - left - right), 1)
    py = lambda y: round(top + (hi - y) / (hi - lo) * (height - top - bottom), 1)
    floor = height - bottom + 26
    out = [f'<path class="grid" d="M{px(x)} {top}V{floor}"/><text class="quiet" x="{px(x)}" y="{floor + 18}" text-anchor="{"start" if j == 0 else "middle"}">{fig(f"what_inst_0_{j}", "int")}</text>'
           for j, x in enumerate(xs)]
    out += [f'<text class="quiet" x="{left}" y="{floor + 38}">Free installs a month</text>', f'<path class="zero" d="M{left} {py(0)}H{width}"/>',
            f'<text class="quiet" x="{width}" y="{py(0) - 12}" text-anchor="end">Profit above</text>']
    for i in (2, 1, 0):
        points = [(px(x), py(y)) for x, y in zip(xs, profits[i])]
        line = points + ([(px(even), py(0))] if i == 0 and even > xs[-1] else [])
        out.append(f'<path class="curve{" plan" if i == 0 else ""}" d="M' + "L".join(f"{a} {b}" for a, b in line) + '"/>')
        for j, (a, b) in enumerate(points):
            out.append(MARKS[i].format(x=a, y=b) + f'<circle class="hit" cx="{a}" cy="{b}" r="14"><title>{fig(f"what_inst_0_{j}", "int")} installs a month, '
                       f'{fig(f"what_conv_{i}_0", "pct")} subscribe: {fig(f"what_profit_{i}_{j}", "usd0")}</title></circle>')
        if i:
            a, b = points[-1]
            out.append(f'<text x="{a + 14}" y="{b + 5}">{fig(f"what_conv_{i}_0", "pct")}: {fig(f"what_profit_{i}_2", "usd0")}</text>')
    a, b = px(xs[0]), py(profits[0][0])
    out.append(f'<text class="strong" x="{a + 12}" y="{b + 20}">The plan: {fig("what_profit_0_0", "usd0")}</text>')
    out.append(f'<circle class="keep mark" cx="{px(even)}" cy="{py(0)}" r="6"/><text class="strong" x="{width}" y="{py(0) + 26}" text-anchor="end">{fig("what_breakeven_installs", "int")} breaks even</text>')
    label = (f'Line chart of profit over the forecast. At {fig("what_conv_0_0", "pct")} subscribing, the loss of {fig("loss_base", "usd0")} at {fig("what_inst_0_0", "int")} '
             f'free installs a month reaches break-even at about {fig("what_breakeven_installs", "int")}. The table has every figure.')
    return f'<svg class="{css}" viewBox="0 0 {width} {height}" role="img" aria-label="{label}">{"".join(out)}</svg>'


def breakeven(v):
    key = "".join(f'<li><svg aria-hidden="true" viewBox="0 0 16 16">{MARKS[i].format(x=8, y=8)}</svg>{fig(f"what_conv_{i}_0", "pct")} subscribe{" (the plan)" if i == 0 else ""}</li>'
                  for i in range(3))
    head = "".join(f'<th class="n">{fig(f"what_conv_{i}_0", "pct")}</th>' for i in range(3))
    body = "".join(f'<tr><th scope="row">{fig(f"what_inst_0_{j}", "int")}</th>' + "".join(f'<td class="n">{fig(f"what_profit_{i}_{j}", "usd0")}</td>' for i in range(3)) + "</tr>"
                   for j in range(3))
    return (f'<ul class="key">{key}</ul><div class="two"><div>{curve(v, 680, 400, "wide")}{curve(v, 343, 340, "narrow")}</div>'
            f'<table><caption>Profit or loss, by the share who subscribe</caption><thead><tr><th>Free installs a month</th>{head}</tr></thead><tbody>{body}</tbody></table></div>')


def waves(v):
    price = {name: b for b, name in INCOME.items()}
    out = []
    for w in (1, 2, 3):
        body = "".join(f'<tr><th scope="row">{escape(name)}</th><td class="n">{show(pop, "num" if pop < 10 else "int")}</td><td class="n">{fig(f"price_plus_m_{price[group]}", "usd")}</td></tr>'
                       for _, name, wave, group, pop, *_ in v["tbl_countries"] if wave == w)
        out.append(f'<div><h3>Wave {w}</h3><p>From {fig(f"wave{w}_when", "text")}</p><table><thead><tr><th>Country</th><th class="n">Muslims, millions</th>'
                   f'<th class="n">Plus, a month</th></tr></thead><tbody>{body}</tbody></table></div>')
    return f'<div class="waves">{"".join(out)}</div>'


def ai(v):
    ways = (("The plan: Haiku", "haiku"), ("Sonnet, as before", "replit_sonnet"), ("A mix of Haiku and Sonnet", "mixed"),
            ("Haiku on Amazon, with the most credits", "aws_credits"), ("Haiku on Amazon, no credits", "aws_nocredits"))
    most = max(v[f"scen_cost_y1_{k}"] for _, k in ways)
    return rows((label, bar(("keep" if k == "haiku" else "rest", 0, v[f"scen_cost_y1_{k}"] / most)), fig(f"scen_cost_y1_{k}", "usd0"), k == "haiku") for label, k in ways)


def timeline(v):
    """Campaigns from the workbook's calendar, with the ad test and the launch waves, on one line of months."""
    month = lambda shown: next(c for c in v["month_code"] if show(c, "date") == shown)
    first = date.fromisoformat(v["month_code"][0] + "-01")
    whole = lambda code: (date.fromisoformat(code + "-01"), (date.fromisoformat(code + "-01") + timedelta(31)).replace(day=1))
    items = []
    for (_, when, what), (name, a, b, _) in zip(calendar(v)[1], v["tbl_calendar"]):
        if a[4:5] == "-":
            start, end = date.fromisoformat(a), date.fromisoformat(b or a) + timedelta(1)
        else:
            codes = [v["month_code"][v["month_name"].index(x)] for x in (a, b or a)]
            start, end = whole(codes[0])[0], whole(codes[1])[1]
        items.append((start, end, name, when, what))
    for w in (1, 2, 3):
        items.append((*whole(month(v[f"wave{w}_when"])), f"Wave {w} opens", fig(f"wave{w}_when", "text"), f"On sale in {fig(f'wave{w}_countries', 'text')}"))
    items.append((*whole(month(v["ad_test_when"])), "One ad test", fig("ad_test_when", "text"), f'{fig("in_ad_test_budget_usd", "usd0")} in {fig("ad_test_where", "text")}'))
    items.sort(key=lambda x: x[0])
    last = max(x[1] for x in items)
    at = lambda d: (d - first).days / (last - first).days
    shown = [whole(c)[0] for c in v["month_code"] if whole(c)[0] < last]
    months = "".join(f'<text x="{at(d):.2%}" y="14">{d:%b}</text>' for d in shown)
    out = [f'<li class="months" aria-hidden="true"><div></div><svg aria-hidden="true" height="20">{months}</svg></li>']
    for a, b, name, when, what in items:
        out.append(f'<li><div><b>{escape(name)}</b><span class="soft">{when}</span></div>{bar(("track", 0, 1), ("keep", at(a), max(at(b), at(a) + 0.02)), height=12)}<div class="what">{what}</div></li>')
    return f'<ol class="time">{"".join(out)}</ol>'


WC_PACKAGES = {"plus_m": "Plus, monthly", "plus_y": "Plus, yearly", "premium_m": "Premium, monthly", "premium_y": "Premium, yearly"}


def worst(v):
    """Paid subscribers needed for a positive month in the worst case, Sonnet against Haiku."""
    def count(name, price=None):
        if v[name]:
            return f'<td class="n"><b>{fig(name, "int")}</b></td>'
        return f'<td class="n"><b>Never</b>' + (f'<br><small>pays its own way from {fig(price, "usd")}</small>' if price else "") + "</td>"
    body = "".join(f'<tr><th scope="row">{name}<br><small>{fig(f"in_wc_price_{k}", "usd")}</small></th>'
                   + "".join(count(f"wc_{m}_{k}_subs", f"wc_{m}_{k}_price0") for m in ("sonnet", "haiku")) + "</tr>"
                   for k, name in WC_PACKAGES.items())
    body += (f'<tr><th scope="row">The planned mix of plans<br><small>{fig("wc_mix_price", "usd")} a month on average</small></th>'
             + "".join(count(f"wc_{m}_mix_subs") for m in ("sonnet", "haiku")) + "</tr>")
    body += (f'<tr><th scope="row">API customers alone<br><small>{fig("in_wc_api_price_per_1k", "usd")} per 1,000 answers</small></th>'
             + "".join(count(f"wc_{m}_api_customers", f"wc_{m}_api_price0") for m in ("sonnet", "haiku")) + "</tr>")
    needed = (f'<table><caption>Paid subscribers needed for a positive month</caption><thead><tr><th>Package</th><th class="n">Sonnet</th>'
              f'<th class="n">Haiku</th></tr></thead><tbody>{body}</tbody></table>')
    lines = (("pay", "Customers pay"), ("arrives", "Arrives in Airwallex"), ("running", "Running costs"), ("sg_tax", "Singapore company tax"),
             ("left", "Left in Airwallex"), ("bd", "Arrives in Bangladesh, after fees and tax"))
    rows_ = "".join(f'<tr><th scope="row">{"<b>" + label + "</b>" if k in ("left", "bd") else label}</th>'
                    + "".join(f'<td class="n">{fig(f"wc_{m}_ex_{k}", "usd0")}</td>' for m in ("sonnet", "haiku")) + "</tr>" for k, label in lines)
    month = (f'<table><caption>One month with {fig("in_wc_example_subs", "int")} paying subscribers, in the planned mix</caption><thead><tr><th>US dollars</th>'
             f'<th class="n">Sonnet</th><th class="n">Haiku</th></tr></thead><tbody>{rows_}</tbody></table>')
    return f'<div class="two even">{needed}{month}</div>'


PARTS = {"logo": logo, "worst": worst, "gauge": gauge, "subscribers": subscribers, "plus": lambda v: price_table("plus"), "premium": lambda v: price_table("premium"), "payment": payment,
         "breakeven": breakeven, "waves": waves, "ai": ai, "timeline": timeline}


def source(values) -> str:
    """The whole page before its {{figures}} are filled in."""
    page = TEMPLATE.read_text()
    for name, part in PARTS.items():
        page = page.replace(f"<!--@{name}-->", part(values))
    return page


def build_html(path: Path, values: dict | None = None) -> None:
    values = load_values() if values is None else values
    require_claims(values)
    safe = {k: escape(x, quote=False) if isinstance(x, str) else x for k, x in values.items()}
    Path(path).write_text(render(source(values), safe))


if __name__ == "__main__":
    out = ROOT / "IQRA_GTM_OnePager.html"
    build_html(out)
    print(out)
