"""Shared machinery for every search algorithm.

An ``Optimizer`` never touches the station directly. It works through a ``Probe``,
which converts the optimizer's normalised coordinates into a stage command, takes a
measurement and hands back one number. Optimizers are written as generators that
yield a ``StepEvent`` after every station action, so a UI can animate a search while
it runs and a file can replay it afterwards.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from collections.abc import Iterator, Sequence
from dataclasses import dataclass
from typing import Any

import numpy as np
from numpy.typing import ArrayLike, NDArray

from opu_align.geometry.pose import AXIS_NAMES, Pose6D
from opu_align.merit.functions import MeritFunction
from opu_align.station.station import AlignmentStation, Measurement

PHASES = ("coarse", "fine", "polish", "tack", "cure", "release", "verify")
KINDS = ("probe", "accept", "reject", "cure_tick", "snapshot", "done")


@dataclass(frozen=True)
class StepEvent:
    """One station action, in the form that is saved, streamed and animated."""

    i: int  # measurement count
    t_s: float  # cumulative station time
    phase: str  # one of PHASES
    kind: str  # one of KINDS
    q: tuple[float, ...]  # commanded pose (x, y, z in um; rx, ry, rz in mrad)
    merit: float  # measured merit, noise included
    channels: tuple[float, ...]  # measured power per channel
    best_i: int  # measurement index of the best point so far in this stage
    note: str = ""  # short caption for humans
    aux: dict[str, Any] | None = None  # optimizer-specific extras (simplex, gradient, ...)
    truth: dict[str, Any] | None = None  # ground truth the search never saw

    def to_dict(self) -> dict[str, Any]:
        """The one and only serialiser for events."""
        out: dict[str, Any] = {
            "i": self.i,
            "t_s": round(self.t_s, 4),
            "phase": self.phase,
            "kind": self.kind,
            "q": [round(v, 5) for v in self.q],
            "merit": round(self.merit, 6),
            "channels": [round(v, 5) for v in self.channels],
            "best_i": self.best_i,
            "note": self.note,
        }
        if self.aux is not None:
            out["aux"] = self.aux
        if self.truth is not None:
            out["truth"] = self.truth
        return out


@dataclass(frozen=True)
class Sample:
    """A measurement as an optimizer sees it: where (normalised) and how good."""

    u: NDArray[np.float64]
    merit: float
    measurement: Measurement


class Probe:
    """An optimizer's view of the station, restricted to a few active axes.

    Coordinates ``u`` are offsets from ``center`` in units of each axis's tolerance
    scale, so a step of 1.0 means "about one beam width" on every axis.
    """

    def __init__(
        self,
        station: AlignmentStation,
        merit: MeritFunction,
        axes: Sequence[str],
        center: Pose6D,
        scales: Pose6D,
        phase: str,
        max_measurements: int = 2000,
    ) -> None:
        self.station = station
        self.merit = merit
        self.axes = tuple(axes)
        self.center = center
        self.phase = phase
        self.best: Sample | None = None
        self._indices = [AXIS_NAMES.index(axis) for axis in self.axes]
        self._scales = scales.as_array()[self._indices]
        self._budget_end = station.n_measurements + max_measurements

    @property
    def dim(self) -> int:
        return len(self.axes)

    @property
    def exhausted(self) -> bool:
        return self.station.n_measurements >= self._budget_end

    def to_pose(self, u: ArrayLike) -> Pose6D:
        pose = self.center.as_array()
        pose[self._indices] += np.asarray(u, dtype=float) * self._scales
        return Pose6D.from_array(pose)

    def measure(self, u: ArrayLike) -> Sample:
        """Move to ``u``, read the detectors and score the reading."""
        point = np.asarray(u, dtype=float).copy()
        measurement = self.station.measure(self.to_pose(point), matrix=self.merit.needs_matrix)
        sample = Sample(point, self.merit.evaluate(measurement), measurement)
        if self.best is None or sample.merit > self.best.merit:
            self.best = sample
        return sample

    def event(
        self, sample: Sample, kind: str, note: str = "", aux: dict[str, Any] | None = None
    ) -> StepEvent:
        measurement = sample.measurement
        best = self.best if self.best is not None else sample
        return StepEvent(
            i=measurement.index,
            t_s=measurement.time_s,
            phase=self.phase,
            kind=kind,
            q=tuple(measurement.command.as_array().tolist()),
            merit=sample.merit,
            channels=tuple(measurement.channels.tolist()),
            best_i=best.measurement.index,
            note=note,
            aux=aux,
            truth={"q_true": [round(v, 5) for v in self.station.truth_of(measurement).as_array()]},
        )


class Optimizer(ABC):
    """A search strategy. ``run`` yields one event per measurement; the result is ``probe.best``."""

    name: str

    @abstractmethod
    def run(self, probe: Probe, start: NDArray[np.float64]) -> Iterator[StepEvent]: ...
