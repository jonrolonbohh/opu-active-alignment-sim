"""Sensitivity analysis: how far each axis can move before the signal drops by a set loss.

This is the numeric counterpart of ``coupling.tolerance_widths``. It works for any
``OpticalModel``, including ones with lever arms where no closed form exists, and it
tells you which axes deserve the stage's best resolution.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from opu_align.geometry.pose import AXIS_NAMES, AXIS_UNITS, Pose6D
from opu_align.optics.coupling import loss_db
from opu_align.optics.models import OpticalModel


@dataclass(frozen=True)
class AxisTolerance:
    axis: str
    unit: str
    width: float  # single-axis error that costs ``loss_db_limit`` of mean channel power
    loss_db_limit: float


def _mean_diagonal(model: OpticalModel, pose: Pose6D) -> float:
    return float(np.mean(np.diag(model.response(pose))))


def sensitivity_table(model: OpticalModel, loss_db_limit: float = 1.0) -> list[AxisTolerance]:
    """Bisect each axis for the error that loses ``loss_db_limit`` of mean coupling."""
    scales = model.axis_scales().as_array()
    rows = []
    for index, (axis, unit) in enumerate(zip(AXIS_NAMES, AXIS_UNITS, strict=True)):

        def loss_at(value: float, index: int = index) -> float:
            pose = np.zeros(6)
            pose[index] = value
            return loss_db(_mean_diagonal(model, Pose6D.from_array(pose)))

        low, high = 0.0, float(scales[index])
        while loss_at(high) < loss_db_limit:
            high *= 2.0
        for _ in range(60):
            middle = 0.5 * (low + high)
            low, high = (middle, high) if loss_at(middle) < loss_db_limit else (low, middle)
        rows.append(AxisTolerance(axis, unit, 0.5 * (low + high), loss_db_limit))
    return rows
