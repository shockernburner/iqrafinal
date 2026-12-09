"""Export the workbook's results for the Word book and the web page:  .venv/bin/python -m build.export_values

values.json holds every named output, every input (in_*), and the few figures derived from them below.
Text never types a number: it writes {{name|kind}} and render() fills it in.
"""
import json
import re
import tempfile
from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from functools import lru_cache
from pathlib import Path
from typing import Literal

import openpyxl

from build.recalc import evaluate, outputs_from

ROOT = Path(__file__).resolve().parent.parent
BOOK = ROOT / "IQRA_GTM_Book.xlsx"
VALUES = Path(__file__).with_name("values.json")
Kind = Literal["usd", "sgd", "pct", "pct2", "int", "month", "pct0", "usd0", "sgd0", "num", "date", "text"]
PLAN = "P&L Haiku"
CODE_CHECKED = "2026-12-03"  # the day the live app's code was read for section 3; change it only after reading the code again


# ------------------------------------------------------------------------------------------ formatting

def _round(x, dp):
    return Decimal(repr(round(float(x), 9))).quantize(Decimal(1).scaleb(-dp), ROUND_HALF_UP)


def _money(x, sign, dp):
    n = _round(x, dp)
    return f"{'-' if n < 0 else ''}{sign}{abs(n):,}"


def fmt(name: str, kind: Kind, values: dict | None = None) -> str:
    """One value as the reader sees it. Unknown names raise KeyError."""
    values = load_values() if values is None else values
    v = values[name]
    if kind in ("usd", "usd0"):
        return _money(v, "$", 0 if kind == "usd0" else 2)
    if kind in ("sgd", "sgd0"):  # names ending in _sgd already are Singapore dollars
        return _money(v if name.endswith("_sgd") else v * values["in_usd_sgd"], "S$", 0 if kind == "sgd0" else 2)
    if kind == "pct":
        return f"{_round(v * 100, 1):f}".removesuffix(".0") + "%"
    if kind == "pct2":  # up to two decimals, for small shares such as 1.05%
        return f"{_round(v * 100, 2):f}".rstrip("0").removesuffix(".") + "%"
    if kind == "pct0":
        return f"{_round(v * 100, 0)}%"
    if kind == "int":
        return f"{_round(v, 0):,}"
    if kind == "num":
        return f"{_round(v, 1):,f}".removesuffix(".0")
    if kind == "month":
        return f"month {int(v)}" if v else "not within the forecast"
    if kind == "date":
        parts = [int(p) for p in str(v).split("-")]
        return f"{date(*parts):%-d %B %Y}" if len(parts) == 3 else f"{date(*parts, 1):%B %Y}"
    if kind == "text" and isinstance(v, str):
        return v
    raise ValueError(f"{name}: cannot show {v!r} as {kind}")


def render(text: str, values: dict) -> str:
    """Replace every {{name|kind}}."""
    return re.sub(r"\{\{\s*(\w+)\s*\|\s*(\w+)\s*\}\}", lambda m: fmt(m[1], m[2], values), text)


@lru_cache(1)
def load_values() -> dict:
    return json.loads(VALUES.read_text())


def listed(items) -> str:
    items = list(items)
    return " and ".join([", ".join(items[:-1]), items[-1]]) if len(items) > 1 else "".join(items)


# --------------------------------------------------------------------------------------------- export

class Sheets:
    """Finds rows by the label in column A, so a moved row is still found and a renamed one fails loudly."""

    def __init__(self, cells):
        self.cells = cells

    def row(self, sheet, label, after=0):
        rows = sorted(int(c[1:]) for (s, c), v in self.cells.items() if s == sheet and re.match(r"A\d+$", c) and v == label)
        return next(r for r in rows if r > after)

    def line(self, sheet, label, cols="B", after=0):
        r = self.row(sheet, label, after)
        return [self.cells.get((sheet, f"{c}{r}")) for c in cols]

    def table(self, sheet, header, cols, skip=0):
        """Rows under a header until one has no column B."""
        r, out = self.row(sheet, header) + 1 + skip, []
        while self.cells.get((sheet, f"A{r}")) and self.cells.get((sheet, f"B{r}")) is not None:
            out.append([self.cells.get((sheet, f"{c}{r}")) for c in cols])
            r += 1
        return out


def inputs_from(path) -> dict:
    wb = openpyxl.load_workbook(path)
    out = {}
    for name, d in wb.defined_names.items():
        if name.startswith("in_"):
            (sheet, ref), = d.destinations
            out[name] = wb[sheet][ref.replace("$", "")].value
    return out


def with_inputs(path, changes) -> dict:
    """The same workbook recalculated with some inputs changed."""
    wb = openpyxl.load_workbook(path)
    for name, v in changes.items():
        (sheet, ref), = wb.defined_names[name].destinations
        wb[sheet][ref.replace("$", "")].value = v
    with tempfile.TemporaryDirectory() as d:
        tmp = Path(d) / "changed.xlsx"
        wb.save(tmp)
        return outputs_from(tmp, evaluate(tmp))


def country_reason(v, i, iso):
    """Why a country ranks where it does: its best and worst part of the score against the average country."""
    parts = {"in_muslim_pop_m_{}": ("in_w_muslim_pop", "Large Muslim population", "Small Muslim population"),
             "in_smartphone_pen_{}": ("in_w_smartphone", "More people online", "Fewer people online"),
             "in_gdp_ppp_pc_{}": ("in_w_ppp", "Higher incomes", "Lower incomes"),
             "cpi": ("in_w_inv_cpi", "Cheaper ads", "Dearer ads")}
    gap = {}
    for key, (weight, good, bad) in parts.items():
        col = [1 / c for c in v["ctry_cpi"]] if key == "cpi" else [v[key.format(c)] for c in iso]
        share = [x / max(col) * v[weight] for x in col]
        gap[key] = share[i] - sum(share) / len(share), good, bad
    best, worst = max(gap.values()), min(gap.values())
    return best[1], worst[2]


def derived(v: dict, sh: Sheets) -> dict:
    """Figures the text needs that have no name in the workbook, worked out from its values."""
    months = v["month_no"]
    launch = months.index(1)
    col = "DEFGHIJKLMNOPQ"
    base = sh.row(PLAN, "Base spending (ads only where they pay back): users")
    line = lambda label: sh.line(PLAN, label, col, base)
    total = lambda label: sh.line(PLAN, label, after=base)[0]
    costs = sh.row(PLAN, "Base spending (ads only where they pay back): costs")  # some cost lines share a label with the users block
    cost = lambda label: sh.line(PLAN, label, col, costs)
    name = lambda m: v["month_name"][months.index(m)]
    full = lambda m: fmt("x", "date", {"x": v["month_code"][months.index(m)]})
    d = {"n_months": len(months), "n_prep": launch, "launch_name": full(1), "last_month_name": full(months[-1]),
         "first_month_name": full(months[0]), "ramadan_year": str(v["in_ramadan_2027_start"])[:4]}

    for lvl in ("lean", "base", "push"):
        d[f"loss_{lvl}"] = -v[f"y1_profit_after_tax_{lvl}"]
        d[f"ads_{lvl}"] = sh.line("Scenarios", "Advertising over the 14 months", {"lean": "B", "base": "C", "push": "D"}[lvl])[0]
    d["breakeven_when"] = f"{full(v['breakeven_month_base'])} (month {v['breakeven_month_base']:.0f})" if v["breakeven_month_base"] else fmt("x", "month", {"x": 0})
    d["gap_m12"] = v["series_costs_base"][-1] - v["series_revenue_base"][-1]
    cash = v["series_cum_cash_base"]
    d["peak_cash_when"] = fmt("x", "date", {"x": v["month_code"][cash.index(min(cash))]})

    installs, subs = line("New installs"), line("Paying subscribers")
    d |= {"installs_m1": installs[launch], "installs_m12": installs[-1], "subs_m1": subs[launch], "subs_m12": subs[-1],
          "mau_m12": v["series_mau_base"][-1], "income_m12": v["series_revenue_base"][-1], "costs_m12": v["series_costs_base"][-1],
          "conv_m1": subs[launch] / installs[launch],
          "installs_multiple": v["what_breakeven_installs"] / v["in_organic_installs_month"]}
    d["installs_m1_breakeven"] = d["installs_m1"] * d["installs_multiple"]
    weights = {b: v[f"in_organic_weight_{b}"] for b in ("hi", "mid", "low")}
    d["conv_all"] = sum(weights[b] * v[f"conv_{b}"] for b in weights)
    d["low_share_m1"] = line("Installs, lower-income countries")[launch] / installs[launch]
    sales_costs = total("Currency and bank fees on store payouts")
    d["cost_if_no_sales"] = total("Total costs") - sales_costs
    d["premium_low_loss"] = -v["be_premium_low_left"]
    def later(k):
        """The month k months after the forecast's last month, as 'January 2029'."""
        y, m = divmod(int(v["month_code"][-1][:4]) * 12 + int(v["month_code"][-1][5:7]) - 1 + k, 12)
        return fmt("x", "date", {"x": f"{y}-{m + 1:02d}"})
    d["after_1y_name"], d["after_4y_name"] = later(12), later(48)
    push = sh.row(PLAN, "Push spending (extra ads, even where they do not pay back): results")
    d["push_cash_last"] = sh.line(PLAN, "Cash in minus cash out", "Q", push)[0]
    d["be_reach_normal_name"] = later(int(v["be_reach_normal"]) - 12) if v["be_reach_normal"] else "never"
    d["subs_short"] = -v["be_gap_month"][-1] if not isinstance(v["be_gap_month"][-1], str) else 0
    d["subs_low_share"] = (line("Monthly-plan subscribers, lower-income countries")[-1] + line("Yearly-plan subscribers, lower-income countries")[-1]) / subs[-1]
    d["setup_cost"] = v["in_legal_setup_usd"] + v["in_apple_dev_usd_year"] + v["in_google_play_usd_once"]

    for key, cell in (("haiku", "cost_answer_haiku55"), ("sonnet", "cost_answer_base"), ("mixed", "cost_answer_mixed")):
        d[f"cost_1k_{key}"] = v[cell] * 1000
    d["sonnet_times_haiku"] = v["cost_answer_base"] / v["cost_answer_haiku55"]
    d["voice_share_premium"] = v["voice_m"] / v["cost_premium_sub_m"]
    used = {k: v[f"in_replit_90d_{k}"] for k in ("storage", "ai", "hosting", "traffic")}
    d |= {"replit_90d_total": sum(used.values()), "replit_storage_share": used["storage"] / sum(used.values()),
          "db_size_end": v["storage_gib"][-1]}
    d["db_cost_month"] = sh.line("Break-even", "Database running time", "B", sh.row("Break-even", "Fixed costs: the same however many people subscribe"))[0]
    d["db_hours_cost_share"] = d["db_cost_month"] / v["be_fixed_normal"]
    d["short_at_average"] = d["subs_short"] * v["be_left_normal"]
    d["wf_lands_share"] = (v["wf_gross"] - v["wf_vat"] - v["wf_store_fee"]) / v["wf_gross"]
    d["wf_net_price"] = v["wf_gross"] - v["wf_vat"]                        # what the store's commission is taken from
    d["wf_before_tax"] = d["wf_net_price"] - v["wf_store_fee"] - v["wf_cost"]  # what company tax is taken from
    d["gst_share"] = v["gst_sales"] / v["in_gst_registration_threshold_sgd"]  # both in Singapore dollars
    d["aws_saving_nocredits"] = v["scen_cost_y1_haiku"] - v["scen_cost_y1_aws_nocredits"]
    d["aws_saving_credits"] = v["scen_cost_y1_haiku"] - v["scen_cost_y1_aws_credits"]
    d["sonnet_extra"] = v["scen_cost_y1_replit_sonnet"] - v["scen_cost_y1_haiku"]
    d["costs_total"] = total("Total costs")
    d["conv_m1_next"] = d["conv_m1"] * v["what_conv_1_0"] / v["what_conv_0_0"]  # the middle line of the profit chart
    d["users_cost"] = total("AI, voice and hosting for users")
    d["team_cost_m"] = cost("Free accounts for the team and scholars")[-1]
    d["voice_hour"] = v["in_tts_vendor2_usd_per_min"] * 60
    d["fye_name"] = fmt("x", "date", {"x": f"2027-{v['in_fye']}"}).rsplit(" ", 1)[0]
    d["hire_cost"] = sh.line("Money flow & tax", "Total, as in the profit forecast")[0]
    d["payout_share"] = sh.line("Money flow & tax", "Share of the customer's payment that lands")[0]

    names, where = [f"the {n}" if n.startswith("United") else n for n in v["ctry_name"]], v["ctry_wave"]
    for w in (1, 2, 3):
        rows = sorted((r, n) for r, n, x in zip(v["ctry_rank"], names, where) if x == w)
        d[f"wave{w}_countries"] = listed(n for _, n in rows)
    d |= {"wave1_when": full(1), "wave2_when": full(v["in_wave2_start_month"]), "wave3_when": full(v["in_wave3_start_month"])}
    d["n_countries"] = sum(x > 0 for x in where)
    d["ad_test_candidates"] = listed(n for n, x in zip(names, v["ad_verdict"]) if x == "Not yet: test first")
    d["ad_test_when"] = full(3)

    # The ad test is judged on the cost of a new subscriber, because installs alone say nothing about who pays
    tested = [i for i, c in enumerate(v["ctry_name"]) if c in (v["ad_test_where"] or "")]
    conv = lambda i: v[f"conv_{v['ctry_band'][i]}"]
    d["ad_test_sub_limits"] = listed(f"{_money(v['ad_limit'][i] / conv(i), '$', 0)} in {names[i]}" for i in tested)
    d["ad_test_subs"] = sum(v["in_ad_test_budget_usd"] / len(tested) / v["ctry_cpi"][i] * conv(i) for i in tested)

    d["stripe_pct"] = v["in_stripe_fee_pct"] + v["in_stripe_intl_card_extra_pct"] + v["in_stripe_fx_fee_pct"]
    web = sh.row("Money flow & tax", "Paying by card on the website instead (Stripe)")
    d["tbl_web"] = [[a, *sh.line("Money flow & tax", a, "BCD", web)] for a in (
        f"{x}, {per}" for per in ("one month", "one year") for x in (
            "Customer pays", "Stripe's fee on the website", "Apple or Google commission in the app"))]
    d["stripe_low"] = d["tbl_web"][1][3]
    d["stripe_low_share"] = d["tbl_web"][1][3] / d["tbl_web"][0][3]
    d["hire_fx_margin"] = sh.line("Money flow & tax", "Possible currency margin (not in the forecast)")[0]
    d["revenuecat_cost"] = total("Subscription service (RevenueCat)")
    d["api_customer_month"] = v["in_api_answers_per_customer_month"] / 1000 * v["api_price_per_1k"]
    d["api_start_when"] = full(v["in_api_start_month"])

    # Tables the book shows as the workbook has them
    d["tbl_ads"] = sh.table("Marketing plan", "The plan, country by country (best first)", "ABCDE")
    d["tbl_free_channels"] = sh.table("Marketing plan", "Channel", "ABCF")
    d["tbl_calendar"] = sh.table("Marketing plan", "Moment", "ABCF")
    d["tbl_payout"] = [[a, *sh.line("Money flow & tax", a, "BC")] for a in (
        "Customers pay in the app stores", "less VAT, which Apple and Google pay to governments",
        "less Apple and Google commission", "less refunds", "Apple and Google pay out", "less the bank's currency margin",
        "less the bank's fee for incoming transfers", "Lands in the Singapore bank account")]
    d["payout_month"] = sh.line("Money flow & tax", "Month shown (month 12, or the last month in the window)")[0]
    d["tbl_storage"] = sh.table("Money flow & tax", "Option", "ABD")
    d["tbl_scenarios"] = [list(x) for x in zip(*[sh.line("Scenarios", a, "BCDEF") for a in (
        "Total cost in month 12, fixed costs and ads included", "Total cost, first 12 months", "First month that stays profitable", "What it takes")])]
    ads = sh.row("Scenarios", "How much to spend on advertising (14 months, including preparation)")
    d["tbl_spend"] = [list(x) for x in zip(*[sh.line("Scenarios", a, "BCD", ads) for a in (
        "Advertising over the 14 months", "Cash needed at the lowest point (Push is still falling at the end of the forecast)", "First month that stays profitable", "Income over the 14 months")],
        [v[f"y1_profit_after_tax_{x}"] for x in ("lean", "base", "push")])]
    d["tbl_api"] = [[a, *sh.line("API", a, "BCD")] for a in (
        "Answers included per month", "Price per 1,000 answers", "Monthly price", "Extra answers, per 1,000", "Requests allowed per minute")]
    d["tbl_api_buyers"] = sh.table("API", "Who would buy it", "AB")
    d |= {"api_profit": sh.line("API", "Profit before tax", "N")[0], "api_growth_price": sh.line("API", "Monthly price", "BCD")[1], "api_last_customers": sh.line("API", "Customers", "M")[0]}
    d["tbl_competitors"] = [re.sub(r" \(listing[^)]*\)| \(App Store[^)]*\)", "", x).strip() for x in v["in_competitor_prices"].split(" | ")]

    cost_lines = [r for r in range(sh.row(PLAN, "AI, voice and hosting for users"), sh.row(PLAN, "Total costs"))]
    d["tbl_costs"] = sorted(([sh.cells[PLAN, f"A{r}"], sh.cells[PLAN, f"B{r}"]] for r in cost_lines if sh.cells[PLAN, f"B{r}"] > 0.5),
                            key=lambda x: -x[1])
    show = [m for m in months if m >= 1 and (m - 1) % 3 == 0] + [months[-1]]
    d["pnl_months"] = [name(m) for m in show]
    d["tbl_pnl"] = [[a, *[line(a)[months.index(m)] for m in show]] for a in (
        "New installs", "Paying subscribers", "Income (yearly plans spread over 12 months)", "Total costs", "Profit before tax", "Cash position since the start")]

    iso = [r["iso2"] for r in v["country_scores"]]
    group = {"hi": "Higher", "mid": "Middle", "low": "Lower"}
    d["tbl_countries"] = [[v["ctry_rank"][i], v["ctry_name"][i], where[i], group[v["ctry_band"][i]], v["ctry_pop"][i], v["ctry_lang"][i],
                           *country_reason(v, i, iso)] for i in sorted(range(len(iso)), key=lambda i: v["ctry_rank"][i])]
    return d


def sources(path) -> list:
    """[topic, label, unit, value, source, date] for every input, in the order of the Inputs sheet."""
    ws, topic, out = openpyxl.load_workbook(path)["Inputs"], None, []
    for a, value, unit, _, kind, src, day, name, *_ in ws.iter_rows(min_row=5, values_only=True):
        if name and str(name).startswith("in_"):
            out.append([topic, a, unit, value, kind, src, str(day)[:10], name])
        elif a:
            topic = a
    return out


def export(path: Path = BOOK) -> dict:
    cells = evaluate(path)
    v = outputs_from(path, cells) | inputs_from(path)
    clash = derived(v, Sheets(cells))
    assert not set(clash) & set(v), set(clash) & set(v)
    v |= clash
    v |= {"sources": sources(path), "code_checked": CODE_CHECKED}
    v["sources_checked"] = max(s[6] for s in v["sources"] if str(s[5]).startswith("http"))
    every = with_inputs(path, {"in_wave2_start_month": 1, "in_wave3_start_month": 1})  # all countries on sale at launch
    v |= {"all_open_loss": -every["y1_profit_after_tax_base"], "all_open_cash": every["peak_cash_base"],
          "all_open_breakeven": every["breakeven_month_base"]}
    return v


if __name__ == "__main__":
    VALUES.write_text(json.dumps(export(), indent=1, ensure_ascii=False, sort_keys=True) + "\n")
    print(VALUES)
