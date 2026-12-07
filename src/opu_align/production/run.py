"""Production: build many units, learn the cure shift, and count what passes.

The compensator starts empty. The first few units are characterisation builds with
no offset; once the mean shift is established it is fed forward to every later unit.
Comparing a run with and without that feed-forward shows what compensation is worth
in yield.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

from opu_align.bonding.compensation import CureShiftCompensator
from opu_align.geometry.pose import Pose6D
from opu_align.scenarios import Scenario
from opu_align.session import AlignmentSession, UnitRecord


@dataclass
class ProductionRun:
    scenario: Scenario
    optimizer: str = "hill-climb"
    n_units: int = 30
    compensate: bool = True
    noise: str = "medium"
    seed: int = 0
    records: list[UnitRecord] = field(default_factory=list)
    compensator: CureShiftCompensator = field(default_factory=CureShiftCompensator)

    def run(self) -> list[UnitRecord]:
        for serial in range(1, self.n_units + 1):
            session = AlignmentSession(
                self.scenario,
                self.optimizer,
                self.noise,
                seed=self.seed * 10_000 + serial,
                compensator=self.compensator if self.compensate else None,
                serial=serial,
            )
            record = session.run_to_completion()
            # what the glue did relative to where we parked it is the shift to learn
            self.compensator.observe(record.dq_cure)
            self.records.append(record)
        return self.records

    @property
    def yield_fraction(self) -> float:
        return float(np.mean([record.passed for record in self.records]))

    @property
    def mean_cycle_s(self) -> float:
        return float(np.mean([record.t_cycle_s for record in self.records]))

    def yield_after_learning(self) -> float:
        """Yield over the units built after the characterisation builds."""
        later = self.records[self.compensator.min_units :]
        return float(np.mean([record.passed for record in later])) if later else float("nan")


def yield_lower_bound(passes: int, total: int, confidence: float = 0.95) -> float:
    """One-sided lower confidence bound on yield when every unit passed.

    100 passes out of 100 does not prove 100 % yield: it supports "at least 97 %"
    at 95 % confidence, because 0.05 ** (1 / 100) = 0.970.
    """
    if passes != total:
        raise ValueError("this simple bound only applies when every unit passed")
    return float((1.0 - confidence) ** (1.0 / total))


@dataclass(frozen=True)
class StationQualification:
    repeats: int
    command_spread: Pose6D  # 1 sigma of the final stage command, unit reloaded identically
    residual_error: Pose6D  # RMS of the true pose error at the end of alignment
    merit_mean: float
    merit_spread: float
    align_time_mean_s: float


def qualify_station(
    scenario: Scenario,
    optimizer: str = "hill-climb",
    repeats: int = 10,
    noise: str = "medium",
    seed: int = 0,
) -> StationQualification:
    """Align the same golden unit repeatedly: how repeatable and accurate is the station?"""
    capture = scenario.capture_range.as_array()
    golden = Pose6D.from_array(np.random.default_rng(seed).uniform(-0.6, 0.6, 6) * capture)
    commands, errors, merits, times = [], [], [], []
    for repeat in range(repeats):
        session = AlignmentSession(
            scenario, optimizer, noise, seed=seed + 1 + repeat, placement_error=golden
        )
        events = list(session.align())
        commands.append(session.station.stage.commanded.as_array())
        errors.append(session.station.true_pose.as_array())
        merits.append(events[-1].merit)
        times.append(session.station.clock_s)
    return StationQualification(
        repeats=repeats,
        command_spread=Pose6D.from_array(np.std(commands, axis=0, ddof=1)),
        residual_error=Pose6D.from_array(np.sqrt(np.mean(np.square(errors), axis=0))),
        merit_mean=float(np.mean(merits)),
        merit_spread=float(np.std(merits, ddof=1)),
        align_time_mean_s=float(np.mean(times)),
    )


def trained_compensator(
    scenario: Scenario, optimizer: str = "gradient-ascent", n_units: int = 8, seed: int = 99
) -> CureShiftCompensator:
    """A compensator that has already watched ``n_units`` characterisation builds."""
    run = ProductionRun(scenario, optimizer, n_units=n_units, compensate=False, seed=seed)
    run.run()
    return run.compensator
