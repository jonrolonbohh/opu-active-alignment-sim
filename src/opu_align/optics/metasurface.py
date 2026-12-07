"""Registration of a reflective metasurface under a grid of focused spots.

The fan-out optics put spot ``(j, i)`` on pixel ``(j, i)``: it carries input ``x_i`` and
should be multiplied by weight ``W[j, i]``. The fan-in optics then sum row ``j`` onto
detector ``j``, so the processor computes ``y = W x``.

If the metasurface die is displaced, each spot spills onto neighbouring pixels and is
multiplied by *their* weights. The fraction of a Gaussian spot inside a square pixel
is a difference of error functions, which gives the effective weights in closed form::

    W_eff[j, i] = G * sum_{j', i'}  Ky[j, i, j'] * Kx[j, i, i'] * W[j', i']

* ``x, y``  shift every spot the same way (pure crosstalk kernel);
* ``rz``    (roll) shifts spots in proportion to their distance from the centre;
* ``z``     (defocus) grows every spot, widening the kernel;
* ``rx, ry`` tilt the mirror-like surface, steering the reflected light off the
  collection optics by twice the tilt times the working distance: the gain ``G``.

The tilt term is a deliberately harsh stand-in, not part of one consistent lens
prescription. The crosstalk kernel assumes each beam is *focused* on its pixel; the tilt
term treats the die as a fold mirror whose reflection must still land on a small mode
after a long lever arm, as it would in a collimated leg of the path. In a pure imaging
relay (each pixel re-imaged onto its waveguide) die tilt would be forgiven to tens of
milliradians. See ``pointing_gain`` and PROVENANCE.md.

This generalises the two-channel teaching model ``W_eff = g C W``.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np
from numpy.typing import ArrayLike, NDArray

from opu_align.geometry.pose import Pose6D
from opu_align.optics.coupling import GaussianBeam
from opu_align.optics.models import OpticalModel

_erf = np.vectorize(math.erf, otypes=[float])  # numpy has no erf; this keeps us numpy-only


@dataclass(frozen=True)
class MetasurfaceRegistration(OpticalModel):
    """An ``n x n`` tile of weights, standing in for a much larger array.

    ``aperture_stride`` says how many real pixels separate the simulated ones, so roll
    acts through the lever arm of the full aperture (1024 pixels at 10 um is about
    10 mm across) while crosstalk is evaluated against each spot's nearest neighbours.
    """

    size: int = 8
    pixel_pitch_um: float = 10.0
    fill_factor: float = 0.9
    spot: GaussianBeam = GaussianBeam(wavelength_um=1.55, waist_um=3.5)
    aperture_stride: int = 128
    working_distance_um: float = 20_000.0  # metasurface to collection optics
    collection_waist_um: float = 5.2  # mode size the reflected light must hit
    name: str = field(default="metasurface", init=False)

    @property
    def n_channels(self) -> int:
        return self.size

    @property
    def _index_offsets(self) -> NDArray[np.float64]:
        return np.asarray(np.arange(self.size) - (self.size - 1) / 2.0, dtype=float)

    @property
    def lever_arm_um(self) -> float:
        """Distance from the roll axis to the outermost simulated pixel in the real aperture."""
        return float(self._index_offsets.max() * self.aperture_stride * self.pixel_pitch_um)

    def effective_weights(self, weights: ArrayLike, pose: Pose6D) -> NDArray[np.float64]:
        """The weight matrix the light actually experiences at this pose."""
        w = np.asarray(weights, dtype=float)
        pitch, n = self.pixel_pitch_um, self.size
        lever = self._index_offsets * self.aperture_stride * pitch  # real-aperture positions
        roll = pose.rz_mrad * 1e-3

        # Where spot (j, i) lands on the die, relative to the centre of pixel (j, i).
        land_x = -pose.x_um + roll * lever[:, np.newaxis] + np.zeros((n, n))
        land_y = -pose.y_um - roll * lever[np.newaxis, :] + np.zeros((n, n))

        radius = self.spot.radius_at(pose.z_um)  # defocus grows the spot
        half_width = 0.5 * self.fill_factor * pitch
        index = np.arange(n)

        def fractions(
            landing: NDArray[np.float64], own_index: NDArray[np.int_]
        ) -> NDArray[np.float64]:
            """Share of each spot on every pixel along one axis: K[j, i, k]."""
            centres = (index[np.newaxis, np.newaxis, :] - own_index[..., np.newaxis]) * pitch
            distance = centres - landing[..., np.newaxis]  # pixel centre seen from the spot
            scale = math.sqrt(2.0) / radius
            upper, lower = (
                _erf((distance + half_width) * scale),
                _erf((distance - half_width) * scale),
            )
            return np.asarray(0.5 * (upper - lower), dtype=float)

        own_col = np.broadcast_to(index[np.newaxis, :], (n, n))
        own_row = np.broadcast_to(index[:, np.newaxis], (n, n))
        kx = fractions(land_x, own_col)  # [j, i, i']
        ky = fractions(land_y, own_row)  # [j, i, j']
        mixed = np.einsum("jia,jib,ba->ji", kx, ky, w)
        return np.asarray(self.pointing_gain(pose) * mixed, dtype=float)

    def pointing_gain(self, pose: Pose6D) -> float:
        """Collection efficiency lost to tilt: the reflection moves by 2 * tilt * distance.

        Fold-mirror picture: a tilt ``t`` turns the reflected beam by ``2 t``, which after
        ``working_distance_um`` is a sideways miss of ``2 t L`` at a mode of radius
        ``collection_waist_um``. With L = 20 mm and w = 5.2 um, 1 dB is lost at about
        0.06 mrad. This is independent of the focused-spot kernel above (see module notes).
        """
        walk_x = 2.0 * pose.ry_mrad * 1e-3 * self.working_distance_um
        walk_y = 2.0 * pose.rx_mrad * 1e-3 * self.working_distance_um
        return math.exp(-(walk_x**2 + walk_y**2) / self.collection_waist_um**2)

    def response(self, pose: Pose6D) -> NDArray[np.float64]:
        """Response to the calibration pattern ``W = identity``, normalised to 1 when aligned."""
        identity = np.eye(self.size)
        aligned = float(np.diag(self.effective_weights(identity, Pose6D())).mean())
        return np.asarray(self.effective_weights(identity, pose) / aligned, dtype=float)

    def axis_scales(self) -> Pose6D:
        lateral = 0.5 * self.pixel_pitch_um
        tilt_mrad = self.collection_waist_um / (2.0 * self.working_distance_um) * 1e3
        return Pose6D(
            x_um=lateral,
            y_um=lateral,
            z_um=2.0 * self.spot.rayleigh_range_um,
            rx_mrad=tilt_mrad,
            ry_mrad=tilt_mrad,
            rz_mrad=lateral / self.lever_arm_um * 1e3,
        )
