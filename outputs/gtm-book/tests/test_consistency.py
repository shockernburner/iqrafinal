"""No figure in the Word book or the page differs from the workbook."""
import re
from pathlib import Path

import pytest
from docx import Document

from build.check_consistency import ALLOWED_LITERALS, check, figures, texts
from build.export_values import fmt, load_values

ROOT = Path(__file__).resolve().parent.parent
DOCX, HTML = ROOT / "IQRA_GTM_Book.docx", ROOT / "IQRA_GTM_OnePager.html"


@pytest.fixture(scope="module")
def values():
    return load_values()


def test_consistency_clean(values):
    assert check(DOCX, HTML, values) == []


@pytest.mark.parametrize("typed", ["$123.45", "S$9,876", "87.3%", "month 31", "7,777 installs", "-$4,444"])
def test_consistency_catches_typed_number(values, tmp_path, typed):
    page = tmp_path / "page.html"
    page.write_text(HTML.read_text().replace("</main>", f"<p>It costs {typed}.</p></main>"))
    assert any(typed.split(" installs")[0] in x and "page" in x for x in check(DOCX, page, values))


@pytest.mark.parametrize("typed", ["$123.45", "S$9,876", "87.3%", "month 31", "7,777 installs", "-$4,444"])
def test_consistency_catches_typed_number_in_word(values, tmp_path, typed):
    book = tmp_path / "book.docx"
    doc = Document(DOCX)
    doc.tables[3].cell(1, 1).paragraphs[0].add_run(f" {typed}")
    doc.save(book)
    assert any(typed.split(" installs")[0] in x and "book" in x for x in check(book, HTML, values))


def test_consistency_catches_a_stale_headline(values, tmp_path):
    """Swapped digits in a real figure, the mistake a person would make."""
    shown = fmt("peak_cash_base", "usd0", values)
    page = tmp_path / "page.html"
    page.write_text(HTML.read_text().replace(shown, "$4,917"))
    assert any("$4,917" in x for x in check(DOCX, page, values))


def test_check_reads_most_numbers():
    """It must not pass by ignoring figures: nearly every digit group in the text is inspected."""
    for path, least in ((DOCX, 400), (HTML, 150)):
        found = figures(path)
        groups = re.findall(r"\d[\d,.]*", " ".join(texts(path)))
        assert len(found) >= least and len(found) > 0.75 * len(groups), (path.name, len(found), len(groups))


def test_allowed_literals_are_few_explained_and_used():
    assert len(ALLOWED_LITERALS) <= 15
    everything = "\n".join([*texts(DOCX), *texts(HTML)])
    for literal, reason in ALLOWED_LITERALS.items():
        assert len(reason) > 10 and re.search(literal, everything), literal
