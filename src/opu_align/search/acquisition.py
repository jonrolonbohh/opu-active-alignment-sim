"""Coarse acquisition: find *any* light before trying to maximise it.

A local optimizer is useless while the detectors read noise, because there is no
slope to follow. Acquisition scans a pattern wide enough to cover the placement
tolerance and stops at "first light".
"""

from __future__ import annotations

from collections.abc import Iterator
from dataclasses import dataclass, field

import numpy as np
from numpy.typing import NDArray

from opu_align.search.base import Optimizer, Probe, StepEvent


def square_spiral(max_radius_steps: int) -> Iterator[tuple[int, int]]:
    """Grid points in an outward square spiral: (0,0), (1,0), (1,1), (0,1), (-1,1), ..."""
    x = y = 0
    dx, dy = 1, 0
    run_length, steps_in_run, runs_at_length = 1, 0, 0
    yield x, y
    while max(abs(x + dx), abs(y + dy)) <= max_radius_steps:
        x, y = x + dx, y + dy
        yield x, y
        steps_in_run += 1
        if steps_in_run == run_length:
            steps_in_run = 0
            dx, dy = -dy, dx  # turn left
            runs_at_length += 1
            if runs_at_length == 2:
                runs_at_length = 0
                run_length += 1


@dataclass(frozen=True)
class SpiralScan(Optimizer):
    """Spiral outward from the start over the first two active axes until first light.

    ``step`` and ``max_radius`` are in tolerance units (beam widths). A step near one
    beam width cannot step over the peak; a larger step is faster but can miss it.
    """

    step: float = 1.2
    max_radius: float = 30.0
    threshold: float = 0.05  # merit that counts as "light found"
    name: str = field(default="spiral-scan", init=False)

    def run(self, probe: Probe, start: NDArray[np.float64]) -> Iterator[StepEvent]:
        for ix, iy in square_spiral(int(np.ceil(self.max_radius / self.step))):
            if probe.exhausted:
                break
            point = np.asarray(start, dtype=float).copy()
            point[0] += ix * self.step
            point[1] += iy * self.step
            sample = probe.measure(point)
            if sample.merit >= self.threshold:
                yield probe.event(sample, "accept", note=f"first light: merit {sample.merit:.2f}")
                return
            yield probe.event(sample, "probe")
        # Nothing found: say so and go back to where the part was loaded, rather than
        # leaving the stage parked at the far end of the pattern.
        home = probe.measure(start)
        yield probe.event(home, "done", note="no light found within the scan range")
