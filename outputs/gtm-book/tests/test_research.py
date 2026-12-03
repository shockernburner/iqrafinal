import json
import re
from pathlib import Path

import pytest

from build.required_keys import REQUIRED_KEYS
from build.research_schema import load_research

RESEARCH = Path(__file__).resolve().parent.parent / "research"
FIELDS = {"key", "value", "unit", "source_url", "checked", "confidence", "note"}


def test_every_record_has_source_and_date():
    data = load_research(RESEARCH)
    for key, r in data.items():
        assert set(r) == FIELDS, key
        assert r["source_url"].startswith("https://") or r["note"].startswith("assumption:"), key
        assert re.fullmatch(r"\d{4}-\d{2}-\d{2}", r["checked"]), key
        assert r["confidence"] in {"high", "medium", "low"}, key


@pytest.mark.parametrize("fname", sorted(REQUIRED_KEYS))
def test_required_keys_present(fname):
    records = json.loads((RESEARCH / f"{fname}.json").read_text())
    have = {r["key"] for r in records}
    missing = [k for k in REQUIRED_KEYS[fname] if k not in have]
    assert not missing, missing


def _rec(key):
    return {"key": key, "value": 1, "unit": "x", "source_url": "https://a.b",
            "checked": "2026-12-03", "confidence": "high", "note": ""}


def test_no_duplicate_keys(tmp_path):
    (tmp_path / "a.json").write_text(json.dumps([_rec("k1"), _rec("k2")]))
    (tmp_path / "b.json").write_text(json.dumps([_rec("k2")]))
    with pytest.raises(ValueError, match="k2"):
        load_research(tmp_path)


def test_rejects_bad_schema(tmp_path):
    bad = _rec("k1"); del bad["unit"]
    (tmp_path / "a.json").write_text(json.dumps([bad]))
    with pytest.raises(ValueError, match="k1"):
        load_research(tmp_path)
