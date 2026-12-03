"""Build the Word book from values.json and the narrative:  .venv/bin/python -m build.build_docx

The narrative files use a small Markdown: ## and ### headings, paragraphs, - and 1. lists, | tables |, **bold**,
[text](url), a first block of "> " lines (the At a glance box), and
    @table name | caption
    @chart name | caption | description for people who can't see it
"""
import re
import tempfile
from pathlib import Path

from docx import Document
from docx.enum.style import WD_STYLE_TYPE
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.opc.constants import RELATIONSHIP_TYPE as RT
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn
from docx.shared import Cm, Pt, RGBColor

from build.charts import CHARTS
from build.claims import stale_claims
from build.export_values import ROOT, load_values, render
from build.tables import TABLES

NARRATIVE = Path(__file__).with_name("narrative")
LOGO = ROOT.parent.parent / "artifacts/iqra-assistant/public/pwa-512.png"
TEAL, INK, MUTED, PALE, LINE = "0F4C4A", "191919", "595959", "E6F0EF", "C9D6D5"
WIDTH = 17.0  # cm of text on an A4 page
NUMBER = re.compile(r"^\**-?(S?\$)?[\d,.]+%?\**$|^not sold$")


# ------------------------------------------------------------------------------------------- Word helpers

def el(tag, **attrs):
    e = OxmlElement(tag)
    for k, v in attrs.items():
        e.set(qn(f"w:{k}"), str(v))
    return e


def field(p, code):
    """A field Word fills in by itself, such as the page number."""
    run = p.add_run()
    for part in (el("w:fldChar", fldCharType="begin"), None, el("w:fldChar", fldCharType="separate"), el("w:fldChar", fldCharType="end")):
        if part is None:
            part = el("w:instrText")
            part.text = code
        run._r.append(part)


def link(p, text, url=None, anchor=None):
    h = OxmlElement("w:hyperlink")
    if url:
        h.set(qn("r:id"), p.part.relate_to(url, RT.HYPERLINK, is_external=True))
    else:
        h.set(qn("w:anchor"), anchor)
    run = p.add_run(text)
    run.font.color.rgb = RGBColor.from_string("0B6E66")
    run.font.underline = bool(url)
    h.append(run._r)
    p._p.append(h)


def write(p, text):
    for part in re.split(r"(\*\*.+?\*\*|\[[^\]]+\]\([^ ]+\)(?=[\s,.;]|$))", text):
        m = re.match(r"\[([^\]]+)\]\((.+)\)$", part)
        if m:
            link(p, m[1], url=m[2])
        elif part.startswith("**") and part.endswith("**") and len(part) > 4:
            p.add_run(part[2:-2]).bold = True
        elif part:
            p.add_run(part)
    return p


def shade(cell, rgb):
    cell._tc.get_or_add_tcPr().append(el("w:shd", val="clear", color="auto", fill=rgb))


def borders(table, **sides):
    b = el("w:tblBorders")
    for side in ("top", "left", "bottom", "right", "insideH", "insideV"):
        color, size = sides.get(side, (None, 0))
        b.append(el(f"w:{side}", val="single" if color else "nil", sz=size, space=0, color=color or "auto"))
    table._tbl.tblPr.insert_element_before(b, "w:shd", "w:tblLayout", "w:tblCellMar", "w:tblLook")


def margins(table, top, side, bottom):
    m = el("w:tblCellMar")
    for k, cm in (("top", top), ("left", side), ("bottom", bottom), ("right", side)):
        m.append(el(f"w:{k}", w=round(cm * 567), type="dxa"))
    table._tbl.tblPr.insert_element_before(m, "w:tblLook")


def set_widths(table, widths):
    table.autofit = False
    for col, w in zip(table.columns, widths):
        col.width = Cm(w)
        for cell in col.cells:
            cell.width = Cm(w)


# ------------------------------------------------------------------------------------------------ styles

def font(style, size, color=INK, bold=None):
    f = style.font
    f.name, f.size, f.color.rgb, f.bold, f.italic = "Arial", Pt(size), RGBColor.from_string(color), bold, False
    fonts = style.element.get_or_add_rPr().get_or_add_rFonts()
    for k in list(fonts.attrib):
        if k.endswith("Theme"):
            del fonts.attrib[k]
    for k in ("ascii", "hAnsi", "cs", "eastAsia"):
        fonts.set(qn(f"w:{k}"), "Arial")


def spacing(style, before, after, line=None, keep=False):
    pf = style.paragraph_format
    pf.space_before, pf.space_after, pf.keep_with_next = Pt(before), Pt(after), keep
    if line:
        pf.line_spacing = line


def set_up(doc):
    s = doc.styles
    font(s["Normal"], 10)
    spacing(s["Normal"], 0, 6, 1.12)
    for name, size, before, after in (("Title", 30, 18, 4), ("Heading 1", 21, 34, 10), ("Heading 2", 13.5, 12, 4), ("Heading 3", 11, 9, 3)):
        font(s[name], size, TEAL, True)
        spacing(s[name], before, after, 1.0, keep=True)
    s["Heading 1"].element.get_or_add_pPr().insert_element_before(parse_xml(
        f'<w:pBdr {nsdecls("w")}><w:top w:val="single" w:sz="12" w:space="10" w:color="{TEAL}"/></w:pBdr>'),
        "w:shd", "w:tabs", "w:spacing", "w:ind", "w:jc", "w:outlineLvl")
    for border in s["Title"].element.findall(".//" + qn("w:pBdr")):
        border.getparent().remove(border)
    for name in ("List Bullet", "List Number"):
        spacing(s[name], 0, 3, 1.12)
    font(s["Caption"], 9.5, INK, True)
    spacing(s["Caption"], 9, 4, 1.0, keep=True)
    font(s.add_style("Cell", WD_STYLE_TYPE.PARAGRAPH), 9)
    spacing(s["Cell"], 0, 0, 1.0)
    s.add_style("Book Table", WD_STYLE_TYPE.TABLE)
    s["Heading 1"].element.get_or_add_pPr().get_or_add_numPr().get_or_add_numId().val = numbering(doc, "%1", 737, '<w:pStyle w:val="Heading1"/>')
    sec = doc.sections[0]
    sec.page_width, sec.page_height = Cm(21), Cm(29.7)
    sec.left_margin = sec.right_margin = Cm(2)
    sec.top_margin, sec.bottom_margin, sec.header_distance, sec.footer_distance = Cm(2.3), Cm(2), Cm(1.1), Cm(1)
    sec.different_first_page_header_footer = True
    for p, parts, align in ((sec.header.paragraphs[0], ["IQRA go-to-market book   |   ", 'STYLEREF "Heading 1"'], WD_ALIGN_PARAGRAPH.LEFT),
                            (sec.footer.paragraphs[0], ["Page ", "PAGE", " of ", "NUMPAGES"], WD_ALIGN_PARAGRAPH.RIGHT)):
        p.alignment = align
        for part in parts:
            p.add_run(part) if part[-1] == " " else field(p, part)
        for run in p.runs:
            run.font.size, run.font.color.rgb = Pt(8.5), RGBColor.from_string(MUTED)


def add_num(doc, abstract_xml):
    """Register a numbering scheme; returns its abstract id."""
    root = doc.part.numbering_part.element
    i = 1 + max([int(a.get(qn("w:abstractNumId"))) for a in root.findall(qn("w:abstractNum"))], default=0)
    root.insert(len(root.findall(qn("w:abstractNum"))), parse_xml(abstract_xml.format(ns=nsdecls("w"), i=i)))
    return i


def numbering(doc, text, indent, style=""):
    """A new numbered list, starting at 1."""
    i = add_num(doc, '<w:abstractNum {ns} w:abstractNumId="{i}"><w:multiLevelType w:val="singleLevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/>'
                f'<w:numFmt w:val="decimal"/>{style}<w:lvlText w:val="{text}"/><w:lvlJc w:val="left"/>'
                f'<w:pPr><w:ind w:left="{indent}" w:hanging="{indent}"/></w:pPr></w:lvl></w:abstractNum>')
    return doc.part.numbering_part.element.add_num(i).numId


# ------------------------------------------------------------------------------------------------ blocks

def column_widths(rows):
    plain = [[re.sub(r"\]\([^ ]+\)|\*\*|\[", "", c) for c in r] for r in rows]
    need = []
    for col in zip(*plain):
        word = max(len(w) for c in col for w in c.split() or [""]) + 3
        need.append(max(9, word, min(44, max(len(c) for c in col) ** 0.8 * 1.7)))
    return [WIDTH * n / sum(need) for n in need]


def data_table(doc, header, rows):
    t = doc.add_table(0, len(header), style="Book Table")
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    borders(t, top=(TEAL, 8), bottom=(TEAL, 8), insideH=(LINE, 4))
    margins(t, 0.09, 0.17, 0.09)
    right = [all(NUMBER.match(r[i]) for r in rows) for i in range(len(header))]
    for n, row in enumerate([header, *rows]):
        tr = t.add_row()
        pr = tr._tr.get_or_add_trPr()
        pr.append(el("w:cantSplit"))
        if n == 0:
            pr.append(el("w:tblHeader"))
        for i, text in enumerate(row):
            p = tr.cells[i].paragraphs[0]
            p.style = "Cell"
            write(p, text)
            p.alignment = WD_ALIGN_PARAGRAPH.RIGHT if right[i] else WD_ALIGN_PARAGRAPH.LEFT
            p.paragraph_format.keep_with_next = n < len(rows) and (len(rows) <= 9 or n == 0)
            if n == 0:
                shade(tr.cells[i], TEAL)
                for run in p.runs:
                    run.bold, run.font.color.rgb = True, RGBColor(255, 255, 255)
    set_widths(t, column_widths([header, *rows]))
    gap = doc.add_paragraph()
    gap.paragraph_format.space_after, gap.paragraph_format.line_spacing = Pt(0), Pt(7)


def glance(doc, lines):
    t = doc.add_table(1, 1)
    borders(t, left=(TEAL, 36))
    margins(t, 0.28, 0.4, 0.2)
    cell = t.cell(0, 0)
    shade(cell, PALE)
    p = cell.paragraphs[0]
    run = p.add_run("At a glance")
    run.bold, run.font.color.rgb = True, RGBColor.from_string(TEAL)
    p.paragraph_format.space_after = Pt(4)
    for line in lines:
        write(cell.add_paragraph(), line).paragraph_format.space_after = Pt(4)
    for p in cell.paragraphs:
        p.paragraph_format.keep_with_next = True
    set_widths(t, [WIDTH])


def chart(doc, name, caption, alt, values, folder):
    doc.add_paragraph(caption, style="Caption")
    p = doc.add_paragraph()
    p.add_run().add_picture(str(CHARTS[name](values, folder / f"{name}.png")), width=Cm(16.4))
    pr = p._p.find(".//" + qn("wp:docPr"))
    pr.set("descr", alt)
    pr.set("title", caption)


def heading(doc, text, level, number=None):
    h = doc.add_heading(text, level)
    if number:
        h.paragraph_format.page_break_before = number == 1
        h._p.insert(1, el("w:bookmarkStart", id=number, name=f"section{number}"))
        h._p.append(el("w:bookmarkEnd", id=number))


def add_section(doc, number, text, values, folder):
    blocks = [b for b in re.split(r"\n\s*\n", text.strip())]
    for block in blocks:
        lines = block.split("\n")
        first = lines[0]
        if m := re.match(r"(#+) (.+)", first):
            heading(doc, m[2], len(m[1]), number if len(m[1]) == 1 else None)
        elif first.startswith("> "):
            glance(doc, [x[2:] for x in lines])
        elif first.startswith("@"):
            command, *rest = first[1:].split(" | ")
            kind, name = command.split()
            if kind == "table":
                doc.add_paragraph(rest[0], style="Caption")
                data_table(doc, *TABLES[name](values))
            else:
                chart(doc, name, rest[0], rest[1], values, folder)
        elif first.startswith("|"):
            rows = [[c.strip() for c in x.strip("|").split("|")] for x in lines]
            data_table(doc, rows[0], rows[2:])
        elif first.startswith("- "):
            for x in lines:
                write(doc.add_paragraph(style="List Bullet"), x[2:])
        elif re.match(r"\d+\. ", first):
            num = numbering(doc, "%1.", 397)
            for x in lines:
                p = write(doc.add_paragraph(style="List Number"), x.split(" ", 1)[1])
                p._p.get_or_add_pPr().get_or_add_numPr().get_or_add_numId().val = num
        else:
            write(doc.add_paragraph(), " ".join(lines))


def front(doc, titles, values):
    if LOGO.exists():
        p = doc.add_paragraph()
        p.paragraph_format.space_before = Pt(70)
        p.add_run().add_picture(str(LOGO), width=Cm(6.5))
        p._p.find(".//" + qn("wp:docPr")).set("descr", "IQRA logo: an open book, with the line Clear Islamic ethics for modern leaders")
    doc.add_paragraph("IQRA go-to-market book", style="Title")
    p = doc.add_paragraph(render("How IQRA launches as a paid app, what it costs, and what has to go right. {{first_month_name|text}} to {{last_month_name|text}}.", values))
    p.paragraph_format.space_after = Pt(26)
    t = doc.add_table(1, 3)
    borders(t, top=(TEAL, 12), insideV=(LINE, 6))
    margins(t, 0.3, 0.3, 0.2)
    for cell, (big, small) in zip(t.rows[0].cells, (
            ("{{peak_cash_base|usd0}}", "cash needed ({{peak_cash_base|sgd0}})"),
            ("{{loss_base|usd0}}", "loss over the forecast ({{loss_base|sgd0}})"),
            ("{{what_breakeven_installs|int}}", "free installs a month to break even"))):
        p = cell.paragraphs[0]
        run = p.add_run(render(big, values).capitalize())
        run.bold, run.font.size, run.font.color.rgb = True, Pt(21), RGBColor.from_string(TEAL)
        p.paragraph_format.space_after = Pt(2)
        cell.add_paragraph(render(small, values), style="Cell")
    set_widths(t, [WIDTH / 3] * 3)
    p = doc.add_paragraph(render("Vantward Solutions Pte Ltd, Singapore. Figures as of {{what_date|text}}, in US dollars unless marked S$. Break-even is over the whole {{n_months|int}}-month forecast, once every country is open.", values))
    p.paragraph_format.space_before = Pt(120)
    p.runs[0].font.color.rgb = RGBColor.from_string(MUTED)
    p = doc.add_paragraph()
    p.paragraph_format.page_break_before = True
    run = p.add_run("Contents")
    run.bold, run.font.size, run.font.color.rgb = True, Pt(21), RGBColor.from_string(TEAL)
    p.paragraph_format.space_after = Pt(12)
    for i, title in enumerate(titles, 1):
        p = doc.add_paragraph()
        p.paragraph_format.tab_stops.add_tab_stop(Cm(1.1))
        p.add_run(f"{i}\t").bold = True
        link(p, title, anchor=f"section{i}")
        p.paragraph_format.space_after = Pt(7)
    p = write(doc.add_paragraph(), "**Short of time?** Read section 1, then the At a glance box at the top of each section.")
    p.paragraph_format.space_before = Pt(16)


def build_docx(path: Path, values: dict | None = None) -> None:
    values = load_values() if values is None else values
    if stale := stale_claims(values):
        raise ValueError("The workbook has changed and these sentences are no longer true. Rewrite them, then update build/claims.py:\n- " + "\n- ".join(stale))
    texts = [render(f.read_text(), values) for f in sorted(NARRATIVE.glob("*.md"))]
    doc = Document()
    set_up(doc)
    doc.core_properties.title, doc.core_properties.author, doc.core_properties.comments = "IQRA go-to-market book", "IQRA", ""
    front(doc, [t.split("\n", 1)[0].removeprefix("# ") for t in texts], values)
    with tempfile.TemporaryDirectory() as d:
        for i, text in enumerate(texts, 1):
            add_section(doc, i, text, values, Path(d))
    doc.save(path)


if __name__ == "__main__":
    out = ROOT / "IQRA_GTM_Book.docx"
    build_docx(out)
    print(out)
