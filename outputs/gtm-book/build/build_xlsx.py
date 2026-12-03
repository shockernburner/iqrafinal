"""Build the GTM workbook:  .venv/bin/python -m build.build_xlsx   (from outputs/gtm-book)"""
import re
from pathlib import Path

from build.recalc import evaluate, store_values
from build.xl_costs import countries, pricing, unit_costs
from build.xl_front import dashboard, marketing
from build.xl_inputs import inputs_sheet, sources_sheet
from build.xl_kit import CASE, Book
from build.xl_money import api_sheet, money_flow, scenario_working, scenarios
from build.xl_pnl import pnl
from build.xl_text import fit_rows

SHEETS = ["Dashboard", "Inputs", "Unit costs", "Pricing", "Countries", *[s for s, _ in CASE.values()], "Money flow & tax",
          "API", "Scenarios", "Marketing plan", "Sources & checks", "Scenario working"]


def build_workbook(path: Path) -> None:
    book = Book(SHEETS)
    unit_costs(book)
    pricing(book)
    countries(book)
    for prefix in CASE:
        pnl(book, prefix)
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
    book.wb.save(path)
    cells = evaluate(path)
    fit_rows(book.wb, lambda sheet, c: cells.get((sheet, c.coordinate)))
    book.wb.save(path)
    store_values(path, cells)


if __name__ == "__main__":
    out = Path(__file__).resolve().parent.parent / "IQRA_GTM_Book.xlsx"
    build_workbook(out)
    print(out)
