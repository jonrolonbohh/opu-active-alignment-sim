"""Optical models: what the detectors see for a given pose of the part being aligned.

Every model answers one question, ``response(pose)``: a matrix ``H`` whose entry
``H[j, i]`` is the fraction of input channel ``i`` that reaches output channel ``j``.
A perfectly aligned assembly gives the identity matrix. Search algorithms, bonding
and verification only ever talk to this interface, so new assemblies plug in here.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field

import numpy as np
from numpy.typing import ArrayLike, NDArray

from opu_align.geometry.pose import Pose6D
from opu_align.optics.coupling import GaussianBeam, coupling_efficiency

SMF28_AT_1550 = GaussianBeam(wavelength_um=1.55, waist_um=5.2)


class OpticalModel(ABC):
    """Maps the pose of the part on the stage to a channel response matrix."""

    name: str

    @property
    @abstractmethod
    def n_channels(self) -> int: ...

    @abstractmethod
    def response(self, pose: Pose6D) -> NDArray[np.float64]:
        """Power transfer matrix ``H[j, i]`` from input ``i`` to output ``j``."""

    @abstractmethod
    def axis_scales(self) -> Pose6D:
        """Misalignment on each axis that costs roughly 1/e of the signal.

        Search algorithms step in these units, so micrometres and milliradians are
        equally "large" to them and the problem is well conditioned.
        """

    def effective_weights(self, weights: ArrayLike, pose: Pose6D) -> NDArray[np.float64]:
        """The weight matrix a processor effectively applies when this joint sits at ``pose``.

        By default the joint is on the input side: it attenuates and mixes the inputs
        before they reach the weights, so ``W_eff = W @ H``.
        """
        return np.asarray(np.asarray(weights, dtype=float) @ self.response(pose), dtype=float)

    def channel_powers(self, pose: Pose6D, inputs: ArrayLike | None = None) -> NDArray[np.float64]:
        """Power on each output with the given inputs lit (all on by default)."""
        lit = np.ones(self.n_channels) if inputs is None else np.asarray(inputs, dtype=float)
        return np.asarray(self.response(pose) @ lit, dtype=float)


@dataclass(frozen=True)
class FiberArrayToPIC(OpticalModel):
    """A fibre array butt-coupled to a row of matching waveguide modes on a photonic chip.

    The fibres sit on a line along ``x`` at ``pitch_um``. The pose moves the whole array
    as a rigid body, so roll and yaw act on the outer channels through a lever arm, and a
    shift of exactly one pitch lines up N-1 channels with the wrong neighbour: a false
    optimum that total power alone cannot tell from the real one.

    ``z = 0`` is the design working distance, where the fibre and waveguide waists coincide.
    The pose's ``z`` axis points from the fibre toward the chip, so ``z > 0`` puts the
    fibre closer than designed (its waist would fall past the facet plane) and ``z < 0``
    pulls it back. Both cost the same light, because the loss depends on ``z**2``. Real
    glass cannot be pushed into glass, so read ``z = 0`` as "the designed gap", not
    "in contact".
    """

    beam: GaussianBeam = SMF28_AT_1550
    channels: int = 8
    pitch_um: float = 127.0
    name: str = field(default="fiber-array", init=False)

    @property
    def n_channels(self) -> int:
        return self.channels

    @property
    def channel_x_um(self) -> NDArray[np.float64]:
        """Nominal x position of each channel, centred on the array."""
        centred = np.arange(self.channels) - (self.channels - 1) / 2.0
        return np.asarray(centred * self.pitch_um, dtype=float)

    @property
    def lever_arm_um(self) -> float:
        """Distance from the roll axis to the outermost channel."""
        return float(np.abs(self.channel_x_um).max())

    def response(self, pose: Pose6D) -> NDArray[np.float64]:
        x_nominal = self.channel_x_um
        tips = np.column_stack([x_nominal, np.zeros_like(x_nominal), np.zeros_like(x_nominal)])
        tips = pose.transform_points(tips)  # where each fibre's waist ends up
        direction = pose.transform_direction([0.0, 0.0, 1.0])  # where the beams point
        slope_x, slope_y = direction[0] / direction[2], direction[1] / direction[2]

        travel = -tips[:, 2]  # distance from each fibre waist to the chip facet (z = 0)
        landing_x = tips[:, 0] + slope_x * travel
        landing_y = tips[:, 1] + slope_y * travel

        # H[j, i]: fibre i (columns) into waveguide j (rows)
        dx = landing_x[np.newaxis, :] - x_nominal[:, np.newaxis]
        return coupling_efficiency(
            self.beam, dx, landing_y[np.newaxis, :], slope_x, slope_y, travel[np.newaxis, :]
        )

    def axis_scales(self) -> Pose6D:
        waist = self.beam.waist_um
        tilt_mrad = self.beam.divergence_rad * 1e3
        return Pose6D(
            x_um=waist,
            y_um=waist,
            z_um=2.0 * self.beam.rayleigh_range_um,
            rx_mrad=tilt_mrad,
            ry_mrad=tilt_mrad,
            rz_mrad=waist / self.lever_arm_um * 1e3,
        )
