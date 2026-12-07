"""Merit landscapes: noise-free maps of the merit function over two axes.

A search only ever sees the points it measured. The landscape is the view from
above: the true merit at every pose on a grid, through the optimum on all other
axes. Plotting a search path on top of it shows *why* an algorithm did what it did.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import numpy as np
from numpy.typing import NDArray

from opu_align.geometry.pose import AXIS_NAMES, Pose6D
from opu_align.optics.models import OpticalModel


def true_merit(model: OpticalModel, pose: Pose6D, merit_name: str) -> float:
    """Noise-free value of a merit function at a true pose."""
    response = model.response(pose)
    if merit_name == "total-power":
        return float(response.sum(axis=1).mean())
    if merit_name == "matrix-fidelity":
        diagonal = np.diag(response)
        off_diagonal = response[~np.eye(len(response), dtype=bool)]
        return float(diagonal.mean() - np.abs(off_diagonal).max() - 0.5 * diagonal.std())
    raise ValueError(f"unknown merit {merit_name!r}")


@dataclass(frozen=True)
class Landscape:
    view: str  # "coarse" or "fine": which stage of the search it illustrates
    axes: tuple[str, str]
    merit: str
    x: NDArray[np.float64]
    y: NDArray[np.float64]
    z: NDArray[np.float64]  # z[row = y index, column = x index]

    def to_dict(self) -> dict[str, Any]:
        return {
            "view": self.view,
            "axes": list(self.axes),
            "merit": self.merit,
            "x": [round(float(v), 4) for v in self.x],
            "y": [round(float(v), 4) for v in self.y],
            "z": [[round(float(v), 3) for v in row] for row in self.z],
        }


def landscape(
    model: OpticalModel,
    merit_name: str,
    axes: tuple[str, str],
    half_span: tuple[float, float],
    points: tuple[int, int],
    view: str,
) -> Landscape:
    """Evaluate the true merit on a grid over two axes, all other axes at zero."""
    ix, iy = AXIS_NAMES.index(axes[0]), AXIS_NAMES.index(axes[1])
    xs = np.linspace(-half_span[0], half_span[0], points[0])
    ys = np.linspace(-half_span[1], half_span[1], points[1])
    z = np.zeros((len(ys), len(xs)))
    for row, y in enumerate(ys):
        for col, x in enumerate(xs):
            pose = np.zeros(6)
            pose[ix], pose[iy] = x, y
            z[row, col] = true_merit(model, Pose6D.from_array(pose), merit_name)
    return Landscape(view, axes, merit_name, xs, ys, z)
