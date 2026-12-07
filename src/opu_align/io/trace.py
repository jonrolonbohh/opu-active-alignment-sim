"""Trace files: one JSON format for replay in the browser, live streaming and animations.

A trace is ``{header, events, summary}``. The header says what was run, the events
are every station action in order (see ``StepEvent``) and the summary holds the
outcome. The web app, the GIF renderer and the tests all read this one format.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

SCHEMA_VERSION = 1


@dataclass
class Trace:
    header: dict[str, Any]
    events: list[dict[str, Any]] = field(default_factory=list)
    summary: dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return {"header": self.header, "events": self.events, "summary": self.summary}

    def to_json(self) -> str:
        return json.dumps(self.to_dict(), separators=(",", ":"))

    def write(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(self.to_json())


def rounded(values: Any, digits: int = 5) -> Any:
    """Round nested lists of floats so trace files stay small."""
    if isinstance(values, (list, tuple)):
        return [rounded(v, digits) for v in values]
    if hasattr(values, "tolist"):
        return rounded(values.tolist(), digits)
    return round(float(values), digits)
