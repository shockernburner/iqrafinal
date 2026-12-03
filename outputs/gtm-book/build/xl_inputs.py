"""Sheets: Inputs, Sources & checks."""
import math
import re

from openpyxl.worksheet.datavalidation import DataValidation

from build.inputs import GROUPS, RESEARCH_DIR, load_inputs
from build.model_ref import MONTHS
from build.research_schema import load_research
from build.xl_kit import MUTED, fill, header, note, put, section, title, widths

KIND = {"sourced": "Researched", "assumption": "Assumption", "founder": "Your figure"}
UNITS = {"decimal": "%", "fraction": "%", "boolean": "TRUE or FALSE", "flag": "TRUE or FALSE", "string": "text",
         "price band": "hi = higher, mid = middle, low = lower income", "ISO date": "year-month-day",
         "multiple of free_to_paid_conv": "multiple of install-to-paid conversion", "usd": "USD",
         "model month number": "month number (1 = launch)", "fraction of MTR": "% of tracked revenue",
         "avg monthly churn, derived": "% per month"}


def is_share(unit):
    return unit == "decimal" or unit.startswith(("fraction", "share of", "avg monthly churn"))


def unit_text(unit):
    if unit in UNITS:
        return UNITS[unit]
    unit = re.sub(r"^(fraction|share) ", "% ", unit)
    return re.sub(r"^usd/", "USD per ", unit)


def number_format(value, unit):
    if isinstance(value, bool) or isinstance(value, str):
        return "@" if isinstance(value, str) else "General"
    if is_share(unit):
        return "0.0##%"
    money = '"S$"' if unit.startswith("SGD") and "per USD" not in unit else "$" if unit.lower().startswith("usd") else ""
    if money:
        return f"{money}#,##0.00" + ("####" if value and abs(value) < 0.1 else "##" if value and round(value, 2) != value else "")
    return "#,##0" if isinstance(value, int) and abs(value) >= 1000 else "General"


def lines(text, width):
    """Rough number of wrapped lines at Arial 10."""
    return sum(max(1, math.ceil(len(p) * 1.12 / width)) for p in str(text).split("\n")) if text else 1


def inputs_sheet(book, used: set):
    """`used` = names that appear in formulas, so the sheet can say which inputs change the results."""
    ws = book["Inputs"]
    title(ws, "Inputs", "Change only the yellow cells. Every other sheet recalculates from them. Example: type 12.99 in the "
          "highest Plus price for higher-income countries and look at the Dashboard. Percentages are typed as 15%.", 7, 30)
    widths(ws, 56, 44, 30, 13, 13, 66, 13, 36)
    header(ws, 4, ["Input", "Value", "Unit", "Changes the results?", "Type", "Source", "Date checked", "Name used in formulas"], 30)
    ws.freeze_panes = "C5"
    lists = {"months": ",".join(MONTHS), "bands": "hi,mid,low", "flags": "TRUE,FALSE", "fye": "12-31"}
    dv = {}
    for k, v in lists.items():
        dv[k] = DataValidation(type="list", formula1=f'"{v}"', allow_blank=False, showErrorMessage=True,
                               errorTitle="Pick from the list", error="Choose one of the values in the list.")
        ws.add_data_validation(dv[k])
    r, items = 5, load_inputs()
    for group in GROUPS:
        section(ws, r, group, 8)
        r += 1
        rows = [i for i in items if i.sheet_group == group]
        for i in sorted(rows, key=lambda i: isinstance(i.value, str) and len(i.value) > 40):  # long notes last
            put(ws, f"A{r}", i.label, wrap=True)
            c = put(ws, f"B{r}", i.value, number_format(i.value, i.unit), color="FF0000FF", wrap=True,
                    align="left" if isinstance(i.value, str) else "right")
            c.fill = fill("FFFFFF00")
            put(ws, f"C{r}", unit_text(i.unit), wrap=True, color=MUTED)
            put(ws, f"D{r}", "Yes" if f"in_{i.key}" in used else "For reference", color=MUTED, wrap=True)
            put(ws, f"E{r}", KIND[i.kind], color=MUTED, wrap=True)
            put(ws, f"F{r}", i.source, color=MUTED, wrap=True)
            put(ws, f"G{r}", i.checked, color=MUTED, wrap=True)
            put(ws, f"H{r}", f"in_{i.key}", color=MUTED, size=8, wrap=True)
            n = max(lines(i.label, 56), lines(i.value, 44), lines(unit_text(i.unit), 30), lines(i.source, 66))
            ws.row_dimensions[r].height = max(16, 13.5 * n + 3)
            book.name(f"in_{i.key}", ws, f"B{r}")
            kind = "months" if i.key == "launch_month" else "bands" if i.key.startswith("band_") else \
                "flags" if isinstance(i.value, bool) else "fye" if i.key == "fye" else None
            if kind:
                dv[kind].add(f"B{r}")
            r += 1


CHECKS = [
    ("The country score weights add up to 100%", "ROUND(in_w_muslim_pop+in_w_smartphone+in_w_ppp+in_w_inv_cpi,4)=1"),
    ("The shares of free installs by country group add up to 100%", "ROUND(in_organic_weight_hi+in_organic_weight_mid+in_organic_weight_low,4)=1"),
    ("The advertising channel shares add up to 100%", "ROUND(in_ad_share_meta+in_ad_share_google_app+in_ad_share_tiktok+in_ad_share_youtube+in_ad_share_apple_search,4)=1"),
    ("The free channel shares add up to 100%", "ROUND(in_free_share_store_search+in_free_share_scholars+in_free_share_short_video+in_free_share_referrals,4)=1"),
    ("Every country group has at least one country", "MIN(pop_total_hi,pop_total_mid,pop_total_low)>0"),
    ("The launch leaves 12 months in the forecast window", "launch_pos<=3"),
    ("The database stays below Replit's size limit", "MAX(storage_gib)<in_replit_db_limit_gib"),
    ("Sales in 2027 stay below the Singapore GST limit (every AI case)", "MAX(gst_sales,mixed_gst_sales,sonnet_gst_sales)<in_gst_registration_threshold_sgd"),
]


def sources_sheet(book):
    ws = book["Sources & checks"]
    title(ws, "Sources & checks", "Live checks on the inputs, the record of independent checks, and every researched source.", 6, 18)
    widths(ws, 56, 34, 24, 60, 13, 12, 70)
    r = 4
    section(ws, r, "Live checks", 7)
    first = r + 1
    for label, test in CHECKS:
        r += 1
        put(ws, f"A{r}", label, wrap=True)
        ws.row_dimensions[r].height = 28 if len(label) > 52 else 16
        put(ws, f"B{r}", f'=IF({test},"OK","Check this")', bold=True)
    put(ws, f"A{r + 1}", "Checks that need a look", bold=True)
    put(ws, f"B{r + 1}", f'=SUMPRODUCT((B{first}:B{r}<>"OK")*1)', "0", bold=True, align="left")
    book.name("checks_open", ws, f"B{r + 1}")
    r += 3
    section(ws, r, "Check log (filled in during the final review)", 7)
    r += 1
    header(ws, r, ["Check", "Result", "Date", "Notes"], 18)
    for t in ("Every formula reviewed", "Workbook recalculated with no errors", "Headline results recomputed separately",
              "Word book and web page match this workbook", "Every source opened and confirmed"):
        r += 1
        put(ws, f"A{r}", t)
        put(ws, f"B{r}", "Not done yet", color=MUTED)
        put(ws, f"C{r}", None)
        put(ws, f"D{r}", None)
    r += 2
    section(ws, r, "Research sources", 7)
    r += 1
    header(ws, r, ["What", "Value", "Unit", "Source", "Date checked", "Confidence", "Notes"], 18)
    labels = {i.key: i.label for i in load_inputs()}
    for key, rec in load_research(RESEARCH_DIR).items():
        r += 1
        v = rec["value"]
        if isinstance(v, dict):
            v = "; ".join(f"{k.replace('_', ' ')}: {x}" for k, x in v.items())
        vals = [labels.get(key, "Yearly company filing costs (SGD)"), v, unit_text(rec["unit"]), rec["source_url"],
                rec["checked"], rec["confidence"], rec["note"]]
        for c, val, w in zip("ABCDEFG", vals, (56, 34, 24, 60, 13, 12, 70)):
            fmt = number_format(v, rec["unit"]) if c == "B" else None
            put(ws, f"{c}{r}", val, fmt, wrap=True, align="left", color=MUTED if c in "CEFG" else "FF191919")
        ws.row_dimensions[r].height = min(405, max(16, 13.5 * max(
            lines(x, w) for x, w in zip(vals, (56, 34, 24, 60, 13, 12, 70))) + 3))
    ws.freeze_panes = "B4"
