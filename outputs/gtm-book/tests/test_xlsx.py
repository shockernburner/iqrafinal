"""The workbook must reproduce model_ref.compute() from live formulas, and be readable as it opens."""
import math
import re
import shutil
from pathlib import Path

import openpyxl
import pytest

from build.inputs import COUNTRIES, inputs_dict, load_inputs
from build.model_ref import ISO, breakeven_subs, compute, trace

ROOT = Path(__file__).resolve().parent.parent
BOOK = ROOT / "IQRA_GTM_Book.xlsx"
SHEETS = ["Worst case", "Dashboard", "Break-even", "Inputs", "Unit costs", "Pricing", "Countries", "P&L Haiku", "P&L Mixed", "P&L Sonnet",
          "Money flow & tax", "API", "Scenarios", "Marketing plan", "Sources & checks"]
ALLOWED = {"SUM", "SUMPRODUCT", "MIN", "MAX", "IF", "AND", "OR", "ROUND", "ROUNDUP", "CEILING", "INDEX", "MATCH",
           "TEXT", "DATEVALUE", "DAY"}  # the last three only format text on the Worst case sheet


@pytest.fixture(scope="session")
def book(tmp_path_factory):
    from build.build_xlsx import build_workbook
    path = tmp_path_factory.mktemp("xlsx") / "book.xlsx"
    build_workbook(path)
    return path


@pytest.fixture(scope="session")
def wb(book):
    return openpyxl.load_workbook(book)


@pytest.fixture(scope="session")
def wb_values(book):
    return openpyxl.load_workbook(book, data_only=True)


@pytest.fixture(scope="session")
def recalculated(book):
    from build.recalc import recalc
    return recalc(book)


def close(a, b):
    if isinstance(b, (list, tuple)):
        return len(a) == len(b) and all(close(x, y) for x, y in zip(a, b))
    if isinstance(b, dict):
        return set(a) == set(b) and all(close(a[k], b[k]) for k in b)
    if isinstance(b, str):
        return a == b
    return not isinstance(a, str) and a is not None and math.isclose(a, b, rel_tol=1e-4, abs_tol=1e-6)


def mismatches(got, want):
    return {k: (got.get(k), v) for k, v in want.items() if k not in got or not close(got[k], v)}


def named_cells(wb, name):
    """Cells of a defined name, row by row."""
    (sheet, ref), = wb.defined_names[name].destinations
    cells = wb[sheet][ref.replace("$", "")]
    return [[cells]] if not isinstance(cells, tuple) else [list(r) for r in cells]


def with_inputs(src, dst, changes):
    """A copy of the workbook with the yellow cells changed, as the founder would."""
    shutil.copy(src, dst)
    w = openpyxl.load_workbook(dst)
    for key, value in changes.items():
        named_cells(w, f"in_{key}")[0][0].value = value
    w.save(dst)
    return dst


def calc_cells(wb):
    for ws in wb:
        if ws.title not in ("Inputs", "Sources & checks"):
            for row in ws.iter_rows():
                yield from ((ws.title, c) for c in row if c.value is not None)


def test_sheets_in_order(wb):
    assert wb.sheetnames[:len(SHEETS)] == SHEETS


def test_every_input_and_output_has_a_name(wb):
    want = {f"in_{i.key}" for i in load_inputs()} | set(compute(inputs_dict()))
    assert not want - set(wb.defined_names)


def test_recalc_matches_reference_model(recalculated):
    """recalc() raises FormulaError if any cell is an Excel error."""
    assert mismatches(recalculated, compute(inputs_dict())) == {}


def test_recalc_reports_error_cells(tmp_path):
    from build.recalc import FormulaError, recalc
    w = openpyxl.Workbook()
    w.active["B2"] = "=1/0"
    w.save(tmp_path / "bad.xlsx")
    with pytest.raises(FormulaError, match="B2"):
        recalc(tmp_path / "bad.xlsx")


LIVE = {
    # the founder's most likely edits
    "prices": dict(price_ceiling_plus_hi=12.99, organic_installs_month=6000, cost_per_answer_measured=0.012,
                   usd_sgd=1.35, target_margin=0.4),
    # cheap ads: paid spend passes, the hire starts, RevenueCat and tax are paid, launch moves
    "growth": dict(launch_month="2027-01", free_to_paid_conv=0.14, organic_installs_month=30000,
                   cost_per_answer_measured=0.004, hire_threshold_subs=500, apple_payout_lag_days=20,
                   google_payout_lag_days=50, scholar_review_usd_month=250, team_premium_accounts=45,
                   startup_exemption_years=1, cit_rebate_ya2027=0.5, cit_rebate_cap_sgd_ya2027=40000,
                   monthly_churn=0.05, storage_gib_now=60, push_ad_budget_usd_month=4000, ad_budget_wave2_usd_month=2500),
    # every switch flipped, countries regrouped, later launch, credits on
    "switches": dict(launch_month="2027-04", price_at_market=False, price_covers_free_users=False,
                     aws_bedrock_credit_eligible=False, aws_credits_usd_scenario=900,
                     aws_activate_credit_validity_months=4, replit_credits_available_to_iqra=25, band_tr="hi",
                     band_sg="low", store_collects_vat_sg=True, wave_size=3, wave2_start_month=2,
                     wave3_start_month=5, w_muslim_pop=0.2, w_ppp=0.45, api_start_month=3, web_share_of_subs=0.4,
                     price_mult_mid=1.5, haiku_share_mixed=0.9, replit_90d_storage=40, refund_rate=0.06, apple_fee_standard=0.25, worst_usage_multiplier=3),
    # the break-even month table: the worst case has no number that is enough
    "impossible": dict(free_to_paid_conv=0.001),
    "voice": dict(voice_min_per_month_premium=300),
    # the worst case: cheaper prices, no GST, a dearer measured Sonnet, fewer subscribers in the example
    "worst": dict(wc_price_plus_m=4.99, wc_include_gst=False, wc_vat=0.1, wc_store_fee=0.15, cost_per_answer_measured=0.03,
                  wc_example_subs=50, wc_airwallex_inward_fee_sgd=0, wc_bd_dividend_tax_pct=0.15),
    # the worst case where Sonnet pays its way
    "worst_sonnet_pays": dict(wc_price_plus_m=29.99, wc_price_plus_y=299.99, wc_price_premium_m=39.99, wc_price_premium_y=399.99,
                              wc_api_price_per_1k=60),
}


@pytest.mark.parametrize("case", LIVE)
def test_workbook_is_live(book, tmp_path, case):
    """Changing inputs in a copy gives what the reference model gives for the same changes."""
    from build.recalc import recalc
    copy = with_inputs(book, tmp_path / "copy.xlsx", LIVE[case])
    want = compute(inputs_dict() | LIVE[case])
    assert mismatches(recalc(copy), want) == {}
    assert mismatches(compute(inputs_dict()), want), "the changes must matter, or this proves nothing"


def test_calc_sheets_have_no_hardcoded_numbers(wb):
    """Only exceptions: month-number column headings (number format 'M'0) and the founder's own case on Break-even."""
    own = {("Break-even", named_cells(wb, n)[0][0].coordinate) for n in TRY_CELLS}
    bad = [(s, c.coordinate, c.value) for s, c in calc_cells(wb)
           if isinstance(c.value, (int, float)) and (s, c.coordinate) not in own and not c.number_format.startswith('"M"')]
    assert bad == []


TRY_CELLS = ("try_fee", "try_use", "try_hires", "try_profit", "try_free_use")


@pytest.mark.parametrize("own", [(0.3, 1.5, 2, 3000, 2), (0.15, 1, 0, 0, 1), (0.15, 40, 0, 0, 1)], ids=["bigger", "as built", "impossible"])
def test_own_case_is_live(book, tmp_path, own):
    """The yellow cells on Break-even give what the reference model gives."""
    from build.recalc import evaluate, outputs_from
    path = tmp_path / "copy.xlsx"
    w = openpyxl.load_workbook(book)
    for name, value in zip(TRY_CELLS, own):
        cell = named_cells(w, name)[0][0]
        assert cell.fill.fgColor.rgb == "FFFFFF00" and cell.font.color.rgb == "FF0000FF"
        cell.value = value
    w.save(path)
    cells = evaluate(path)
    got, inp = outputs_from(path, cells), inputs_dict()
    want = breakeven_subs(inp, trace(inp), *own)
    assert close([got[f"try_{k}"] for k in want], list(want.values()))
    shown = [v for (s, c), v in cells.items() if s == "Break-even" and c.startswith("B")]
    assert (want["subs"] or "No number is enough") in shown
    assert mismatches(got, compute(inp)) == {}, "the four cases must not move"


def test_only_allowed_functions(wb):
    used = set()
    for ws in wb:
        for row in ws.iter_rows():
            for c in row:
                if c.data_type == "f":
                    used |= set(re.findall(r"([A-Z][A-Z0-9.]*)\(", re.sub(r'"[^"]*"', "", c.value)))
    assert used <= ALLOWED


def test_inputs_are_styled_and_sourced(wb):
    ws = wb["Inputs"]
    head = {c.value: c.column for row in ws.iter_rows(max_row=10) for c in row if c.value}
    for i in load_inputs():
        cell = named_cells(wb, f"in_{i.key}")[0][0]
        assert cell.parent.title == "Inputs" and cell.value == i.value, i.key
        assert cell.fill.fgColor.rgb == "FFFFFF00" and cell.font.color.rgb == "FF0000FF", i.key
        assert ws.cell(cell.row, head["Source"]).value and ws.cell(cell.row, head["Date checked"]).value, i.key


def test_full_calc_on_load(wb):
    assert wb.calculation.fullCalcOnLoad is True


def test_cached_values_sit_beside_formulas(wb, wb_values):
    """Quick Look, phones and previews show stored values; Excel keeps the formulas."""
    from build.recalc import shape_outputs
    got = shape_outputs(lambda name: [[c.value for c in row] for row in named_cells(wb_values, name)],
                        set(wb_values.defined_names))
    assert mismatches(got, compute(inputs_dict())) == {}
    for ws in wb:
        for row in ws.iter_rows():
            for c in row:
                if c.data_type == "f":
                    v = wb_values[ws.title][c.coordinate].value
                    assert v is not None or '""' in c.value, (ws.title, c.coordinate)
    for name in compute(inputs_dict()):
        assert str(named_cells(wb, name)[0][-1].value).startswith("="), name


def test_committed_workbook_is_current():
    """The file in the repo holds today's model, not an earlier build."""
    from build.recalc import shape_outputs
    w = openpyxl.load_workbook(BOOK, data_only=True)
    got = shape_outputs(lambda name: [[c.value for c in row] for row in named_cells(w, name)], set(w.defined_names))
    assert mismatches(got, compute(inputs_dict())) == {}


def test_country_tables_match(recalculated):
    got, want = recalculated, compute(inputs_dict())
    assert [r["iso2"] for r in got["country_scores"]] == ISO
    assert close(got["country_scores"], want["country_scores"]) and got["waves"] == want["waves"]


def test_dashboard_never_shows_a_floor_as_a_price(wb_values):
    ws, o = wb_values["Dashboard"], compute(inputs_dict())
    text = {str(c.value) for row in ws.iter_rows() for c in row if c.value is not None}
    assert "not sold" in text and "not within the forecast" in text
    assert not any("smartphone" in t.lower() or t.endswith("of installs subscribe") for t in text)
    for tier in ("plus", "premium"):
        for band, group in (("hi", "higher"), ("mid", "middle"), ("low", "lower")):
            row = next(r for r in ws.iter_rows() if r[0].value == f"{tier.title()}, {group}-income countries")
            for col, p in ((1, ""), (3, "mixed_"), (5, "sonnet_")):
                sold = o[f"{p}{'premium_' if tier == 'premium' else ''}sellable_{band}"]
                assert row[col].value == (o[f"{p}price_{tier}_m_{band}"] if sold else "not sold")
                assert row[col + 1].value == o[f"{p}floor_{tier}_m_{band}"]


def test_founder_sheets_use_plain_english(wb_values):
    for sheet in ("Worst case", "Dashboard", "Break-even", "Marketing plan"):
        for row in wb_values[sheet].iter_rows():
            for c in row:
                if isinstance(c.value, str):
                    assert not re.search(r"\b(hi|mid|low|floor|MAU|ARPU|LTV)\b|_[a-z]", c.value), (sheet, c.value)


CPI_UP = {k: v * 1.15 for k, v in inputs_dict().items() if re.fullmatch(r"cpi_(android|ios)_..", k)}


@pytest.mark.parametrize("changes", [{}, {"free_to_paid_conv": 0.05}, {"free_to_paid_conv": 0.05, **CPI_UP}],
                         ids=["today", "conversion 5%", "conversion 5%, ads 15% dearer"])
def test_ad_advice_agrees_with_the_numbers(book, tmp_path, changes):
    """Every verdict on Marketing plan is the one the model acts on, also after the founder changes inputs."""
    from build.recalc import evaluate, outputs_from
    path = with_inputs(book, tmp_path / "copy.xlsx", changes)
    cells = evaluate(path)
    inp = inputs_dict() | changes
    assert mismatches(outputs_from(path, cells), compute(inp)) == {}
    text = lambda c, r: cells.get(("Marketing plan", f"{c}{r}"))
    at = {text("A", r): r for r in range(40, 0, -1)}
    said = " ".join(str(v) for (sheet, _), v in cells.items() if sheet == "Dashboard")
    assert (f"INPUTS CHANGED SINCE: {len(changes)}," if changes else "No input has changed since") in said
    for case, label in (("haiku", "The plan: Claude Haiku"), ("mixed", "Mix of Haiku and Sonnet"),
                        ("sonnet", "The earlier AI model: Claude Sonnet")):
        n = sum(c["ad_pass"] for c in trace(inp, case)["countries"]["rows"])
        rows = trace(inp, case)["countries"]["rows"]
        test = [COUNTRIES[c["iso2"]] for c in rows if 0 < c["wave"] and c["live_month"] <= 3 and not c["ad_pass"]
                and 0 < c["blended_cpi"] <= inp["ad_test_max_ratio"] * c["ad_limit"]]
        said = text("B", at[label])
        assert said.startswith(f"Yes, in {n} of" if n else "No paid ads"), label
        assert said.endswith(f" in {', '.join(test)}.") if test else "test" not in said, label
    plan = trace(inp, "haiku")
    for c in plan["countries"]["rows"]:
        r = at[COUNTRIES[c["iso2"]]]
        assert close([text("B", r), text("C", r)], [c["blended_cpi"], c["ad_limit"]])
        near = c["ad_limit"] > 0 and c["blended_cpi"] <= inp["ad_test_max_ratio"] * c["ad_limit"]
        want = "Not sold" if not c["wave"] else "Run ads" if c["ad_pass"] else "Not yet: test first" if near else "No"
        assert text("D", r) == want and (" to " in text("E", r)) == bool(c["ad_pass"]), c["iso2"]


def test_what_has_to_be_true_is_the_models_answer(wb, wb_values):
    from build.xl_whatif import CONVERSIONS, INSTALLS
    no_ads = inputs_dict() | {f"ad_budget_wave{w}_usd_month": 0 for w in (1, 2, 3)}
    get = lambda n: named_cells(wb_values, n)[0][0].value
    for i, conv in enumerate(CONVERSIONS):
        for j, inst in enumerate(INSTALLS):
            o = compute(no_ads | {"free_to_paid_conv": conv, "organic_installs_month": inst})
            assert close([get(f"what_{k}_{i}_{j}") for k in ("conv", "inst", "profit", "month")],
                         [conv, inst, o["y1_profit_after_tax_base"], o["breakeven_month_base"]])
    assert close(get("what_profit_0_0"), compute(inputs_dict())["y1_profit_after_tax_base"])  # the Dashboard headline
    n = get("what_breakeven_installs")
    profit = lambda x: compute(no_ads | {"organic_installs_month": x})["y1_profit_after_tax_base"]
    assert n % 100 == 0 and profit(n) >= 0 > profit(n - 100)
    text = " ".join(str(c.value) for row in wb_values["Dashboard"].iter_rows() for c in row)
    assert "No input has changed since" in text and f"about {n} free installs" in text


def test_charts_load_and_carry_their_data(book):
    import warnings
    import zipfile
    with warnings.catch_warnings():
        warnings.simplefilter("error")
        assert len(openpyxl.load_workbook(book)["Dashboard"]._charts) == 3
    with zipfile.ZipFile(book) as z:
        for n in (n for n in z.namelist() if n.startswith("xl/charts/chart")):
            xml = z.read(n).decode()
            assert xml.count("Cache>") > 0 and xml.count("<f>") + xml.count(":f>") > 0, n


def test_nothing_is_cut_off(wb, wb_values):
    from build.xl_text import layout_problems
    assert layout_problems(wb, lambda sheet, c: wb_values[sheet][c.coordinate].value) == []


def test_check_log_comes_from_its_file(wb_values):
    import json
    log = json.loads((ROOT / "build" / "check_log.json").read_text())
    ws = wb_values["Sources & checks"]
    shown = {ws[f"A{r}"].value: (ws[f"B{r}"].value, ws[f"D{r}"].value) for r in range(1, ws.max_row + 1)}
    assert all(shown.get(e["check"]) == (e["result"], e["notes"]) for e in log) and len(log) == 6


def test_worst_case_leads_and_says_never(wb, wb_values):
    """The workbook opens on the worst case, and a package that can never pay shows Never with the price it would need."""
    from build.xl_text import shown
    assert wb.sheetnames[0] == "Worst case" and wb.active.title == "Worst case"
    ws, o = wb_values["Worst case"], compute(inputs_dict())
    row = next(r for r in ws.iter_rows() if r[0].value == "Plus, monthly")
    sonnet, haiku, price = row[2], row[3], row[4]
    assert shown(sonnet.value, wb["Worst case"][sonnet.coordinate].number_format) == "Never"
    assert haiku.value == o["wc_haiku_plus_m_subs"] > 0 and price.value == o["wc_sonnet_plus_m_price0"]
    text = " ".join(str(c.value) for r in ws.iter_rows() for c in r if c.value is not None)
    assert "Not yet confirmed: that Apple and Google pay into an Airwallex account" in text
    assert "Confirm with your Singapore accountant" in text and "Confirm with both accountants" in text
