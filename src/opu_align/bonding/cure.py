"""The fixation sequence: tack, full cure, fixture release, with power watched throughout.

While the gripper still holds the part, only some of the shrinkage shows up as
motion; the rest is stored as stress and appears the moment the fixture lets go.
That is why a unit can look fine through the whole cure and then drop at release,
with the stage encoders showing no motion at all.
"""

from __future__ import annotations

from collections.abc import Iterator
from dataclasses import dataclass, field

import numpy as np

from opu_align.bonding.adhesive import Adhesive, BondJoint
from opu_align.geometry.pose import Pose6D
from opu_align.merit.functions import MeritFunction
from opu_align.search.base import StepEvent
from opu_align.station.station import AlignmentStation, Measurement


@dataclass
class CureProcess:
    adhesive: Adhesive
    irradiance_mw_cm2: float = 100.0
    tack_s: float = 3.0
    full_cure_s: float = 30.0
    tick_s: float = 1.0
    held_fraction: float = 0.65  # share of the shift that appears while the gripper holds
    release_scatter: Pose6D = field(default_factory=lambda: Pose6D(0.05, 0.05, 0.02))  # 1 sigma

    def run(
        self, station: AlignmentStation, joint: BondJoint, merit: MeritFunction
    ) -> Iterator[StepEvent]:
        """Cure the joint on the station, yielding one event per monitoring tick."""
        start_shift = station.bond_shift
        dose = 0.0

        def monitor(phase: str, kind: str, note: str = "", conversion: float = 0.0) -> StepEvent:
            measurement = station.measure(matrix=merit.needs_matrix)
            return _event(
                station, measurement, merit, phase, kind, note, {"conversion": round(conversion, 4)}
            )

        yield monitor("tack", "snapshot", "pre-bond reading: UV on")
        for phase, duration in (("tack", self.tack_s), ("cure", self.full_cure_s)):
            for _ in range(int(round(duration / self.tick_s))):
                station.wait(self.tick_s)
                dose += self.irradiance_mw_cm2 * self.tick_s
                conversion = self.adhesive.conversion(dose)
                moved = joint.cure_shift(self.adhesive, conversion * self.held_fraction)
                station.bond_shift = start_shift + moved
                yield monitor(phase, "cure_tick", conversion=conversion)

        # Release: the stored stress relaxes and the rest of the shift appears at once.
        conversion = self.adhesive.conversion(dose)
        spring_back = Pose6D.from_array(station.rng.normal(0.0, self.release_scatter.as_array()))
        station.release_fixture()
        station.bond_shift = start_shift + joint.cure_shift(self.adhesive, conversion) + spring_back
        station.wait(1.0)
        yield monitor(
            "release", "snapshot", "fixture released: bond now holds the part", conversion
        )


def _event(
    station: AlignmentStation,
    measurement: Measurement,
    merit: MeritFunction,
    phase: str,
    kind: str,
    note: str,
    aux: dict[str, float],
) -> StepEvent:
    return StepEvent(
        i=measurement.index,
        t_s=measurement.time_s,
        phase=phase,
        kind=kind,
        q=tuple(measurement.command.as_array().tolist()),
        merit=merit.evaluate(measurement),
        channels=tuple(np.asarray(measurement.channels).tolist()),
        best_i=measurement.index,
        note=note,
        aux=dict(aux),
        truth={"q_true": [round(v, 5) for v in station.truth_of(measurement).as_array()]},
    )
