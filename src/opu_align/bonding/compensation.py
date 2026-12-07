"""Cure-shift pre-compensation: park the part where the adhesive will pull it home.

If curing always moves the part by about the same amount, bond it deliberately
offset by the opposite amount::

    q_prebond = q_target - E[dq_cure]

The catch is the word "always". Compensating a shift whose mean is not well
established just adds your estimation error to every unit. So each axis is only
compensated once enough units have been measured *and* the mean shift stands clear
of its own uncertainty.

A note on the threshold. With only a handful of units the ratio mean / standard error
follows Student's t, not a normal curve. "Three standard errors" at five units is
crossed by pure chance about 4 % of the time per axis (0.3 % would need about 6.6
standard errors at five units, and the rule tightens by itself as units accumulate:
1.5 % at ten, 0.6 % at thirty). That is accepted on purpose: a false alarm applies an
offset of roughly the size of the estimation error, which costs little, while waiting
for near-certainty costs the yield of every unit built meanwhile.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
from numpy.typing import NDArray

from opu_align.geometry.pose import Pose6D


@dataclass
class CureShiftCompensator:
    min_units: int = 5  # characterisation builds before any compensation
    significance: float = 3.0  # mean must exceed this many standard errors
    history: list[Pose6D] = field(default_factory=list)

    def observe(self, measured_shift: Pose6D) -> None:
        """Record the cure shift measured on one finished unit."""
        self.history.append(measured_shift)

    @property
    def n_units(self) -> int:
        return len(self.history)

    def _samples(self) -> NDArray[np.float64]:
        return np.array([shift.as_array() for shift in self.history]).reshape(-1, 6)

    def mean(self) -> Pose6D:
        return Pose6D.from_array(self._samples().mean(axis=0)) if self.history else Pose6D()

    def std(self) -> Pose6D:
        if self.n_units < 2:
            return Pose6D()
        return Pose6D.from_array(self._samples().std(axis=0, ddof=1))

    def stable_axes(self) -> NDArray[np.bool_]:
        """Axes whose mean shift is established: enough units and a clear signal."""
        if self.n_units < max(self.min_units, 2):
            return np.zeros(6, dtype=bool)
        standard_error = self.std().as_array() / np.sqrt(self.n_units)
        return np.asarray(
            np.abs(self.mean().as_array()) > self.significance * standard_error, dtype=bool
        )

    def expected_shift(self) -> Pose6D:
        """E[dq_cure], with unproven axes left at zero."""
        return Pose6D.from_array(np.where(self.stable_axes(), self.mean().as_array(), 0.0))

    def prebond_target(self, aligned: Pose6D) -> Pose6D:
        """Where to hold the part during cure so that it ends up at ``aligned``."""
        return aligned - self.expected_shift()
