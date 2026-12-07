"""The alignment station: stage + optics + readout + clock.

``AlignmentStation.measure`` is the only door between the search algorithms and the
physics. An optimizer commands a pose and gets back noisy numbers and a timestamp,
exactly like software driving a real station. It never sees the true pose.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
from numpy.typing import ArrayLike, NDArray

from opu_align.geometry.pose import Pose6D
from opu_align.optics.models import OpticalModel
from opu_align.station.sensors import PowerMeter
from opu_align.station.stage import Hexapod


@dataclass(frozen=True)
class Measurement:
    """One station action: where we asked to be and what the detectors reported."""

    index: int  # running measurement count
    time_s: float  # station clock after the measurement
    command: Pose6D
    channels: NDArray[np.float64]  # noisy power on each output channel
    matrix: NDArray[np.float64] | None  # noisy response matrix, if a basis sweep was run
    true_pose: Pose6D  # ground truth, for plots and tests only


@dataclass
class AlignmentStation:
    model: OpticalModel
    stage: Hexapod = field(default_factory=Hexapod)
    meter: PowerMeter = field(default_factory=PowerMeter)
    placement_error: Pose6D = field(default_factory=Pose6D)  # how the part sat when loaded
    seed: int = 0
    bond_shift: Pose6D = field(default_factory=Pose6D)  # motion added by the adhesive
    released: bool = False  # after fixture release the stage no longer holds the part
    clock_s: float = 0.0
    n_measurements: int = 0

    def __post_init__(self) -> None:
        self.rng = np.random.default_rng(self.seed)
        self._held_pose = Pose6D()

    @property
    def true_pose(self) -> Pose6D:
        """Actual pose of the part relative to perfect alignment (hidden from the search)."""
        stage_pose = self._held_pose if self.released else self.stage.position
        return stage_pose + self.placement_error + self.bond_shift

    def wait(self, seconds: float) -> None:
        self.clock_s += seconds
        self.meter.advance(seconds, self.rng)

    def release_fixture(self) -> None:
        """Let go of the part: from now on only the bond holds it."""
        self._held_pose = self.stage.position
        self.released = True

    def measure(self, command: Pose6D | None = None, matrix: bool = False) -> Measurement:
        """Move (if a command is given), then read the detectors.

        A plain reading lights every input and takes one exposure. With ``matrix=True``
        the station lights one input at a time (a basis sweep, N exposures) and returns
        the full response matrix.
        """
        if command is not None and not self.released:
            self.wait(self.stage.move_to(command, self.rng))
        response = self.model.response(self.true_pose)
        exposures = self.model.n_channels if matrix else 1
        self.wait(exposures * self.meter.integration_s)
        measured_matrix = None
        if matrix:
            measured_matrix = self.meter.read(response, self.rng)
            channels = np.diag(measured_matrix).copy()
        else:
            channels = self.meter.read(response.sum(axis=1), self.rng)
        self.n_measurements += 1
        return Measurement(
            index=self.n_measurements,
            time_s=self.clock_s,
            command=self.stage.commanded,
            channels=channels,
            matrix=measured_matrix,
            true_pose=self.true_pose,
        )

    def run_inference(
        self, weights: ArrayLike, inputs: ArrayLike, averages: int = 16
    ) -> NDArray[np.float64]:
        """Compute ``y = W x`` on the assembled unit: program weights, drive inputs, read outputs.

        Averages several exposures, as a production test would, to beat down readout noise.
        """
        effective = self.model.effective_weights(weights, self.true_pose)
        true_outputs = effective @ np.asarray(inputs, dtype=float)
        self.wait(averages * self.meter.integration_s)
        readings = [self.meter.read(true_outputs, self.rng) for _ in range(averages)]
        return np.asarray(np.mean(readings, axis=0), dtype=float)
