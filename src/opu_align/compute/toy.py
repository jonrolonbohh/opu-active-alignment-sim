"""The two-channel teaching model of misregistration: ``W_eff = g C W``.

A displacement ``d`` (as a fraction of the channel pitch) leaks each output row into
its neighbour and slightly raises the collected power::

    C = [[1 - d, d], [d, 1 - d]],   g = 1 + 0.5 d

It shows the trap this whole project is about: total power can go *up* while the
computed answer gets *worse*, so power alone is not a safe alignment metric.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from numpy.typing import ArrayLike, NDArray


@dataclass(frozen=True)
class ToyMisregistration:
    displacement: float  # fraction of a channel pitch, 0 = aligned

    @property
    def crosstalk(self) -> NDArray[np.float64]:
        d = self.displacement
        return np.array([[1.0 - d, d], [d, 1.0 - d]])

    @property
    def gain(self) -> float:
        return 1.0 + 0.5 * self.displacement

    def effective_weights(self, weights: ArrayLike) -> NDArray[np.float64]:
        return np.asarray(
            self.gain * self.crosstalk @ np.asarray(weights, dtype=float), dtype=float
        )

    def output(self, weights: ArrayLike, inputs: ArrayLike) -> NDArray[np.float64]:
        """What the misaligned unit computes for ``y = W x``."""
        return np.asarray(self.effective_weights(weights) @ np.asarray(inputs, dtype=float))
