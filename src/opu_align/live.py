"""Entry point for running the simulator inside a web page (Pyodide).

The browser's "Run live" mode installs this package's wheel and calls ``run_json``. It is
the same code path as the exported preset traces, so a live run of a preset reproduces the
preset exactly.
"""

from __future__ import annotations

from collections.abc import Sequence

from opu_align.bonding.compensation import CureShiftCompensator
from opu_align.geometry.pose import Pose6D
from opu_align.production.run import trained_compensator
from opu_align.scenarios import SCENARIOS
from opu_align.session import AlignmentSession

_compensators: dict[str, CureShiftCompensator] = {}


def learned_compensator(scenario: str) -> CureShiftCompensator:
    """The cure-shift compensator for a scenario, trained once and then reused."""
    if scenario not in _compensators:
        _compensators[scenario] = trained_compensator(SCENARIOS[scenario])
    return _compensators[scenario]


def run_json(
    scenario: str,
    optimizer: str,
    noise: str,
    seed: int,
    placement_error: Sequence[float],
    compensated: bool = True,
) -> str:
    """Align, bond and verify one unit; return the whole run as a JSON trace."""
    if len(placement_error) != 6:
        raise ValueError("placement_error needs six values: x, y, z [um], rx, ry, rz [mrad]")
    session = AlignmentSession(
        SCENARIOS[scenario],
        optimizer,
        noise,
        seed=int(seed),
        placement_error=Pose6D.from_array([float(v) for v in placement_error]),
        compensator=learned_compensator(scenario) if compensated else None,
    )
    trace = session.trace()
    trace.header["id"] = "live"
    trace.header["start"] = "custom"
    return trace.to_json()
