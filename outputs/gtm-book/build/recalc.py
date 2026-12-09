"""Recalculate the workbook without Excel, and store the results beside the formulas."""
import re
import zipfile
from pathlib import Path
from typing import Callable

import formulas
import openpyxl
from lxml import etree

NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
CNS = "http://schemas.openxmlformats.org/drawingml/2006/chart"
CELL_KEY = re.compile(r"^'?\[[^\]]*\](.+?)'?!([A-Z]+[0-9]+)$")


class FormulaError(Exception):
    """Cells that evaluate to an Excel error."""


def _plain(v):
    """numpy scalars -> Python; blank -> None; Excel errors -> '#DIV/0!' style strings."""
    v = v.item() if hasattr(v, "item") else v
    if isinstance(v, (bool, int, float)):
        return v
    return None if v is None or type(v).__name__ == "XlBlank" else str(v)


def evaluate(path: Path) -> dict[tuple[str, str], object]:
    """{(sheet, cell): value} for every non-empty cell. Raises FormulaError listing error cells."""
    path = Path(path)
    sheets = {n.upper(): n for n in openpyxl.load_workbook(path, read_only=True).sheetnames}
    solution = formulas.ExcelModel().loads(str(path)).finish().calculate()
    cells = {}
    for key, val in solution.items():
        m = CELL_KEY.match(str(key))
        if m and hasattr(val, "value"):
            cells[sheets[m[1].replace("''", "'").upper()], m[2]] = _plain(val.value[0, 0])
    bad = [f"{s}!{c} {v}" for (s, c), v in cells.items()
           if isinstance(v, str) and re.match(r"#(N/A|[A-Z]+[/A-Z0-9]*[!?])$", v)]
    if bad:
        raise FormulaError("; ".join(sorted(bad)))
    return cells


def shape_outputs(read: Callable[[str], list[list]], names) -> dict:
    """Defined names -> values in the shape compute() uses: numbers, 14-month lists, country tables.
    `read(name)` returns the named range as rows."""
    out = {}
    for name in names:
        if name.startswith("in_"):
            continue
        rows = read(name)
        flat = [v for row in rows for v in row]
        if name == "country_scores":
            out[name] = [dict(zip(["iso2", "band", "score", "rank", "wave", "live_month"], r)) for r in rows]
        else:
            out[name] = flat[0] if len(flat) == 1 else flat
    if "waves" in out:
        out["waves"] = dict(zip([r["iso2"] for r in out["country_scores"]], out["waves"]))
    return out


def outputs_from(path: Path, cells: dict) -> dict:
    wb = openpyxl.load_workbook(path)

    def read(name):
        (sheet, ref), = wb.defined_names[name].destinations
        block = wb[sheet][ref.replace("$", "")]
        rows = block if isinstance(block, tuple) else ((block,),)
        return [[cells.get((sheet, c.coordinate)) for c in row] for row in rows]
    return shape_outputs(read, set(wb.defined_names))


def recalc(path: Path) -> dict:
    """Every output's value, freshly calculated from the workbook's formulas."""
    return outputs_from(path, evaluate(path))


# ------------------------------------------------------------------------------------- stored values

def _store_cells(xml: bytes, sheet: str, cells: dict) -> bytes:
    root = etree.fromstring(xml)
    for c in root.iter(f"{{{NS}}}c"):
        if c.find(f"{{{NS}}}f") is None:
            continue
        for old in c.findall(f"{{{NS}}}v"):
            c.remove(old)
        val = cells.get((sheet, c.get("r")))
        c.attrib.pop("t", None)
        if isinstance(val, bool):
            c.set("t", "b")
            val = int(val)
        elif val is None or isinstance(val, str):
            c.set("t", "str")
            val = val or ""
        etree.SubElement(c, f"{{{NS}}}v").text = val if isinstance(val, str) else repr(val)
    return etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True)


def _store_chart(xml: bytes, cells: dict) -> bytes:
    """Charts also keep a copy of their data, so previews can draw them."""
    root = etree.fromstring(xml)
    for ref in [*root.iter(f"{{{CNS}}}numRef"), *root.iter(f"{{{CNS}}}strRef")]:
        kind = "num" if ref.tag.endswith("numRef") else "str"
        sheet, rng = ref.find(f"{{{CNS}}}f").text.rsplit("!", 1)
        sheet = sheet.strip("'").replace("''", "'")
        c1, r1, c2, r2 = openpyxl.utils.range_boundaries(rng.replace("$", ""))
        vals = [cells.get((sheet, f"{openpyxl.utils.get_column_letter(c)}{r}"))
                for r in range(r1, r2 + 1) for c in range(c1, c2 + 1)]
        for old in ref.findall(f"{{{CNS}}}{kind}Cache"):
            ref.remove(old)
        cache = etree.SubElement(ref, f"{{{CNS}}}{kind}Cache")
        if kind == "num":
            etree.SubElement(cache, f"{{{CNS}}}formatCode").text = "General"
        etree.SubElement(cache, f"{{{CNS}}}ptCount").set("val", str(len(vals)))
        for i, v in enumerate(vals):
            if v is not None:
                pt = etree.SubElement(cache, f"{{{CNS}}}pt")
                pt.set("idx", str(i))
                etree.SubElement(pt, f"{{{CNS}}}v").text = str(v)
    return etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True)


def store_values(path: Path, cells: dict) -> None:
    """Write each computed value into the xlsx beside its formula; formulas and styles stay as they are."""
    path = Path(path)
    wb = openpyxl.load_workbook(path, read_only=True)
    parts = {f"xl/worksheets/sheet{i}.xml": n for i, n in enumerate(wb.sheetnames, 1)}  # openpyxl's numbering
    with zipfile.ZipFile(path) as z:
        files = [(i, z.read(i)) for i in z.infolist()]
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        for info, data in files:
            if info.filename in parts:
                data = _store_cells(data, parts[info.filename], cells)
            elif re.match(r"xl/charts/chart\d+\.xml$", info.filename):
                data = _store_chart(data, cells)
            z.writestr(info, data)
