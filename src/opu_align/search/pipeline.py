"""The staged alignment recipe: which axes to move, in what order, with which search.

A six-axis search from a cold start is slow and fragile. Real recipes split the
problem: find light on the two lateral axes, confirm it is the *right* light, then
refine groups of axes in order of sensitivity, and finish with a coupled polish.

    coarse (x, y)  ->  topology check  ->  fine (x, y, roll)  ->  z  ->  (pitch, yaw)  ->  polish

Axes whose placement tolerance is already far inside their optical tolerance are
skipped: moving an axis the budget says you do not need only adds time and noise.
"""

from __future__ import annotations

from collections.abc import Iterator
from dataclasses import dataclass, field

import numpy as np

from opu_align.geometry.pose import AXIS_NAMES, Pose6D
from opu_align.merit.functions import MeritFunction, TotalPower
from opu_align.search.acquisition import SpiralScan
from opu_align.search.base import Optimizer, Probe, StepEvent
from opu_align.station.station import AlignmentStation


@dataclass(frozen=True)
class Stage:
    """One step of the recipe: a search over a few axes."""

    phase: str  # "coarse", "fine" or "polish"
    axes: tuple[str, ...]
    optimizer: Optimizer
    merit: MeritFunction
    label: str = ""


@dataclass
class StagedAlignment:
    """Runs a list of stages in order, each starting where the last one finished."""

    stages: list[Stage]
    lobe_pitch_um: float | None = None  # channel pitch, if neighbouring-channel lobes exist
    min_light: float = 0.02  # mean power below this is "no light": nothing to register
    max_measurements_per_stage: int = 2000
    result: Pose6D = field(default_factory=Pose6D)

    def run(self, station: AlignmentStation) -> Iterator[StepEvent]:
        scales = station.model.axis_scales()
        for stage in self.stages:
            probe = Probe(
                station,
                stage.merit,
                stage.axes,
                center=station.stage.commanded,
                scales=scales,
                phase=stage.phase,
                max_measurements=self.max_measurements_per_stage,
            )
            yield from stage.optimizer.run(probe, np.zeros(probe.dim))
            if stage.phase == "coarse" and self.lobe_pitch_um is not None:
                yield from self._topology_check(station, probe)
        self.result = station.stage.commanded

    def _topology_check(self, station: AlignmentStation, probe: Probe) -> Iterator[StepEvent]:
        """Confirm channel k lights detector k, and hop by whole pitches if it does not.

        First light may be the fibre array sitting one channel over: N-1 channels
        couple into the wrong neighbour and total power looks almost perfect. A basis
        sweep shows which diagonal of the response matrix is bright; an offset of k
        channels is fixed by moving k pitches.
        """
        assert self.lobe_pitch_um is not None
        for _ in range(4):
            measurement = station.measure(matrix=True)
            assert measurement.matrix is not None
            n = measurement.matrix.shape[0]
            offsets = range(-(n - 1), n)
            brightness = [float(np.diag(measurement.matrix, k).sum()) for k in offsets]
            offset = list(offsets)[int(np.argmax(brightness))]
            lit = max(brightness) / n >= self.min_light
            if not lit:
                offset = 0  # the brightest diagonal is only noise: do not hop on it
            sample_merit = (
                probe.merit.evaluate(measurement) if not probe.merit.needs_matrix else 0.0
            )
            if not lit:
                verdict = "no light to register, skipped"
            elif offset == 0:
                verdict = "channels registered"
            else:
                verdict = f"off by {offset:+d} channel(s): hop"
            yield StepEvent(
                i=measurement.index,
                t_s=measurement.time_s,
                phase="coarse",
                kind="snapshot",
                q=tuple(measurement.command.as_array().tolist()),
                merit=sample_merit,
                channels=tuple(measurement.channels.tolist()),
                best_i=measurement.index,
                note=f"topology check: {verdict}",
                aux={"channel_offset": offset},
                truth={"q_true": [round(v, 5) for v in station.truth_of(measurement).as_array()]},
            )
            if offset == 0:
                return
            hop = station.stage.commanded.as_array()
            hop[0] += offset * self.lobe_pitch_um
            station.measure(Pose6D.from_array(hop))


def default_pipeline(
    station: AlignmentStation,
    optimizer: Optimizer,
    capture_range: Pose6D,
    fine_merit: MeritFunction | None = None,
    lobe_pitch_um: float | None = None,
    skip_below: float = 0.05,
    coarse_above: float = 1.5,
) -> StagedAlignment:
    """Build the standard recipe for a station, using ``optimizer`` for every local stage.

    The order is set by sensitivity. Each axis's placement tolerance (``capture_range``)
    is divided by its optical tolerance: the result says how many "beam widths" of
    uncertainty that axis starts with.

    * Below ``skip_below`` the axis is left alone: it is already good enough.
    * Axis groups are aligned most-uncertain first.
    * If the worst group starts more than ``coarse_above`` widths out, the detectors
      may read nothing at all, so the recipe opens with a spiral scan on that group.
    """
    merit = fine_merit if fine_merit is not None else TotalPower()
    uncertainty = capture_range.as_array() / station.model.axis_scales().as_array()
    widths = dict(zip(AXIS_NAMES, uncertainty, strict=True))

    def keep(*names: str) -> tuple[str, ...]:
        return tuple(name for name in names if widths[name] > skip_below)

    groups = [
        (keep("x_um", "y_um", "rz_mrad"), "lateral + roll"),
        (keep("z_um"), "working distance"),
        (keep("rx_mrad", "ry_mrad"), "tip + tilt"),
    ]
    groups = [group for group in groups if group[0]]
    groups.sort(key=lambda group: max(widths[name] for name in group[0]), reverse=True)

    stages: list[Stage] = []
    first_axes = groups[0][0]
    if len(first_axes) >= 2 and max(widths[name] for name in first_axes[:2]) > coarse_above:
        stages.append(Stage("coarse", first_axes[:2], SpiralScan(), TotalPower(), "first light"))
    stages += [Stage("fine", axes, optimizer, merit, label) for axes, label in groups]
    everything = keep(*AXIS_NAMES)
    stages.append(Stage("polish", everything, optimizer, merit, "coupled polish"))
    return StagedAlignment(stages, lobe_pitch_um=lobe_pitch_um)
