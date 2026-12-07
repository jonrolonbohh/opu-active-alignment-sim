"""The browser entry point must reproduce the exported presets exactly."""

import json

import pytest

from opu_align.export import STARTS
from opu_align.live import learned_compensator, run_json
from opu_align.scenarios import SCENARIOS
from opu_align.session import AlignmentSession


def test_live_run_matches_a_session_built_the_export_way() -> None:
    scenario = SCENARIOS["fiber-array"]
    start = STARTS["fiber-array"]["A"]
    session = AlignmentSession(
        scenario,
        "gradient-ascent",
        "medium",
        seed=7,
        placement_error=start,
        compensator=learned_compensator("fiber-array"),
    )
    expected = session.trace().to_dict()

    live = json.loads(run_json("fiber-array", "gradient-ascent", "medium", 7, start.as_array()))

    assert live["events"] == json.loads(json.dumps(expected["events"]))
    assert live["summary"] == json.loads(json.dumps(expected["summary"]))
    assert live["header"]["id"] == "live"


def test_live_run_without_compensation_applies_no_offset() -> None:
    start = [3.0, -2.0, 5.0, 0.0, 0.0, 0.5]
    trace = json.loads(run_json("fiber-array", "hill-climb", "low", 3, start, compensated=False))
    assert trace["summary"]["prebond_offset"] == [0.0] * 6
    assert trace["header"]["truth"]["placement_error"] == start
    assert trace["events"][-1]["phase"] == "verify"


def test_live_run_rejects_a_bad_pose() -> None:
    with pytest.raises(ValueError, match="six values"):
        run_json("fiber-array", "hill-climb", "low", 1, [0.0, 0.0])
