import json
from pathlib import Path

import pytest

from build.inputs import GROUPS, OVERRIDES, Input, inputs_dict, load_inputs
from build.research_schema import load_research

ROOT = Path(__file__).resolve().parent.parent


def test_all_model_keys_resolve():
    ref = pytest.importorskip("build.model_ref")
    missing = [k for k in ref.REQUIRED_KEYS if k not in inputs_dict()]
    assert not missing, missing


def test_assumptions_are_labelled():
    for i in load_inputs():
        if i.kind == "assumption":
            assert i.source.startswith("assumption:"), i.key


def test_founder_facts():
    d = inputs_dict()
    assert d["incorporation"] == "2026-02"
    assert d["gst_registered"] is False
    assert d["cost_per_answer_measured"] == 0.0245


def test_every_input_complete_and_unique():
    ins = load_inputs()
    assert all(isinstance(i, Input) for i in ins)
    keys = [i.key for i in ins]
    assert len(keys) == len(set(keys))
    for i in ins:
        assert i.label and i.unit and i.source and i.checked, i.key
        assert i.sheet_group in GROUPS, (i.key, i.sheet_group)
        assert i.kind in {"sourced", "assumption", "founder"}


def test_bool_flags_stay_bool_and_dict_excluded():
    d = inputs_dict()
    assert d["store_collects_vat_id"] is True
    assert "annual_filing_costs_sgd" not in d
    assert d["accounting_tax_filing_sgd_year"] == 2250


def test_derived_values_match_research():
    r = load_research(ROOT / "research")
    d = inputs_dict()
    assert d["refund_rate"] == r["refund_rate_benchmark"]["value"]
    assert d["storage_gib_now"] == r["implied_storage_gib"]["value"]
    assert d["aws_credits_usd_scenario"] == r["aws_activate_founders_credit_usd"]["value"]


def test_band_map_and_weights():
    d = inputs_dict()
    bands = {k: v for k, v in d.items() if k.startswith("band_")}
    assert len(bands) == 15 and set(bands.values()) == {"hi", "mid", "low"}
    assert abs(sum(d[k] for k in ("w_muslim_pop", "w_smartphone", "w_ppp", "w_inv_cpi")) - 1) < 1e-9


def test_collision_rejected(tmp_path):
    from build.inputs import merge
    a = {"x": {"key": "x", "value": 1, "unit": "u", "source_url": "https://a", "checked": "2026-12-03", "confidence": "high", "note": ""}}
    with pytest.raises(ValueError):
        merge(a, a, overrides=set())
    assert merge(a, a, overrides={"x"})


def test_research_labels_are_plain_english():
    from build.inputs import COUNTRIES, _family
    for i in load_inputs():
        if i.kind != "sourced":
            continue
        assert i.label != " ".join(i.key.split("_")).capitalize(), i.key
        assert i.label.lower() != " ".join(i.key.split("_")), i.key
        fam, iso = _family(i.key)
        if fam:
            assert f"({iso.upper()})" in i.label and COUNTRIES[iso] in i.label, i.key


def test_unknown_research_key_raises():
    from build.inputs import _group, _label
    with pytest.raises(ValueError, match="mystery_key"):
        _group("mystery_key")
    with pytest.raises(ValueError, match="mystery_key"):
        _label("mystery_key")
