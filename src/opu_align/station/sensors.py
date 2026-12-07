"""The power readout: detector noise, a drifting laser and a reference tap that removes it."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray

NOISE_LEVELS: dict[str, float] = {"low": 0.002, "medium": 0.01, "high": 0.04}


@dataclass
class PowerMeter:
    """Reads optical power on every channel, normalised so a perfect joint reads 1.0.

    ``relative_noise`` scales with the signal (laser intensity noise, speckle);
    ``noise_floor`` does not (detector and amplifier noise). The source also drifts as a
    slow random walk. With ``use_reference`` the reading is divided by a tap of the
    source measured at the same instant, which cancels the drift: without it, a
    "better" reading may only be a brighter laser.
    """

    relative_noise: float = NOISE_LEVELS["medium"]
    noise_floor: float = 1e-4
    integration_s: float = 0.01
    drift_per_sqrt_s: float = 0.002
    use_reference: bool = True
    source_level: float = 1.0

    def advance(self, dt_s: float, rng: np.random.Generator) -> None:
        """Let the source wander for ``dt_s`` seconds."""
        if dt_s > 0.0:
            self.source_level *= float(
                np.exp(rng.normal(0.0, self.drift_per_sqrt_s * np.sqrt(dt_s)))
            )

    def read(
        self, true_fraction: NDArray[np.float64], rng: np.random.Generator
    ) -> NDArray[np.float64]:
        """One noisy reading of the coupled fraction on each channel."""
        signal = np.asarray(true_fraction, dtype=float) * self.source_level
        noisy = signal * (1.0 + rng.normal(0.0, self.relative_noise, signal.shape))
        noisy = noisy + rng.normal(0.0, self.noise_floor, signal.shape)
        if self.use_reference:
            tap = self.source_level * (1.0 + rng.normal(0.0, self.relative_noise / 4.0))
            noisy = noisy / tap
        return np.asarray(noisy, dtype=float)
