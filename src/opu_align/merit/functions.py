"""Merit functions: the single number an alignment search tries to maximise.

Choosing this number is the real engineering decision. Total power is fast and
simple, but it cannot tell the right channel from its neighbour. A matrix-based
metric costs N exposures and measures what the processor actually needs: signal on
the diagonal, nothing off it, and the same on every channel.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field

import numpy as np

from opu_align.station.station import Measurement


class MeritFunction(ABC):
    name: str
    needs_matrix: bool = False  # True if each evaluation needs a basis sweep

    @abstractmethod
    def evaluate(self, measurement: Measurement) -> float: ...


@dataclass(frozen=True)
class TotalPower(MeritFunction):
    """Mean power over all output channels (1.0 for a perfect joint)."""

    name: str = field(default="total-power", init=False)

    def evaluate(self, measurement: Measurement) -> float:
        return float(np.mean(measurement.channels))


@dataclass(frozen=True)
class WorstChannel(MeritFunction):
    """Power on the weakest channel: a dark channel can never hide behind bright ones."""

    name: str = field(default="worst-channel", init=False)

    def evaluate(self, measurement: Measurement) -> float:
        return float(np.min(measurement.channels))


@dataclass(frozen=True)
class MatrixFidelity(MeritFunction):
    """``alpha * mean(H_ii) - beta * max|H_ij| - gamma * std(H_ii)`` on the response matrix.

    Rewards throughput on the intended channels, penalises the worst crosstalk and
    penalises non-uniformity across channels.
    """

    alpha: float = 1.0
    beta: float = 1.0
    gamma: float = 0.5
    name: str = field(default="matrix-fidelity", init=False)
    needs_matrix: bool = field(default=True, init=False)

    def evaluate(self, measurement: Measurement) -> float:
        if measurement.matrix is None:
            raise ValueError("MatrixFidelity needs a basis-sweep measurement (matrix=True)")
        h = measurement.matrix
        diagonal = np.diag(h)
        off_diagonal = h[~np.eye(h.shape[0], dtype=bool)]
        return float(
            self.alpha * diagonal.mean()
            - self.beta * np.abs(off_diagonal).max()
            - self.gamma * diagonal.std()
        )
