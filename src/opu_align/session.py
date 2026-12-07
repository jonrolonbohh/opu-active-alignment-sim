"""One unit, start to finish: the process traveler.

``AlignmentSession.run()`` reads like the work instruction for the station::

    align   coarse search -> topology check -> fine stages -> coupled polish
    bond    pre-compensate -> tack -> full cure -> fixture release
    verify  response sweep -> weight reconstruction -> known-answer test

It yields a ``StepEvent`` for every station action and leaves a ``UnitRecord``, a
``VerificationReport`` and a ``Trace`` behind.
"""

from __future__ import annotations

from collections.abc import Iterator
from dataclasses import dataclass, field
from typing import Any

import numpy as np

from opu_align.bonding.adhesive import BondJoint
from opu_align.bonding.compensation import CureShiftCompensator
from opu_align.bonding.cure import CureProcess
from opu_align.compute.processor import OpticalProcessor
from opu_align.geometry.pose import AXIS_NAMES, AXIS_UNITS, Pose6D
from opu_align.io.trace import SCHEMA_VERSION, Trace, rounded
from opu_align.scenarios import Scenario
from opu_align.search.base import Optimizer, StepEvent
from opu_align.search.local import LOCAL_OPTIMIZERS
from opu_align.search.pipeline import default_pipeline
from opu_align.station.sensors import NOISE_LEVELS, PowerMeter
from opu_align.station.station import AlignmentStation
from opu_align.verify.inference import InferenceVerifier, VerificationReport

METROLOGY_SIGMA = Pose6D(0.05, 0.05, 0.05, 0.003, 0.003, 0.003)  # cure-shift measurement noise


@dataclass(frozen=True)
class UnitRecord:
    """What the station logs for every unit it builds."""

    serial: int
    q0: Pose6D  # placement error as loaded (ground truth)
    q_opt: Pose6D  # stage command at the end of alignment
    prebond_offset: Pose6D  # deliberate offset applied before cure
    m_prebond: float
    dq_cure: Pose6D  # cure shift as measured by metrology
    m_postbond: float
    t_cycle_s: float
    n_measurements: int
    passed: bool


@dataclass
class AlignmentSession:
    scenario: Scenario
    optimizer: str = "hill-climb"
    noise: str = "medium"
    seed: int = 0
    placement_error: Pose6D | None = None  # drawn from the capture range if not given
    compensator: CureShiftCompensator | None = None
    serial: int = 1
    events: list[StepEvent] = field(default_factory=list)

    def __post_init__(self) -> None:
        # Two independent streams from one seed: how this unit was built (placement, joint)
        # and what the station does to it (stage scatter, detector noise).
        unit_stream, station_stream = np.random.SeedSequence(self.seed).spawn(2)
        rng = np.random.default_rng(unit_stream)
        if self.placement_error is None:
            capture = self.scenario.capture_range.as_array()
            self.placement_error = Pose6D.from_array(rng.uniform(-1.0, 1.0, 6) * capture)
        self.joint: BondJoint = self.scenario.joint.as_built(rng, self.scenario.variation)
        self.station = AlignmentStation(
            self.scenario.model,
            meter=PowerMeter(relative_noise=NOISE_LEVELS[self.noise]),
            placement_error=self.placement_error,
            seed=station_stream,
        )
        self.processor = OpticalProcessor.reference(self.scenario.model.n_channels, seed=1)
        self.verifier = InferenceVerifier(self.processor, self.scenario.limits)
        self.report: VerificationReport | None = None
        self.record: UnitRecord | None = None
        self._phase_time: dict[str, float] = {}

    # ---- the traveler -------------------------------------------------------------

    def run(self) -> Iterator[StepEvent]:
        for step in (self.align, self.bond, self.verify):
            started = self.station.clock_s
            for event in step():
                self.events.append(event)
                yield event
            self._phase_time[step.__name__] = self.station.clock_s - started

    def align(self) -> Iterator[StepEvent]:
        """Search for the best pose with the chosen optimizer."""
        search: Optimizer = LOCAL_OPTIMIZERS[self.optimizer]()
        pipeline = default_pipeline(
            self.station,
            search,
            self.scenario.capture_range,
            fine_merit=self.scenario.fine_merit,
            lobe_pitch_um=self.scenario.lobe_pitch_um,
        )
        yield from pipeline.run(self.station)
        self._q_opt = pipeline.result

    def bond(self) -> Iterator[StepEvent]:
        """Offset for the expected cure shift, cure the adhesive, release the fixture."""
        merit = self.scenario.fine_merit
        aligned = self.station.measure(self._q_opt, matrix=merit.needs_matrix)
        self._m_prebond = merit.evaluate(aligned)

        target = self.compensator.prebond_target(self._q_opt) if self.compensator else self._q_opt
        self._prebond_offset = target - self._q_opt
        self.station.measure(target)  # park where the glue will pull the part home

        process = CureProcess(self.scenario.adhesive)
        last = None
        for event in process.run(self.station, self.joint, merit):
            last = event
            yield event
        assert last is not None
        self._m_postbond = last.merit
        noise = self.station.rng.normal(0.0, METROLOGY_SIGMA.as_array())
        self._dq_cure = Pose6D.from_array(self.station.bond_shift.as_array() + noise)

    def verify(self) -> Iterator[StepEvent]:
        """Prove the bonded unit still computes the reference answers."""
        self.report = self.verifier.run(self.station)
        verdict = "PASS" if self.report.passed else "FAIL"
        failed = [name for name, ok in self.report.checks.items() if not ok]
        note = f"verification {verdict}" + (f": {', '.join(failed)}" if failed else "")
        measurement = self.station.measure(matrix=self.scenario.fine_merit.needs_matrix)
        assert self.placement_error is not None
        self.record = UnitRecord(
            serial=self.serial,
            q0=self.placement_error,
            q_opt=self._q_opt,
            prebond_offset=self._prebond_offset,
            m_prebond=self._m_prebond,
            dq_cure=self._dq_cure,
            m_postbond=self._m_postbond,
            t_cycle_s=self.station.clock_s,
            n_measurements=self.station.n_measurements,
            passed=self.report.passed,
        )
        yield StepEvent(
            i=measurement.index,
            t_s=measurement.time_s,
            phase="verify",
            kind="done",
            q=tuple(measurement.command.as_array().tolist()),
            merit=self.scenario.fine_merit.evaluate(measurement),
            channels=tuple(measurement.channels.tolist()),
            best_i=measurement.index,
            note=note,
            aux=self.report.to_dict(),
            truth={"q_true": rounded(self.station.truth_of(measurement).as_array())},
        )

    # ---- results ------------------------------------------------------------------

    def run_to_completion(self) -> UnitRecord:
        for _ in self.run():
            pass
        assert self.record is not None
        return self.record

    def header(self) -> dict[str, Any]:
        scales = self.scenario.model.axis_scales().as_array()
        assert self.placement_error is not None
        return {
            "schema_version": SCHEMA_VERSION,
            "scenario": {"name": self.scenario.name, "title": self.scenario.title},
            "axes": [
                {"name": name, "unit": unit, "scale": round(float(scale), 5)}
                for name, unit, scale in zip(AXIS_NAMES, AXIS_UNITS, scales, strict=True)
            ],
            "optimizer": {"name": self.optimizer},
            "merit": {"name": self.scenario.fine_merit.name},
            "noise": self.noise,
            "seed": self.seed,
            "n_channels": self.scenario.model.n_channels,
            "compensated": self.compensator is not None,
            "truth": {"placement_error": rounded(self.placement_error.as_array())},
            "landscape_ref": f"landscape-{self.scenario.name}.json",
        }

    def trace(self) -> Trace:
        """The whole run as a trace (runs the session first if it has not run yet)."""
        if self.record is None:
            self.run_to_completion()
        assert self.record is not None and self.report is not None
        summary = {
            "q_final": rounded(self.record.q_opt.as_array()),
            "prebond_offset": rounded(self.record.prebond_offset.as_array()),
            "dq_cure": rounded(self.station.bond_shift.as_array()),
            "q_true_final": rounded(self.station.true_pose.as_array()),
            "m_prebond": round(self.record.m_prebond, 5),
            "m_postbond": round(self.record.m_postbond, 5),
            "n_meas": self.record.n_measurements,
            "t_total_s": round(self.record.t_cycle_s, 3),
            "t_phase_s": {name: round(seconds, 3) for name, seconds in self._phase_time.items()},
            "W_ref": rounded(self.report.w_ref, 4),
            "W_eff": rounded(self.report.w_eff, 4),
            "lsb": round(self.processor.lsb, 5),
            "verdict": self.report.to_dict(),
        }
        return Trace(self.header(), [event.to_dict() for event in self.events], summary)
