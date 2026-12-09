"""Build the GTM workbook:  .venv/bin/python -m build.build_xlsx   (from outputs/gtm-book)"""
import re
import shutil
import tempfile
from pathlib import Path

from build.recalc import evaluate, store_values
from build.xl_breakeven import breakeven
from build.xl_costs import countries, pricing, unit_costs
from build.xl_front import dashboard, marketing
from build.xl_inputs import inputs_sheet, sources_sheet
from build.xl_kit import CASE, Book
from build.xl_money import api_sheet, money_flow, scenario_working, scenarios
from build.xl_pnl import pnl
from build.xl_text import fit_rows
from build.xl_worst import worst_case

SHEETS = ["Worst case", "Dashboard", "Break-even", "Inputs", "Unit costs", "Pricing", "Countries", *[s for s, _ in CASE.values()], "Money flow & tax",
          "API", "Scenarios", "Marketing plan", "Sources & checks", "Scenario working"]


def build_workbook(path: Path) -> None:
    book = Book(SHEETS)
    unit_costs(book)
    pricing(book)
    countries(book)
    for prefix in CASE:
        pnl(book, prefix)
    breakeven(book)
    worst_case(book)
    money_flow(book)
    api_sheet(book)
    scenario_working(book)
    scenarios(book)
    marketing(book)
    sources_sheet(book)
    dashboard(book)
    used = {n for ws in book.wb for row in ws.iter_rows() for c in row if c.data_type == "f"
            for n in re.findall(r"\bin_\w+", c.value)}
    inputs_sheet(book, used)
    book.wb.calculation.fullCalcOnLoad = True
    with tempfile.TemporaryDirectory() as d:  # a failed build never replaces the good workbook
        tmp = Path(d) / path.name
        book.wb.save(tmp)
        cells = evaluate(tmp)
        fit_rows(book.wb, lambda sheet, c: cells.get((sheet, c.coordinate)))
        book.wb.save(tmp)
        store_values(tmp, cells)
        shutil.move(tmp, path)


if __name__ == "__main__":
    out = Path(__file__).resolve().parent.parent / "IQRA_GTM_Book.xlsx"
    build_workbook(out)
    print(out)
