"""Shared workbook helpers: styles, number formats, named cells, and a month-by-month row grid."""
import re

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter as L
from openpyxl.workbook.defined_name import DefinedName

from build.model_ref import BANDS, N

CASE = {  # prefix of the output names -> (sheet, plain name)
    "": ("P&L Haiku", "The plan: Claude Haiku"),
    "mixed_": ("P&L Mixed", "Mix of Haiku and Sonnet"),
    "sonnet_": ("P&L Sonnet", "The earlier AI model: Claude Sonnet"),
}
SHORT = {"": "Haiku (the plan)", "mixed_": "Mix", "sonnet_": "Sonnet (earlier)"}
CONFIRM = "Confirm with your Singapore accountant"
GROUP = {"hi": "Higher-income countries", "mid": "Middle-income countries", "low": "Lower-income countries"}
TIER = {"plus": "Plus", "premium": "Premium"}

USD = "$#,##0.00;[Red]-$#,##0.00"
USD0 = "$#,##0;[Red]-$#,##0"
USD4 = "$0.0000;[Red]-$0.0000"
SGD0 = '"S$"#,##0;[Red]-"S$"#,##0'
SGD = '"S$"#,##0.00;[Red]-"S$"#,##0.00'
PCT = "0.0%;[Red]-0.0%"
NUM = "#,##0;[Red]-#,##0"
NUM1 = "#,##0.0;[Red]-#,##0.0"
NUM3 = "0.000"
MONTH = '"M"0;"M-"0;"M0"'

INK, MUTED, TEAL, PALE, LINE = "FF191919", "FF595959", "FF0F4C4A", "FFE6F0EF", "FFC9D6D5"
THIN = Border(bottom=Side(style="thin", color=LINE))


def fill(rgb):
    return PatternFill("solid", fgColor=rgb)


class Book:
    def __init__(self, sheet_names):
        self.wb = Workbook()
        self.wb.remove(self.wb.active)
        for n in sheet_names:
            ws = self.wb.create_sheet(n)
            ws.sheet_view.showGridLines = False
            ws.page_setup.orientation, ws.page_setup.fitToWidth, ws.page_setup.fitToHeight = "landscape", 1, 0
            ws.sheet_properties.pageSetUpPr.fitToPage = True
        self.rows = {}  # ("P&L sheet", level, row key) -> row number

    def __getitem__(self, name):
        return self.wb[name]

    def name(self, name, ws, ref):
        """Give a cell or range ('B4' or 'D4:Q4') a workbook name."""
        ref = ":".join(re.sub(r"([A-Z]+)(\d+)", r"$\1$\2", p) for p in ref.split(":"))
        if name in self.wb.defined_names:
            raise ValueError(f"name {name} defined twice")
        self.wb.defined_names[name] = DefinedName(name, attr_text=f"'{ws.title}'!{ref}")


def put(ws, ref, value, fmt=None, bold=False, color=INK, size=10, bg=None, align=None, wrap=False, italic=False,
        border=True):
    c = ws[ref]
    c.value = value
    c.font = Font(name="Arial", size=size, bold=bold, italic=italic, color=color)
    c.alignment = Alignment(horizontal=align, vertical="center" if not wrap else "top", wrap_text=wrap)
    if fmt:
        c.number_format = fmt
    if bg:
        c.fill = fill(bg)
    elif border:
        c.border = THIN
    return c


def title(ws, text, sub, span=8, height=30):
    """Sheet heading in row 1 and one explaining line (wrapped over `span` columns) in row 2."""
    put(ws, "A1", text, bold=True, size=16, color=TEAL, border=False)
    ws.row_dimensions[1].height = 26
    ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=span)
    put(ws, "A2", sub, color=MUTED, wrap=True, border=False)
    ws.row_dimensions[2].height = height


def section(ws, row, text, last_col):
    """Full-width heading bar."""
    for c in range(1, last_col + 1):
        put(ws, f"{L(c)}{row}", text if c == 1 else None, bold=True, size=11, color=TEAL, bg=PALE)
    ws.row_dimensions[row].height = 20


def header(ws, row, labels, height=30, start=1):
    for i, t in enumerate(labels, start):
        c = put(ws, f"{L(i)}{row}", t, bold=True, color="FFFFFFFF", bg=TEAL)
        c.alignment = Alignment(horizontal="left" if i == 1 else "center", vertical="center", wrap_text=True)
    ws.row_dimensions[row].height = height


def note(ws, row, text, span, height=28, bold=False):
    ws.merge_cells(start_row=row, start_column=1, end_row=row, end_column=span)
    put(ws, f"A{row}", text, color=INK if bold else MUTED, bold=bold, wrap=True, border=False)
    ws.row_dimensions[row].height = height


def widths(ws, *w):
    for i, x in enumerate(w, 1):
        ws.column_dimensions[L(i)].width = x


def by_band(template, sep="+"):
    """Repeat a formula piece for the three country groups: {b} -> hi, mid, low."""
    return sep.join(template.replace("{b}", b) for b in BANDS)


class Grid:
    """Month-by-month rows. Column A label, B total or result, C empty (opening balance), D..Q the 14 months.

    Row formulas use tokens: [key] this month, [key-1] last month, [key+1] next month, [key-12] a year ago,
    [key~12] the last 12 months to date, [key$] all 14 months, [key:] the three country groups of this month.
    Keys look like 'profit' or 'installs.hi'. Inside a spend-level block its own rows win over shared rows."""
    FIRST, LAST = 4, 4 + N - 1
    TOKEN = re.compile(r"\[([a-z0-9_]+(?:\.[a-z]+)?)(-1|\+1|-12|~12|\$|:)?\]")

    def __init__(self, book, ws, row):
        self.book, self.ws, self.next, self.specs, self.at, self.scope = book, ws, row, [], {}, ""

    def heading(self, text, scope=None):
        if scope is not None:
            self.scope = scope
        self.specs.append(("heading", self.next, text))
        self.next += 1

    def row(self, key, label, month=None, total=None, fmt=USD0, names=(), total_name=None, bold=False, total_fmt=None):
        """month: formula for each month (a template, or a function of the column index 0..13)."""
        self.at[self.scope, key] = self.next
        self.specs.append(("row", self.next, self.scope, label, month, total, fmt, names, total_name, bold, total_fmt))
        self.next += 1

    def find(self, scope, key):
        return self.at.get((scope, key)) or self.at["", key]

    def expand(self, template, scope, col):
        def sub(m):
            key, mod = m[1], m[2]
            if mod == ":":
                return f"{L(col)}{self.find(scope, key + '.hi')}:{L(col)}{self.find(scope, key + '.low')}"
            r = self.find(scope, key)
            if mod == "$":
                return f"$D{r}:$Q{r}"
            if mod == "~12":
                return f"{L(max(self.FIRST, col - 11))}{r}:{L(col)}{r}"
            return f"{L(col + int(mod or 0))}{r}"
        return "=" + self.TOKEN.sub(sub, template)

    def write(self):
        ws = self.ws
        for spec in self.specs:
            if spec[0] == "heading":
                section(ws, spec[1], spec[2], self.LAST)
                continue
            _, r, scope, label, month, total, fmt, names, total_name, bold, total_fmt = spec
            put(ws, f"A{r}", label, bold=bold)
            put(ws, f"B{r}", self.expand(total, scope, 2) if total else None, total_fmt or fmt, bold=True, align="right")
            put(ws, f"C{r}", None)
            for i in range(N):
                tpl = month(i) if callable(month) else month
                put(ws, f"{L(self.FIRST + i)}{r}", self.expand(tpl, scope, self.FIRST + i) if tpl else None, fmt, bold=bold)
            for n in names:
                self.book.name(n, ws, f"D{r}:Q{r}")
            if total_name:
                self.book.name(total_name, ws, f"B{r}")
