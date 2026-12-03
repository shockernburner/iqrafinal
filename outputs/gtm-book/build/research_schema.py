"""Load and validate the sourced research records."""
import json
from pathlib import Path

FIELDS = {"key", "value", "unit", "source_url", "checked", "confidence", "note"}


def load_research(dir: Path) -> dict[str, dict]:
    out: dict[str, dict] = {}
    for f in sorted(Path(dir).glob("*.json")):
        for r in json.loads(f.read_text()):
            key = r.get("key", "<missing key>")
            if set(r) != FIELDS:
                raise ValueError(f"{key} in {f.name}: fields {sorted(r)} != schema")
            if key in out:
                raise ValueError(f"duplicate key {key} (in {f.name})")
            out[key] = r
    return out
