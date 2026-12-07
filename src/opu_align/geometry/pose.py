"""Six-degree-of-freedom pose of the part held by the alignment stage.

Axes (right-handed, micrometres and milliradians):

* ``z`` is the optical axis: the direction the light travels across the joint.
* ``x`` runs along the channel array, ``y`` is perpendicular to it.
* ``rx`` (pitch) and ``ry`` (yaw) tilt the beam; ``rz`` (roll) spins the part about the beam.
"""

from __future__ import annotations

from dataclasses import astuple, dataclass

import numpy as np
from numpy.typing import ArrayLike, NDArray

AXIS_NAMES: tuple[str, ...] = ("x_um", "y_um", "z_um", "rx_mrad", "ry_mrad", "rz_mrad")
AXIS_UNITS: tuple[str, ...] = ("um", "um", "um", "mrad", "mrad", "mrad")


@dataclass(frozen=True)
class Pose6D:
    """Position and orientation of a part relative to its ideal, aligned pose."""

    x_um: float = 0.0
    y_um: float = 0.0
    z_um: float = 0.0
    rx_mrad: float = 0.0
    ry_mrad: float = 0.0
    rz_mrad: float = 0.0

    def as_array(self) -> NDArray[np.float64]:
        return np.array(astuple(self), dtype=float)

    @classmethod
    def from_array(cls, values: ArrayLike) -> Pose6D:
        return cls(*(float(v) for v in np.asarray(values, dtype=float)))

    def rotation_matrix(self) -> NDArray[np.float64]:
        """Rotation applied to the part: roll after yaw after pitch (R = Rz @ Ry @ Rx)."""
        rx, ry, rz = (angle * 1e-3 for angle in (self.rx_mrad, self.ry_mrad, self.rz_mrad))
        cx, sx, cy, sy, cz, sz = (
            np.cos(rx),
            np.sin(rx),
            np.cos(ry),
            np.sin(ry),
            np.cos(rz),
            np.sin(rz),
        )
        rot_x = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
        rot_y = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
        rot_z = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
        return np.asarray(rot_z @ rot_y @ rot_x, dtype=float)

    def transform_points(
        self, points_um: ArrayLike, pivot_um: ArrayLike = (0.0, 0.0, 0.0)
    ) -> NDArray[np.float64]:
        """Rotate points about ``pivot_um`` and then translate them."""
        points = np.asarray(points_um, dtype=float)
        pivot = np.asarray(pivot_um, dtype=float)
        translation = np.array([self.x_um, self.y_um, self.z_um])
        rotated = (points - pivot) @ self.rotation_matrix().T + pivot
        return np.asarray(rotated + translation, dtype=float)

    def transform_direction(self, direction: ArrayLike) -> NDArray[np.float64]:
        """Rotate a direction vector (translations do not change directions)."""
        return np.asarray(self.rotation_matrix() @ np.asarray(direction, dtype=float), dtype=float)

    def __add__(self, other: Pose6D) -> Pose6D:
        """Add two poses axis by axis.

        This is the small-angle shortcut: it ignores that a rotation also swings the
        other pose's translation. For the errors simulated here (up to 100 um and a few
        mrad) the neglected cross term is at most about 0.5 um, and it is zero at the
        aligned pose where the tolerances matter. Use ``transform_points`` when exact
        rigid-body composition is needed.
        """
        return Pose6D.from_array(self.as_array() + other.as_array())

    def __sub__(self, other: Pose6D) -> Pose6D:
        return Pose6D.from_array(self.as_array() - other.as_array())
