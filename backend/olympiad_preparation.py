"""Reviewed, original practice sets; the public catalogue exposes metadata only."""
import json
from pathlib import Path

_SETS = json.loads((Path(__file__).parent / "content" / "olympiad_preparation.json").read_text(encoding="utf-8"))


def preparation_summary(slug: str) -> dict | None:
    item = _SETS.get(slug)
    if item is None:
        return None
    return {
        "kind": item["kind"],
        "level": item["level"],
        "count": sum(len(group["items"]) for group in item["groups"]),
        "groups": [{"title": group["title"], "count": len(group["items"])} for group in item["groups"]],
        "archives": item["archives"],
    }


def preparation_set(slug: str) -> dict | None:
    return _SETS.get(slug)
