"""Gaussian-beam coupling: how much light crosses a joint between two single-mode parts.

The power coupled from one mode into another is the squared overlap of the two fields.
For Gaussian modes that overlap has a closed form, which is where every alignment
tolerance in this simulator comes from:

* lateral offset ``d``:  ``exp(-d^2 / w^2)``
* tilt ``theta``:        ``exp(-(pi w theta / lambda)^2)``
* gap ``z``:             ``1 / (1 + (z / 2 z_R)^2)``

(equal waists ``w``; Marcuse 1977, Joyce & DeLoach 1984). ``coupling_efficiency`` evaluates
the general case, with all three errors at once, from the complex beam parameter ``q``.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np
from numpy.typing import ArrayLike, NDArray

DB_PER_NEPER = 10.0 / math.log(10.0)  # 4.343 dB per factor of e


@dataclass(frozen=True)
class GaussianBeam:
    """A fundamental Gaussian mode, described at its waist."""

    wavelength_um: float
    waist_um: float  # 1/e^2 intensity radius (half the mode field diameter)
    index: float = 1.0  # refractive index of the gap medium

    @property
    def wavenumber_per_um(self) -> float:
        return 2.0 * math.pi * self.index / self.wavelength_um

    @property
    def rayleigh_range_um(self) -> float:
        """Distance over which the beam area doubles: z_R = pi w^2 n / lambda."""
        return math.pi * self.waist_um**2 * self.index / self.wavelength_um

    @property
    def divergence_rad(self) -> float:
        """Far-field half angle, and the tilt that drops coupling to 1/e."""
        return self.wavelength_um / (math.pi * self.waist_um * self.index)

    def radius_at(self, z_um: float) -> float:
        return self.waist_um * math.sqrt(1.0 + (z_um / self.rayleigh_range_um) ** 2)


def _overlap_1d(
    beam: GaussianBeam,
    offset_um: NDArray[np.float64],
    slope: NDArray[np.float64],
    propagation_um: NDArray[np.float64],
    receiver_waist_um: float,
) -> NDArray[np.float64]:
    """One transverse dimension of the overlap integral, normalised to 1 when aligned.

    The incoming beam has travelled ``propagation_um`` from its waist, is centred at
    ``offset_um`` in the receiver's waist plane and travels at ``slope`` (dx/dz).
    """
    k = beam.wavenumber_per_um
    q = propagation_um + 1j * beam.rayleigh_range_um  # complex beam parameter
    a = 1j * k / (2.0 * q)  # incoming field: exp(-a t^2 - i k slope t), t = x - offset
    big_a = 1.0 / receiver_waist_um**2 + a
    big_b = 2.0 * a * offset_um - 1j * k * slope
    big_c = -a * offset_um**2 + 1j * k * slope * offset_um
    overlap_sq = (math.pi / np.abs(big_a)) * np.exp(2.0 * np.real(big_b**2 / (4.0 * big_a) + big_c))
    norm_receiver = receiver_waist_um * math.sqrt(math.pi / 2.0)
    norm_incoming = np.sqrt(math.pi / (2.0 * np.real(a)))
    return np.asarray(overlap_sq / (norm_receiver * norm_incoming), dtype=float)


def coupling_efficiency(
    beam: GaussianBeam,
    dx_um: ArrayLike = 0.0,
    dy_um: ArrayLike = 0.0,
    slope_x: ArrayLike = 0.0,
    slope_y: ArrayLike = 0.0,
    propagation_um: ArrayLike = 0.0,
    receiver_waist_um: float | None = None,
) -> NDArray[np.float64]:
    """Fraction of ``beam`` power coupled into a receiving Gaussian mode.

    ``dx_um, dy_um`` are where the beam centre lands in the receiver's waist plane,
    ``slope_x, slope_y`` its direction (radians, small angle) and ``propagation_um`` how far
    it has travelled from its own waist to reach that plane. All arguments broadcast.
    """
    w_r = beam.waist_um if receiver_waist_um is None else receiver_waist_um
    dx, dy, sx, sy, z = np.broadcast_arrays(
        *(np.asarray(v, dtype=float) for v in (dx_um, dy_um, slope_x, slope_y, propagation_um))
    )
    eta = _overlap_1d(beam, dx, sx, z, w_r) * _overlap_1d(beam, dy, sy, z, w_r)
    return np.asarray(np.clip(eta, 0.0, 1.0), dtype=float)


def lateral_coupling(offset_um: float, waist_um: float) -> float:
    return math.exp(-(offset_um**2) / waist_um**2)


def tilt_coupling(tilt_rad: float, beam: GaussianBeam) -> float:
    return math.exp(-((tilt_rad / beam.divergence_rad) ** 2))


def gap_coupling(gap_um: float, beam: GaussianBeam) -> float:
    return 1.0 / (1.0 + (gap_um / (2.0 * beam.rayleigh_range_um)) ** 2)


def loss_db(efficiency: float) -> float:
    """Insertion loss in decibels (positive number) for a power coupling fraction."""
    return -10.0 * math.log10(max(float(efficiency), 1e-300))


@dataclass(frozen=True)
class ToleranceWidths:
    """Single-axis misalignment that costs ``loss_db_limit`` of coupling."""

    loss_db_limit: float
    lateral_um: float
    tilt_mrad: float
    gap_um: float


def tolerance_widths(beam: GaussianBeam, loss_db_limit: float = 1.0) -> ToleranceWidths:
    """Analytic tolerance of each error type, from inverting the closed forms."""
    nepers = loss_db_limit / DB_PER_NEPER
    return ToleranceWidths(
        loss_db_limit=loss_db_limit,
        lateral_um=beam.waist_um * math.sqrt(nepers),
        tilt_mrad=beam.divergence_rad * math.sqrt(nepers) * 1e3,
        gap_um=2.0 * beam.rayleigh_range_um * math.sqrt(10.0 ** (loss_db_limit / 10.0) - 1.0),
    )
