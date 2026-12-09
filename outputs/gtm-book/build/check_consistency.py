"""Check that the Word book and the page carry only the workbook's figures:  .venv/bin/python -m build.check_consistency

A figure passes when it is one the text asks for ({{name|kind}}), or one a table prints that is also a value in values.json.
Anything else was typed by hand or has gone stale.
"""
import re
import sys
from pathlib import Path

import lxml.html
from docx import Document

from build.build_docx import NARRATIVE
from build.build_html import source
from build.export_values import ROOT, fmt, load_values
from build.tables import TABLES

# Patterns removed before the figures are read. Nothing that the workbook can change belongs here.
ALLOWED_LITERALS = {
    r"(Haiku|Sonnet) 5\.5|claude-haiku-5-5": "names of AI models",
    r"\b[Ww]ave [123]\b": "names of the launch waves",
    r"\b[Ss]ections? \d+\b": "references to the book's sections",
    r"\b12-month P&L": "the title of section 7, set in the approved design",
    r"\b1,000 answers\b|\bper 1,000\b": "the unit the API and AI costs are quoted in",
}
MONTH = "Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?"
DATE = rf"\b(\d{{1,2}} )?({MONTH}) 20\d\d\b|\b\d{{1,2}} ({MONTH})\b|\bRamadan 20\d\d\b"
FIGURE = re.compile(r"month \d+|(?:(?<!\w)-)?(?:S?\$)?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?%?", re.I)
PLACEHOLDER = re.compile(r"\{\{\s*(\w+)\s*\|\s*(\w+)\s*\}\}")


def html_texts(page: str) -> list[str]:
    body = lxml.html.document_fromstring(page).body
    return [*body.itertext(), *body.xpath("//@aria-label | //@alt")]


def texts(path: Path) -> list[str]:
    """Every paragraph, table cell, heading and picture description, except the contents and the list of sources."""
    if Path(path).suffix != ".docx":
        return html_texts(Path(path).read_text())
    body = Document(path).element.body
    listed = {p for t in body.iter("{*}tbl") if "Figures used" in "".join(t.itertext()) for p in t.iter("{*}p")}
    listed |= {p for p in body.iter("{*}p") if any(a.endswith("}anchor") for h in p.iter("{*}hyperlink") for a in h.keys())}  # numbered contents
    return ["".join(t.text or "" for t in p.iter("{*}t")) for p in body.iter("{*}p") if p not in listed] + [d.get("descr") or "" for d in body.iter("{*}docPr")]


def read(text: str) -> list[str]:
    """The figures in one piece of text, without dates and fixed facts."""
    for pattern in (*ALLOWED_LITERALS, DATE):
        text = re.sub(pattern, " ", text)
    return [m[0].lower() if m[0][0] in "mM" else m[0] for m in FIGURE.finditer(text)]


def figures(path: Path) -> list[tuple[str, str]]:
    """(figure, the text it stands in)"""
    return [(f, " ".join(t.split())) for t in texts(path) for f in read(t)]


def scalars(x):
    for y in x.values() if isinstance(x, dict) else x if isinstance(x, list) else ():
        yield from scalars(y)
    if not isinstance(x, (dict, list)):
        yield x


def allowed(values: dict) -> set[str]:
    written = "\n".join([*(f.read_text() for f in sorted(NARRATIVE.glob("*.md"))), source(values)])
    asked = {f for name, kind in PLACEHOLDER.findall(written) for f in read(fmt(name, kind, values))}

    known = set()
    for name, value in values.items():
        for x in () if name == "sources" or name.startswith("inputs_") else scalars(value):
            if isinstance(x, str):
                known |= set(read(x))
            elif x is not None:
                v = {name: x, "in_usd_sgd": values["in_usd_sgd"]}
                known |= {fmt(name, kind, v) for kind in ("usd", "usd0", "sgd", "sgd0", "pct", "pct2", "pct0", "int", "num")}
    cells = [c for name, table in TABLES.items() if name != "sources" for row in table(values)[1] for c in row]
    printed = {f for t in [*cells, *html_texts(PLACEHOLDER.sub(" ", source(values)))] for f in read(t)}
    return asked | printed & known


def check(docx: Path, html: Path, values: dict) -> list[str]:
    ok = allowed(values)
    return [f"{place}: {f} in \"{text[:120]}\"" for place, path in (("book", docx), ("page", html)) for f, text in figures(path) if f not in ok]


if __name__ == "__main__":
    book, page = ROOT / "IQRA_GTM_Book.docx", ROOT / "IQRA_GTM_OnePager.html"
    wrong = check(book, page, load_values())
    print("\n".join(wrong) or f"All {len(figures(book))} figures in the book and {len(figures(page))} on the page match the workbook.")
    sys.exit(bool(wrong))
