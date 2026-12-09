"""The one-page view is complete, self-contained, readable in both themes, and current."""
import copy
import re
from pathlib import Path

import lxml.html
import pytest

from build.build_html import build_html
from build.export_values import fmt, load_values

ROOT = Path(__file__).resolve().parent.parent
DELIVERED = ROOT / "IQRA_GTM_OnePager.html"


@pytest.fixture(scope="session")
def values():
    return load_values()


@pytest.fixture(scope="session")
def html(values, tmp_path_factory):
    path = tmp_path_factory.mktemp("html") / "page.html"
    build_html(path, values)
    return path.read_text()


@pytest.fixture(scope="session")
def page(html):
    return lxml.html.document_fromstring(html)


def words(el):
    return " ".join(" ".join(el.itertext()).split())


def test_html_has_no_placeholders_or_external_scripts(html):
    assert "{{" not in html and "<!--@" not in html and "<script src=" not in html
    assert not re.search(r">[^<]*\b(None|nan)\b[^<]*<", html)


def test_html_is_one_file(html):
    """Only the two font hosts the artifact server allows; everything else is inside the page."""
    hosts = set(re.findall(r'(?:src|href)="https?://([^/"]+)', html)) | set(re.findall(r"url\(['\"]?https?://([^/)]+)", html))
    assert hosts <= {"fonts.googleapis.com", "fonts.gstatic.com"}
    assert html.startswith("<!DOCTYPE html>") and "width=device-width" in html
    assert "<title>IQRA GTM Book</title>" in html


def test_html_dark_mode_tokens(html):
    assert "@media (prefers-color-scheme: dark)" in html and ':root[data-theme="dark"]' in html
    tokens = {name: re.search(re.escape(name) + r"\s*\{([^}]*)\}", html)[1].split()
              for name in (':root:not([data-theme="light"])', ':root[data-theme="dark"]')}
    by_system, by_viewer = tokens.values()
    assert by_system == by_viewer


def test_first_screen_has_the_four_answers(page, values):
    top = words(page.get_element_by_id("top"))
    for name, kind in (("peak_cash_base", "usd0"), ("loss_base", "usd0"), ("what_breakeven_installs", "int"), ("price_plus_m_hi", "usd")):
        assert fmt(name, kind, values) in top, name
    assert "two guesses" in top


def test_every_section_is_there(page):
    ids = ["worst", "subscribers", "prices", "payment", "breakeven", "countries", "ai", "timeline", "now"]
    assert [s.get("id") for s in page.iter("section")] == ids
    assert all(len(page.get_element_by_id(i).findall(".//svg")) for i in ("payment", "breakeven", "ai", "timeline"))


def test_the_four_break_even_cases_come_first(page, values):
    text = words(page.get_element_by_id("subscribers"))
    for c in ("normal", "fee", "busy", "worst"):
        assert fmt(f"be_subs_{c}", "int", values) in text and fmt(f"be_left_{c}", "usd", values) in text
    assert "confirm with your singapore accountant" in text.lower()


def test_payment_shows_what_each_rate_applies_to(page, values):
    """The founder expected the store fee and tax to come off the full price."""
    text = words(page.get_element_by_id("payment"))
    for name, kind, of in (("fee_store", "pct", "wf_net_price"), ("in_cit_rate", "pct", "wf_before_tax")):
        assert f"{fmt(name, kind, values)} of {fmt(of, 'usd', values)}" in text
    assert values["wf_net_price"] * values["fee_store"] == pytest.approx(values["wf_store_fee"])
    assert values["wf_before_tax"] * values["in_cit_rate"] == pytest.approx(values["wf_tax"])
    assert "Small Business Program" in text


def test_tax_carries_the_caveat(page):
    assert "confirm with your Singapore accountant" in words(page.get_element_by_id("payment"))


def test_every_chart_is_described_or_decorative(page):
    for svg in page.iter("svg"):
        assert svg.get("aria-hidden") == "true" or (svg.get("role") == "img" and len(svg.get("aria-label") or "") > 20)


def test_numbers_are_never_typed():
    """The template writes a digit only in styles, ids, product names and wave or section names."""
    from build.build_html import TEMPLATE
    body = TEMPLATE.read_text().split("</head>")[1]
    left = re.sub(r"\{\{[^}]*\}\}|<[^>]*>|1,000 answers", "", body)
    assert re.findall(r".*\d.*", left) == []


def test_stale_sentences_stop_the_page(values, tmp_path):
    v = copy.deepcopy(values)
    v["ad_pass"][0] = 1
    with pytest.raises(ValueError, match="no longer true"):
        build_html(tmp_path / "x.html", v)


def test_delivered_page_is_current(html):
    plain = lambda text: re.sub(r"data:image/[^\"]+", "", text)
    assert plain(DELIVERED.read_text()) == plain(html)


def test_worst_case_block_leads_the_page(page, values):
    """The first section: paid subscribers needed per package, Sonnet against Haiku, and the one-month example."""
    first = next(page.iter("section"))
    assert first.get("id") == "worst"
    text = words(first)
    for k in ("plus_m", "plus_y", "premium_m", "premium_y", "mix"):
        for m in ("sonnet", "haiku"):
            n = values[f"wc_{m}_{k}_subs"]
            assert (fmt(f"wc_{m}_{k}_subs", "int", values) if n else "Never") in text
    for m in ("sonnet", "haiku"):
        assert fmt(f"wc_{m}_ex_left", "usd0", values) in text and fmt(f"wc_{m}_ex_bd", "usd0", values) in text
    assert "Airwallex" in text and "Confirm with your Singapore accountant" in text
