"""The Word book says only what the workbook says, and is complete and readable."""
import copy
import re
from pathlib import Path

import openpyxl
import pytest
from docx import Document

from build.build_docx import NARRATIVE, build_docx
from build.claims import CLAIMS, stale_claims
from build.export_values import fmt, load_values, render

ROOT = Path(__file__).resolve().parent.parent
TITLES = ["Executive summary", "The worst case", "The product and its tiers", "Unit costs", "Pricing", "Money flow, tax and VAT",
          "The 12-month P&L and break-even", "Cost-down scenarios", "The API business", "Launch countries",
          "GTM and campaigns", "Risks and mitigations", "Sources"]
CAVEAT = "confirm with your Singapore accountant"


@pytest.fixture(scope="session")
def values():
    return load_values()


@pytest.fixture(scope="session")
def doc(values, tmp_path_factory):
    path = tmp_path_factory.mktemp("docx") / "book.docx"
    build_docx(path, values)
    return Document(path)


def all_text(doc):
    return "\n".join(t.text or "" for t in doc.element.body.iter() if t.tag.endswith("}t"))


def sections(doc):
    """{Heading 1 text: all text under it, tables included}"""
    out, title = {}, None
    for el in doc.element.body:
        style = el.find(".//{*}pStyle")
        text = "".join(t.text or "" for t in el.iter() if t.tag.endswith("}t"))
        if el.tag.endswith("}p") and style is not None and style.get(style.keys()[0]) == "Heading1":
            title, out[text] = text, ""
        elif title:
            out[title] += text + "\n"
    return out


def test_no_unresolved_placeholders(doc):
    text = all_text(doc)
    assert "{{" not in text and "}}" not in text
    assert not re.search(r"^@|\bNone\b|\bnan\b", text, re.M)


def test_unknown_placeholder_raises(values):
    with pytest.raises(KeyError):
        render("{{nope|usd}}", values)


def test_all_thirteen_sections_present(doc):
    assert [p.text for p in doc.paragraphs if p.style.name == "Heading 1"] == TITLES


def test_tax_sections_carry_caveat(doc):
    s = sections(doc)
    assert all(CAVEAT in s[TITLES[i]] for i in (1, 5, 6))


def test_every_section_opens_with_three_glance_lines():
    for f in sorted(NARRATIVE.glob("*.md")):
        blocks = f.read_text().split("\n\n")
        assert len(re.findall(r"^> ", blocks[1], re.M)) == len(blocks[1].splitlines()) == 3, f.name


def test_numbers_are_never_typed():
    """Digits in the text come from placeholders, apart from product names and section references."""
    allowed = r"\{\{[^}]*\}\}|https?://\S+|(Haiku|Sonnet) 5\.5|claude-haiku-5-5|[Ss]ections? \d+|1,000 answers|[Ww]aves? [123]|^@\w+ \w+|^\d+\. "
    words = r"\b(four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|hundred|thousand|million|half|double|twice)\b"
    for f in sorted(NARRATIVE.glob("*.md")):
        left = re.sub(allowed, "", f.read_text().split("\n", 1)[1], flags=re.M)
        assert re.findall(r".*\d.*", left) == [], f.name
        assert re.findall(rf".*{words}.*", left, re.I) == [], f.name


@pytest.mark.parametrize("value,kind,shown", [
    (9.99, "usd", "$9.99"), (4374.0889, "usd0", "$4,374"), (-5238.77, "usd0", "-$5,239"), (0.021, "pct", "2.1%"),
    (0.0105, "pct", "1.1%"), (0.0105, "pct2", "1.05%"), (0.021, "pct2", "2.1%"), (0.2, "pct2", "20%"), (0.15, "pct", "15%"), (4400, "int", "4,400"), (12.0, "month", "month 12"),
    (0, "month", "not within the forecast"), ("2027-02", "date", "February 2027"), ("2027-02-08", "date", "8 February 2027"),
])
def test_fmt(value, kind, shown):
    assert fmt("x", kind, {"x": value}) == shown


def test_singapore_dollars_use_the_workbook_rate():
    v = {"x": 100.0, "in_usd_sgd": 1.2942, "limit_sgd": 1_000_000}
    assert fmt("x", "sgd", v) == "S$129.42"
    assert fmt("limit_sgd", "sgd0", v) == "S$1,000,000"  # already in Singapore dollars


def test_values_match_the_workbook(values):
    """values.json was exported from the workbook as it is now."""
    wb = openpyxl.load_workbook(ROOT / "IQRA_GTM_Book.xlsx", data_only=True)
    off = []
    for name, d in wb.defined_names.items():
        (sheet, ref), = d.destinations
        if ":" in ref:
            continue
        want = wb[sheet][ref.replace("$", "")].value
        got = values[name]
        same = got == pytest.approx(want) if isinstance(want, (int, float)) else (got or None) == (want or None)
        if not same:
            off.append((name, got, want))
    assert off == []


def test_claims_hold_today(values):
    assert stale_claims(values) == []


def test_claims_catch_a_change(values, tmp_path):
    """If an ad starts to pay back somewhere, the book must not be built with the old sentences."""
    v = copy.deepcopy(values)
    v["ad_pass"][0] = 1
    assert stale_claims(v)
    with pytest.raises(ValueError, match="no longer true"):
        build_docx(tmp_path / "x.docx", v)


def test_claims_name_real_sections():
    assert {c.section for c in CLAIMS} <= set(range(1, 14))


def test_tables_and_charts_are_accessible(doc):
    for t in doc.tables:
        if t.style.name == "Book Table":
            assert t.rows[0]._tr.find(".//{*}tblHeader") is not None, t.rows[0].cells[0].text
    pics = [e for e in doc.element.body.iter() if e.tag.endswith("}docPr")]
    assert len(pics) >= 5 and all(len(p.get("descr") or "") > 20 for p in pics)


def test_model_unit_wording(doc):
    assert not re.search(r"concurrent|online at once", all_text(doc), re.I)


def test_derived_costs_come_from_the_cost_lines(values):
    v = values
    assert v["team_cost_m"] == pytest.approx(v["in_team_premium_accounts"] * v["cost_premium_sub_m"])
    assert 0.6 < v["be_fixed_normal"] / v["costs_m12"] < 1


def test_break_even_cases_are_in_the_book(doc, values):
    s = sections(doc)
    shown = [fmt(f"be_subs_{c}", "int", values) for c in ("normal", "fee", "busy", "worst")]
    assert all(x in s[TITLES[6]] for x in shown) and shown[0] in s[TITLES[0]] and shown[3] in s[TITLES[0]]
    assert "all your apps together" in s[TITLES[4]] and "all your apps together" in s[TITLES[5]]


def test_word_xml_is_in_schema_order(doc):
    """Word can refuse a file whose table or paragraph properties are out of order."""
    order = {"tblPr": "tblStyle tblpPr tblOverlap bidiVisual tblStyleRowBandSize tblStyleColBandSize tblW jc tblCellSpacing tblInd tblBorders shd tblLayout tblCellMar tblLook",
             "tcPr": "cnfStyle tcW gridSpan hMerge vMerge tcBorders shd noWrap tcMar textDirection tcFitText vAlign",
             "pPr": "pStyle keepNext keepLines pageBreakBefore framePr widowControl numPr suppressLineNumbers pBdr shd tabs suppressAutoHyphens spacing ind contextualSpacing jc outlineLvl rPr"}
    for root in (doc.element, doc.styles.element, doc.part.numbering_part.element):
        for tag, names in order.items():
            for e in root.iter("{*}" + tag):
                found = [names.split().index(c.tag.split("}")[1]) for c in e if c.tag.split("}")[1] in names.split()]
                assert found == sorted(found), [c.tag.split("}")[1] for c in e]
    kinds = [c.tag.split("}")[1] for c in doc.part.numbering_part.element]
    assert kinds == sorted(kinds)  # every abstractNum comes before the first num


def test_delivered_book_is_current(doc):
    """The file people receive says what a fresh build says."""
    assert all_text(Document(ROOT / "IQRA_GTM_Book.docx")) == all_text(doc)


def test_database_running_time_is_explained(doc, values):
    text = " ".join(p.text for p in doc.paragraphs) + " ".join(c.text for t in doc.tables for row in t.rows for c in row.cells)
    assert values["in_db_active_hours_month"] == 730 and values["db_cost_month"] == pytest.approx(116.8)
    for phrase in ("biggest Replit line", "sleeps when nobody is using it", "Hours a month the database is awake", "income is what IQRA keeps after VAT",
                   "check the real cost per answer", "reduce Vantward's total profit"):
        assert phrase in text, phrase


def test_break_even_labels_read_as_plain_english():
    wb = openpyxl.load_workbook(ROOT / "IQRA_GTM_Book.xlsx")
    labels = [str(c.value) for row in wb["Break-even"].iter_rows(min_col=1, max_col=1) for c in row if c.value and "Month number when it reaches" in str(c.value)]
    assert len(labels) == 4 and not any("the the" in x or "reaches the stores" in x for x in labels)


def test_worst_case_section_follows_the_summary(doc, values):
    """Section 2 has the worst-case tables, and the summary opens with its result."""
    s = sections(doc)
    worst = s[TITLES[1]]
    for heading in ("Paid subscribers needed", "One subscriber, one month, with Haiku", "One subscriber, one month, with Sonnet",
                    "Fixed costs a month", "The API, per 1,000 answers", "Arrives in Bangladesh", "Airwallex account"):
        assert heading in worst, heading
    assert "Never" in worst and fmt("wc_haiku_mix_subs", "int", values) in worst
    assert fmt("wc_sonnet_plus_m_price0", "usd", values) in worst
    glance = s[TITLES[0]].split("\n")[0]   # the At a glance box comes first
    assert glance.startswith("At a glanceIn the worst case") and fmt("wc_haiku_mix_subs", "int", values) in glance


def test_worst_case_explanation_is_short():
    """At most 150 words of explanation around the tables (the glance box and table captions not counted)."""
    text = (NARRATIVE / "02-worst-case.md").read_text().split("\n\n")[2:]
    prose = [b for b in text if not b.startswith(("#", "@", ">"))]
    assert len(re.sub(r"\{\{[^}]*\}\}", "x", " ".join(prose)).split()) <= 150
