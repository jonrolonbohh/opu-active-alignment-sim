"""Local refinement: climb from first light to the peak.

Four strategies with different appetites for measurements and tolerance for noise.
All of them maximise, work in normalised coordinates (see ``Probe``) and stop on a
step-size or iteration limit.
"""

from __future__ import annotations

from collections.abc import Iterator
from dataclasses import dataclass, field

import numpy as np
from numpy.typing import NDArray

from opu_align.search.base import Optimizer, Probe, Sample, StepEvent

_FLOOR = 1e-6  # keeps log(merit) finite when a reading is at the noise floor


def _log_merit(sample: Sample) -> float:
    return float(np.log(max(sample.merit, _FLOOR)))


@dataclass(frozen=True)
class HillClimb(Optimizer):
    """Coordinate search: nudge one axis at a time, keep what helps, halve the step when stuck.

    No model and no gradient, so it is robust and easy to debug. The cost is many
    measurements, and slow progress along a diagonal ridge where axes are coupled.
    """

    initial_step: float = 1.0
    min_step: float = 0.03
    shrink: float = 0.5
    name: str = field(default="hill-climb", init=False)

    def run(self, probe: Probe, start: NDArray[np.float64]) -> Iterator[StepEvent]:
        current = probe.measure(start)
        yield probe.event(current, "accept", note="start")
        step = self.initial_step
        while step >= self.min_step and not probe.exhausted:
            improved = False
            for axis in range(probe.dim):
                for sign in (1.0, -1.0):
                    trial_point = current.u.copy()
                    trial_point[axis] += sign * step
                    trial = probe.measure(trial_point)
                    if trial.merit > current.merit:
                        current, improved = trial, True
                        yield probe.event(trial, "accept", aux={"step": step})
                        break
                    yield probe.event(trial, "reject", aux={"step": step})
            if not improved:
                step *= self.shrink
                # come back to the incumbent before the next, finer round
                home = probe.measure(current.u)
                yield probe.event(home, "probe", note=f"no gain: step -> {step:.3g} beam widths")
        final = probe.measure(current.u)
        yield probe.event(final, "done", note="hill climb converged")


@dataclass(frozen=True)
class GradientAscent(Optimizer):
    """Finite-difference gradient ascent on log(merit), with backtracking.

    Near a Gaussian peak ``log(merit)`` is a parabola, so a gradient step with
    ``learning_rate = 0.5`` is a Newton step that lands on the peak in one move.
    Each iteration costs ``2 * dim`` measurements for the gradient plus one or more
    for the step itself.
    """

    delta: float = 0.25  # finite-difference half step, in beam widths
    learning_rate: float = 0.5
    max_step: float = 3.0
    tolerance: float = 0.02
    max_iterations: int = 40
    name: str = field(default="gradient-ascent", init=False)

    def _estimate_gradient(
        self, probe: Probe, at: NDArray[np.float64]
    ) -> tuple[NDArray[np.float64], list[StepEvent]]:
        """Central differences: two measurements per axis."""
        gradient = np.zeros(probe.dim)
        events = []
        for axis in range(probe.dim):
            offset = np.zeros(probe.dim)
            offset[axis] = self.delta
            plus = probe.measure(at + offset)
            events.append(probe.event(plus, "probe"))
            minus = probe.measure(at - offset)
            events.append(probe.event(minus, "probe"))
            gradient[axis] = (_log_merit(plus) - _log_merit(minus)) / (2.0 * self.delta)
        return gradient, events

    def run(self, probe: Probe, start: NDArray[np.float64]) -> Iterator[StepEvent]:
        current = probe.measure(start)
        yield probe.event(current, "accept", note="start")
        for _ in range(self.max_iterations):
            if probe.exhausted:
                break
            gradient, events = self._estimate_gradient(probe, current.u)
            yield from events
            step = self.learning_rate * gradient
            norm = float(np.linalg.norm(step))
            if norm > self.max_step:
                step *= self.max_step / norm
            aux = {"gradient": [round(float(g), 4) for g in gradient]}
            moved = False
            for _backtrack in range(4):
                trial = probe.measure(current.u + step)
                if trial.merit > current.merit:
                    current, moved = trial, True
                    yield probe.event(trial, "accept", aux=aux)
                    break
                yield probe.event(trial, "reject", note="overshoot: halve the step", aux=aux)
                step *= 0.5
            if not moved or float(np.linalg.norm(step)) < self.tolerance:
                break
        final = probe.measure(current.u)
        yield probe.event(final, "done", note="gradient ascent converged")


@dataclass(frozen=True)
class DitherGradient(Optimizer):
    """Circular dither with lock-in detection, the method fast commercial aligners use.

    The stage traces a small circle; the signal then ripples in step with the motion.
    Correlating the readings with cos and sin of the circle angle (a lock-in) gives the
    gradient directly, and averaging over the whole circle rejects noise. The loop gain
    is halved whenever a step makes things worse, like a servo backing off from ringing.
    """

    radius: float = 0.3  # dither radius in beam widths
    points: int = 8
    gain: float = 0.5
    max_step: float = 3.0
    tolerance: float = 0.03
    max_iterations: int = 40
    name: str = field(default="dither-gradient", init=False)

    def _lock_in(
        self, probe: Probe, centre: NDArray[np.float64]
    ) -> tuple[NDArray[np.float64], list[StepEvent]]:
        """Dither each pair of axes around ``centre``; return d(log merit)/du and the events."""
        angles = 2.0 * np.pi * np.arange(self.points) / self.points
        gradient = np.zeros(probe.dim)
        events = []
        for first in range(0, probe.dim, 2):
            second = first + 1 if first + 1 < probe.dim else None
            readings = []
            for angle in angles:
                point = centre.copy()
                point[first] += self.radius * np.cos(angle)
                if second is not None:
                    point[second] += self.radius * np.sin(angle)
                sample = probe.measure(point)
                readings.append(sample.merit)
                events.append(probe.event(sample, "probe"))
            signal = np.array(readings)
            scale = 2.0 / (self.points * self.radius * max(float(signal.mean()), 0.05))
            gradient[first] = scale * float(signal @ np.cos(angles))
            if second is not None:
                gradient[second] = scale * float(signal @ np.sin(angles))
        return gradient, events

    def run(self, probe: Probe, start: NDArray[np.float64]) -> Iterator[StepEvent]:
        current = probe.measure(start)
        yield probe.event(current, "accept", note="start")
        gain, quiet_rounds = self.gain, 0
        for _ in range(self.max_iterations):
            if probe.exhausted or quiet_rounds >= 2:
                break
            gradient, events = self._lock_in(probe, current.u)
            yield from events
            step = gain * gradient
            norm = float(np.linalg.norm(step))
            if norm > self.max_step:
                step *= self.max_step / norm
            aux = {"gradient": [round(float(g), 4) for g in gradient], "gain": gain}
            trial = probe.measure(current.u + step)
            if trial.merit >= current.merit or norm < self.tolerance:
                current = trial
                yield probe.event(trial, "accept", aux=aux)
            else:
                gain *= 0.5
                yield probe.event(trial, "reject", note=f"overshoot: gain -> {gain:.3g}", aux=aux)
            quiet_rounds = quiet_rounds + 1 if norm < self.tolerance else 0
        final = probe.measure(current.u)
        yield probe.event(final, "done", note="dither lock converged")


@dataclass(frozen=True)
class NelderMead(Optimizer):
    """The downhill-simplex method, flipped to climb.

    Keeps ``dim + 1`` points and repeatedly replaces the worst by reflecting it through
    the others, stretching when that works and shrinking when it does not. It needs no
    gradient and handles coupled axes well, but noise can stall a small simplex.
    """

    initial_size: float = 1.0
    tolerance: float = 0.03
    max_iterations: int = 120
    name: str = field(default="nelder-mead", init=False)

    def run(self, probe: Probe, start: NDArray[np.float64]) -> Iterator[StepEvent]:
        origin = np.asarray(start, dtype=float)
        simplex: list[Sample] = []
        for vertex in range(probe.dim + 1):
            point = origin.copy()
            if vertex > 0:
                point[vertex - 1] += self.initial_size
            sample = probe.measure(point)
            simplex.append(sample)
            yield probe.event(sample, "probe", note="build simplex")

        def snapshot() -> dict[str, list[list[float]]]:
            poses = [probe.to_pose(s.u).as_array() for s in simplex]
            return {"simplex": [[round(float(v), 4) for v in pose] for pose in poses]}

        for _ in range(self.max_iterations):
            simplex.sort(key=lambda s: s.merit, reverse=True)  # best first
            best, worst, second_worst = simplex[0], simplex[-1], simplex[-2]
            size = max(float(np.linalg.norm(s.u - best.u)) for s in simplex[1:])
            if size < self.tolerance or probe.exhausted:
                break
            centroid = np.mean([s.u for s in simplex[:-1]], axis=0)
            reflected = probe.measure(centroid + (centroid - worst.u))
            if reflected.merit > best.merit:
                expanded = probe.measure(centroid + 2.0 * (centroid - worst.u))
                yield probe.event(reflected, "probe", note="reflect")
                if expanded.merit > reflected.merit:
                    simplex[-1] = expanded
                    yield probe.event(expanded, "accept", note="expand", aux=snapshot())
                else:
                    simplex[-1] = reflected
                    yield probe.event(
                        expanded, "reject", note="expand overshot: keep the flip", aux=snapshot()
                    )
            elif reflected.merit > second_worst.merit:
                simplex[-1] = reflected
                yield probe.event(reflected, "accept", note="reflect", aux=snapshot())
            else:
                yield probe.event(reflected, "reject", note="reflect failed")
                contracted = probe.measure(centroid + 0.5 * (worst.u - centroid))
                if contracted.merit > worst.merit:
                    simplex[-1] = contracted
                    yield probe.event(contracted, "accept", note="contract", aux=snapshot())
                else:
                    yield probe.event(contracted, "reject", note="shrink toward best")
                    for index in range(1, len(simplex)):
                        shrunk = probe.measure(best.u + 0.5 * (simplex[index].u - best.u))
                        simplex[index] = shrunk
                        yield probe.event(shrunk, "probe", note="shrink", aux=snapshot())
        simplex.sort(key=lambda s: s.merit, reverse=True)
        final = probe.measure(simplex[0].u)
        yield probe.event(final, "done", note="simplex converged")


LOCAL_OPTIMIZERS: dict[str, type[Optimizer]] = {
    "hill-climb": HillClimb,
    "gradient-ascent": GradientAscent,
    "dither-gradient": DitherGradient,
    "nelder-mead": NelderMead,
}
