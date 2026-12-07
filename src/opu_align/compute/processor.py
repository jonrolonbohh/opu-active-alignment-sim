"""The optical processor as arithmetic: ``y = W x`` at a few bits of precision.

Inputs ride on the optical channels, weights are the metasurface reflectances and
each detector sums one row. The processor here is the *reference*: what a perfectly
aligned unit computes, and the yardstick a real unit is verified against.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from numpy.typing import ArrayLike, NDArray


@dataclass(frozen=True)
class OpticalProcessor:
    weights: NDArray[np.float64]  # reference weights, normalised to 0..1
    bits: int = 4
    reflectance_window: tuple[float, float] = (0.10, 0.55)  # measured metasurface range

    @property
    def levels(self) -> int:
        return int(2**self.bits - 1)

    @property
    def full_scale(self) -> float:
        """Largest output any input vector in 0..1 can produce."""
        return float(self.weights.sum(axis=1).max())

    @property
    def lsb(self) -> float:
        """One least-significant bit of the output converter."""
        return self.full_scale / self.levels

    def ideal(self, inputs: ArrayLike) -> NDArray[np.float64]:
        return np.asarray(self.weights @ np.asarray(inputs, dtype=float), dtype=float)

    def quantise(self, outputs: ArrayLike) -> NDArray[np.int_]:
        codes = np.round(np.asarray(outputs, dtype=float) / self.lsb)
        return np.asarray(np.clip(codes, 0, self.levels), dtype=int)

    def reflectance(self) -> NDArray[np.float64]:
        """Physical pixel reflectance that encodes each normalised weight."""
        low, high = self.reflectance_window
        return np.asarray(low + (high - low) * self.weights, dtype=float)

    @classmethod
    def reference(cls, size: int, seed: int = 0, bits: int = 4) -> OpticalProcessor:
        """A reproducible random weight tile on the ``bits``-bit grid."""
        levels = 2**bits - 1
        rng = np.random.default_rng(seed)
        return cls(rng.integers(0, levels + 1, (size, size)) / levels, bits)


def known_answer_vectors(
    size: int, count: int, seed: int = 0, bits: int = 4
) -> NDArray[np.float64]:
    """Random input vectors on the ``bits``-bit grid, used as a known-answer test."""
    levels = 2**bits - 1
    rng = np.random.default_rng(seed)
    return np.asarray(rng.integers(0, levels + 1, (count, size)) / levels, dtype=float)
