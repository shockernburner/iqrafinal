"""Measure text as Excel draws it, to set row heights and to find cells that would be cut off."""
import re
from functools import lru_cache
from pathlib import Path

from openpyxl.utils import get_column_letter as L
from PIL import ImageFont

ARIAL = Path("/System/Library/Fonts/Supplemental")


@lru_cache(None)
def _font(size, bold):
    path = ARIAL / ("Arial Bold.ttf" if bold else "Arial.ttf")
    if not path.exists():  # wider than Arial, so the estimate stays on the safe side
        from matplotlib import font_manager
        path = font_manager.findfont("DejaVu Sans:bold" if bold else "DejaVu Sans")
    return ImageFont.truetype(str(path), 100), size / 72 * 96 / 100


def text_px(text, size=10, bold=False):
    f, scale = _font(size, bold)
    return f.getlength(str(text)) * scale * 1.04


def wrapped_lines(text, width_px, size, bold):
    n = 0
    for para in str(text).split("\n"):
        line, n = "", n + 1
        for word in para.split(" "):
            trial = f"{line} {word}" if line else word
            if line and text_px(trial, size, bold) > width_px:
                line, n = word, n + 1
            else:
                line = trial
        n += int(text_px(line, size, bold) // width_px) if text_px(line, size, bold) > width_px else 0  # long URLs
    return n


def shown(value, fmt):
    """The text Excel shows for a value (only the formats this workbook uses)."""
    if isinstance(value, bool) or isinstance(value, str) or fmt in ("General", "@"):
        return f"{value:.8g}" if isinstance(value, float) else str(value)
    parts = fmt.split(";")
    if value == 0 and len(parts) > 2 and re.fullmatch(r'"[^"]*"', parts[2]):  # a zero shown as words, such as "Never"
        return parts[2].strip('"')
    sign = "-" if value < 0 and len(parts) > 1 else ""
    body = re.sub(r"\[[^\]]*\]", "", parts[0])
    pre = "".join(re.findall(r'"([^"]*)"', body)) + ("$" if "$" in re.sub(r'"[^"]*"', "", body) else "")
    core = re.sub(r'"[^"]*"|[$%]', "", body)
    dec = core.split(".")[1] if "." in core else ""
    num = f"{abs(value) * (100 if '%' in body else 1):{',' if ',' in core else ''}.{len(dec)}f}"
    for _ in range(dec.count("#")):
        num = num[:-1] if num.endswith("0") else num
    return f"{sign}{pre}{num}{'%' if '%' in body else ''}"


def _layout(wb, values):
    """(sheet, cell, shown text, width in px of the cell or its merged range) for every filled cell."""
    for ws in wb:
        merged = {m.start_cell.coordinate: m for m in ws.merged_cells.ranges}
        px = lambda c: (ws.column_dimensions[L(c)].width or 13) * 7 + 5
        for row in ws.iter_rows():
            for c in row:
                v = values(ws.title, c)
                if v in (None, ""):
                    continue
                m = merged.get(c.coordinate)
                last = m.max_col if m else c.column
                yield ws, c, shown(v, c.number_format), sum(px(k) for k in range(c.column, last + 1)), last, v


def fit_rows(wb, values):
    """Make every row tall enough for its wrapped text."""
    need = {}
    for ws, c, text, width, _, _ in _layout(wb, values):
        n = wrapped_lines(text, width - 8, c.font.sz, c.font.b) if c.alignment.wrap_text else 1
        key = ws.title, c.row
        need[key] = max(need.get(key, 0), n * c.font.sz * 1.3 + 4)
    for (sheet, row), h in need.items():
        wb[sheet].row_dimensions[row].height = min(409, max(16, round(h, 1)))


def layout_problems(wb, values):
    """Numbers that would show as ##### and text that would be cut off."""
    out = []
    for ws, c, text, width, last, v in _layout(wb, values):
        size, bold = c.font.sz, c.font.b
        need = text_px(text, size, bold) + 6
        if isinstance(v, (int, float)) and not isinstance(v, bool):
            if need > width and c.number_format != "General":
                out.append((ws.title, c.coordinate, text, "#####"))
        elif c.alignment.wrap_text:
            h = wrapped_lines(text, width - 8, size, bold) * size * 1.25
            if h > (ws.row_dimensions[c.row].height or 15) + 1:
                out.append((ws.title, c.coordinate, text[:60], "row too short"))
        elif need > width:  # overflows to the right only while the next cells are empty
            k, room = last + 1, width
            while room < need and k <= last + 30 and values(ws.title, ws.cell(c.row, k)) in (None, ""):
                room += (ws.column_dimensions[L(k)].width or 13) * 7 + 5
                k += 1
            if room < need or c.alignment.horizontal in ("right", "center"):
                out.append((ws.title, c.coordinate, text[:60], "cut off"))
    return out
