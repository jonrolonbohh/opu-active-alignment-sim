"""Export everything the web app replays: preset traces, landscapes and summary tables."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from opu_align import __version__
from opu_align.bonding.compensation import CureShiftCompensator
from opu_align.compute.processor import OpticalProcessor, known_answer_vectors
from opu_align.geometry.pose import Pose6D
from opu_align.io.trace import rounded
from opu_align.landscape import landscape
from opu_align.optics.coupling import coupling_efficiency
from opu_align.optics.models import SMF28_AT_1550
from opu_align.optics.tolerance import sensitivity_table
from opu_align.production.run import ProductionRun, qualify_station, trained_compensator
from opu_align.scenarios import METASURFACE, SCENARIOS, Scenario
from opu_align.search.local import LOCAL_OPTIMIZERS
from opu_align.session import AlignmentSession
from opu_align.station.sensors import NOISE_LEVELS

# Two hand-picked starting errors per scenario. "B" is the awkward one.
STARTS: dict[str, dict[str, Pose6D]] = {
    "fiber-array": {
        "A": Pose6D(-35.0, 22.0, 12.0, 1.0, -1.0, 2.5),
        "B": Pose6D(90.0, -15.0, -20.0, -1.5, 1.0, -3.5),  # nearest light is the wrong channel
    },
    "metasurface": {
        "A": Pose6D(-2.0, 1.5, 18.0, 0.05, -0.24, -0.6),
        "B": Pose6D(2.6, -2.4, -25.0, -0.22, 0.18, 0.8),
    },
}
START_LABELS = {"A": "typical placement", "B": "awkward placement"}


def trace_id(scenario: str, optimizer: str, noise: str, start: str, compensated: bool) -> str:
    return f"{scenario}__{optimizer}__{noise}__{start}__{'comp' if compensated else 'nocomp'}"


def _landscapes(scenario: Scenario) -> list[dict[str, Any]]:
    model = scenario.model
    if scenario.name == "fiber-array":
        views = [
            landscape(model, "total-power", ("x_um", "y_um"), (170.0, 60.0), (171, 61), "coarse"),
            landscape(model, "total-power", ("x_um", "y_um"), (12.0, 12.0), (61, 61), "fine"),
        ]
    else:
        views = [
            landscape(model, "total-power", ("rx_mrad", "ry_mrad"), (0.4, 0.4), (61, 61), "coarse"),
            landscape(model, "matrix-fidelity", ("x_um", "y_um"), (8.0, 8.0), (65, 65), "fine"),
        ]
    return [view.to_dict() for view in views]


def _production(scenario: Scenario, n_units: int = 40) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for label, compensate in (("without", False), ("with", True)):
        run = ProductionRun(scenario, "gradient-ascent", n_units, compensate, seed=1)
        run.run()
        out[label] = {
            "yield": round(run.yield_fraction, 4),
            "yield_after_learning": round(run.yield_after_learning(), 4),
            "mean_cycle_s": round(run.mean_cycle_s, 2),
            "learned_shift": rounded(run.compensator.expected_shift().as_array(), 4),
            "units": [
                {
                    "serial": r.serial,
                    "pass": r.passed,
                    "m_prebond": round(r.m_prebond, 4),
                    "m_postbond": round(r.m_postbond, 4),
                    "dq_cure": rounded(r.dq_cure.as_array(), 4),
                    "offset": rounded(r.prebond_offset.as_array(), 4),
                    "t_cycle_s": round(r.t_cycle_s, 2),
                }
                for r in run.records
            ],
        }
    return out


def _qualification(scenario: Scenario) -> dict[str, Any]:
    q = qualify_station(scenario, "gradient-ascent")
    return {
        "repeats": q.repeats,
        "command_spread": rounded(q.command_spread.as_array(), 4),
        "residual_error": rounded(q.residual_error.as_array(), 4),
        "merit_mean": round(q.merit_mean, 5),
        "merit_spread": round(q.merit_spread, 5),
        "align_time_mean_s": round(q.align_time_mean_s, 2),
    }


def coupling_golden() -> list[dict[str, float]]:
    """Reference values of the coupling formula, used to check the browser's copy of it."""
    cases = []
    for dx, dy, tilt_mrad, gap in [
        (0, 0, 0, 0),
        (1, 0, 0, 0),
        (2.5, 0, 0, 0),
        (0, 5.2, 0, 0),
        (0, 0, 30, 0),
        (0, 0, 0, 55),
        (1.5, -2.0, 20, 40),
        (3.0, 1.0, -45, -80),
    ]:
        eta = coupling_efficiency(SMF28_AT_1550, dx, dy, tilt_mrad * 1e-3, 0.0, gap)
        cases.append({"dx": dx, "dy": dy, "tilt_mrad": tilt_mrad, "gap": gap, "eta": float(eta)})
    return cases


def _showcase_seed(scenario: Scenario, compensator: CureShiftCompensator) -> int:
    """First seed whose unit fails without compensation and passes with it.

    The same unit is then exported both ways, so the two traces differ only in the
    pre-compensation offset.
    """
    start = STARTS[scenario.name]["A"]
    for seed in range(7, 200):
        outcomes = []
        for comp in (None, compensator):
            session = AlignmentSession(
                scenario, "gradient-ascent", "medium", seed, placement_error=start, compensator=comp
            )
            outcomes.append(session.run_to_completion().passed)
        if outcomes == [False, True]:
            return seed
    raise RuntimeError("no showcase seed found")


def kernel_sweep() -> dict[str, Any]:
    """Effective weights of the metasurface tile as the die slides sideways by up to one pixel."""
    model = METASURFACE.model
    processor = OpticalProcessor.reference(model.n_channels, seed=1)
    vector = known_answer_vectors(model.n_channels, 1, seed=3)[0]
    aligned = model.effective_weights(processor.weights, Pose6D())
    shifts = [0.5 * k for k in range(21)]
    effective = [model.effective_weights(processor.weights, Pose6D(x_um=x)) for x in shifts]
    return {
        "x_um": shifts,
        "w_ref": rounded(processor.weights, 4),
        "w_eff": [rounded(w / aligned.max(), 4) for w in effective],
        "input": rounded(vector, 4),
        "ideal": rounded(aligned @ vector, 4),
        "output": [rounded(w @ vector, 4) for w in effective],
        "lsb": round(float(aligned.sum(axis=1).max()) / processor.levels, 5),
    }


def export_all(out_dir: Path, verbose: bool = True) -> list[str]:
    """Write every preset trace plus index.json; returns the trace ids."""
    out_dir.mkdir(parents=True, exist_ok=True)
    index: dict[str, Any] = {
        "optimizers": sorted(LOCAL_OPTIMIZERS),
        "noise_levels": NOISE_LEVELS,
        "starts": START_LABELS,
        "scenarios": {},
        "traces": [],
        "coupling_golden": coupling_golden(),
        "kernel_sweep": kernel_sweep(),
        "wheel": f"opu_align-{__version__}-py3-none-any.whl",
    }
    ids = []
    for name, scenario in SCENARIOS.items():
        compensator = trained_compensator(scenario)
        seed = _showcase_seed(scenario, compensator)
        index["scenarios"][name] = {
            "title": scenario.title,
            "n_channels": scenario.model.n_channels,
            "capture_range": rounded(scenario.capture_range.as_array()),
            "axis_scales": rounded(scenario.model.axis_scales().as_array()),
            "tolerances": [
                {"axis": row.axis, "unit": row.unit, "width_1db": round(row.width, 4)}
                for row in sensitivity_table(scenario.model)
            ],
            "limits": vars(scenario.limits),
            "adhesive": scenario.adhesive.name,
            "learned_shift": rounded(compensator.expected_shift().as_array(), 4),
            "production": _production(scenario),
            "qualification": _qualification(scenario),
        }
        (out_dir / f"landscape-{name}.json").write_text(
            json.dumps(_landscapes(scenario), separators=(",", ":"))
        )
        runs = [
            (o, n, s, True)
            for o in sorted(LOCAL_OPTIMIZERS)
            for n in NOISE_LEVELS
            for s in STARTS[name]
        ]
        runs += [("gradient-ascent", "medium", "A", False)]
        for optimizer, noise, start, compensated in runs:
            session = AlignmentSession(
                scenario,
                optimizer,
                noise,
                seed=seed,
                placement_error=STARTS[name][start],
                compensator=compensator if compensated else None,
            )
            trace = session.trace()
            identifier = trace_id(name, optimizer, noise, start, compensated)
            trace.header["id"] = identifier
            trace.header["start"] = start
            trace.write(out_dir / f"{identifier}.json")
            ids.append(identifier)
            index["traces"].append(
                {
                    "id": identifier,
                    "scenario": name,
                    "optimizer": optimizer,
                    "noise": noise,
                    "start": start,
                    "compensated": compensated,
                    "n_meas": trace.summary["n_meas"],
                    "t_total_s": trace.summary["t_total_s"],
                    "m_prebond": trace.summary["m_prebond"],
                    "m_postbond": trace.summary["m_postbond"],
                    "pass": trace.summary["verdict"]["pass"],
                }
            )
            if verbose:
                verdict = "PASS" if trace.summary["verdict"]["pass"] else "FAIL"
                print(f"  {identifier}: {trace.summary['n_meas']} measurements, {verdict}")
    (out_dir / "index.json").write_text(json.dumps(index, separators=(",", ":")))
    return ids
