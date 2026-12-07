"""The motion stage: a hexapod that never lands exactly where it was told to go."""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

from opu_align.geometry.pose import Pose6D


@dataclass
class Hexapod:
    """Six-axis positioner with finite resolution, repeatability and travel.

    Defaults follow the published figures for a PI H-811.I2 miniature hexapod
    (minimum incremental motion 0.2 / 0.2 / 0.08 um and 2.5-5 urad; repeatability of
    roughly +/-0.1 um and +/-2 urad).
    """

    resolution: Pose6D = Pose6D(0.2, 0.2, 0.08, 0.0025, 0.0025, 0.005)
    repeatability: Pose6D = Pose6D(0.05, 0.05, 0.03, 0.002, 0.002, 0.002)  # 1 sigma per move
    travel: Pose6D = Pose6D(1000.0, 1000.0, 1000.0, 100.0, 100.0, 100.0)  # +/- limits
    settle_s: float = 0.02
    speed_um_per_s: float = 2000.0
    speed_mrad_per_s: float = 200.0
    commanded: Pose6D = field(default_factory=Pose6D)
    position: Pose6D = field(default_factory=Pose6D)  # where the stage really is

    def move_to(self, command: Pose6D, rng: np.random.Generator) -> float:
        """Move to ``command``; returns the time the move took in seconds."""
        limit = self.travel.as_array()
        step = self.resolution.as_array()
        target = np.clip(command.as_array(), -limit, limit)
        target = np.round(target / step) * step  # the controller's position grid
        distance = np.abs(target - self.commanded.as_array())
        if not distance.any():
            return 0.0  # already there: no move, no new positioning error
        landing = target + rng.normal(0.0, self.repeatability.as_array())
        self.commanded = Pose6D.from_array(target)
        self.position = Pose6D.from_array(landing)
        slew_s = max(
            distance[:3].max() / self.speed_um_per_s, distance[3:].max() / self.speed_mrad_per_s
        )
        return float(self.settle_s + slew_s)
