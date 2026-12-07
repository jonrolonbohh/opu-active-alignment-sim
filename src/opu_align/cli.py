"""Command line: ``opu-align run | tolerances | production | qualify | export``."""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

from opu_align.export import export_all
from opu_align.geometry.pose import AXIS_NAMES
from opu_align.optics.tolerance import sensitivity_table
from opu_align.production.run import ProductionRun, qualify_station, trained_compensator
from opu_align.scenarios import SCENARIOS
from opu_align.search.local import LOCAL_OPTIMIZERS
from opu_align.session import AlignmentSession
from opu_align.station.sensors import NOISE_LEVELS

PHASE_TITLES = {
    "coarse": "coarse search",
    "fine": "fine alignment",
    "polish": "coupled polish",
    "tack": "tack cure",
    "cure": "full cure",
    "release": "fixture release",
    "verify": "verification",
}


def _pose_text(values: np.ndarray, digits: int = 2) -> str:
    return "  ".join(
        f"{name.split('_')[0]} {value:+.{digits}f}"
        for name, value in zip(AXIS_NAMES, values, strict=True)
    )


def run_command(args: argparse.Namespace) -> int:
    scenario = SCENARIOS[args.scenario]
    compensator = None if args.no_compensation else trained_compensator(scenario)
    session = AlignmentSession(
        scenario, args.optimizer, args.noise, args.seed, compensator=compensator
    )
    print(f"{scenario.title}")
    print(f"optimizer {args.optimizer} | noise {args.noise} | seed {args.seed}")
    assert session.placement_error is not None
    placement = _pose_text(session.placement_error.as_array())
    print(f"placement error (hidden from the search): {placement}\n")
    print(f"{'step':<18}{'measurements':>13}{'time [s]':>10}{'merit':>9}")
    events = list(session.run())
    for phase, title in PHASE_TITLES.items():
        chunk = [e for e in events if e.phase == phase]
        if not chunk:
            continue
        started = events[events.index(chunk[0]) - 1].t_s if events.index(chunk[0]) else 0.0
        print(f"{title:<18}{len(chunk):>13}{chunk[-1].t_s - started:>10.1f}{chunk[-1].merit:>9.4f}")
        for event in chunk:
            if event.kind == "snapshot" and event.note:
                print(f"    - {event.note}")
    record, report = session.record, session.report
    assert record is not None and report is not None
    limits = scenario.limits
    print(f"\npre-compensation offset: {_pose_text(record.prebond_offset.as_array())}")
    print(f"cure shift (measured):   {_pose_text(record.dq_cure.as_array())}")
    print(f"merit before bond {record.m_prebond:.4f} -> after release {record.m_postbond:.4f}\n")
    rows = [
        ("throughput", report.throughput, ">=", limits.min_throughput),
        ("worst channel", report.worst_channel, ">=", limits.min_worst_channel),
        ("crosstalk", report.crosstalk, "<=", limits.max_crosstalk),
        ("known-answer error [LSB]", report.max_error_lsb, "<=", limits.max_error_lsb),
    ]
    for (name, value, sign, limit), ok in zip(rows, report.checks.values(), strict=True):
        print(f"  {name:<26}{value:>8.4f} {sign} {limit:<7}{'ok' if ok else 'FAIL'}")
    print(f"\ncycle time {record.t_cycle_s:.1f} s, {record.n_measurements} measurements")
    print(f"RESULT: {'PASS' if report.passed else 'FAIL'}")
    if args.trace:
        session.trace().write(Path(args.trace))
        print(f"trace written to {args.trace}")
    return 0 if report.passed else 1


def tolerances_command(args: argparse.Namespace) -> int:
    scenario = SCENARIOS[args.scenario]
    print(
        f"{scenario.title}\nsingle-axis error that costs {args.loss_db} dB of mean channel power:\n"
    )
    capture = scenario.capture_range.as_array()
    print(f"{'axis':<10}{'tolerance':>12}{'placement +/-':>16}{'ratio':>8}")
    for row, placed in zip(sensitivity_table(scenario.model, args.loss_db), capture, strict=True):
        tolerance = f"{row.width:>10.3f} {row.unit:<5}"
        print(f"{row.axis:<10}{tolerance}{placed:>10.2f} {row.unit:<5}{placed / row.width:>6.1f}x")
    print("\nratio > 1 means the part arrives outside tolerance on that axis and must be aligned.")
    return 0


def production_command(args: argparse.Namespace) -> int:
    scenario = SCENARIOS[args.scenario]
    print(f"{scenario.title}: {args.units} units, optimizer {args.optimizer}\n")
    for label, compensate in (("no compensation", False), ("with compensation", True)):
        run = ProductionRun(scenario, args.optimizer, args.units, compensate, args.noise, args.seed)
        run.run()
        marks = "".join("." if record.passed else "X" for record in run.records)
        learned = f"after learning {run.yield_after_learning():6.1%}"
        print(f"{label:<18} yield {run.yield_fraction:6.1%}  {learned}")
        print(f"{'':<18} {marks}")
        if compensate:
            print(
                f"{'':<18} learned shift: {_pose_text(run.compensator.expected_shift().as_array())}"
            )
    return 0


def qualify_command(args: argparse.Namespace) -> int:
    scenario = SCENARIOS[args.scenario]
    q = qualify_station(scenario, args.optimizer, args.repeats, args.noise, args.seed)
    print(f"{scenario.title}: same golden unit aligned {q.repeats} times ({args.optimizer})\n")
    print(f"repeatability (1 sigma of final command): {_pose_text(q.command_spread.as_array(), 3)}")
    print(f"accuracy (RMS residual pose error):       {_pose_text(q.residual_error.as_array(), 3)}")
    merit = f"{q.merit_mean:.4f} +/- {q.merit_spread:.4f}"
    print(f"final merit {merit}, align time {q.align_time_mean_s:.1f} s")
    return 0


def export_command(args: argparse.Namespace) -> int:
    ids = export_all(Path(args.out))
    print(f"wrote {len(ids)} traces to {args.out}")
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="opu-align", description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)

    def common(sub: argparse.ArgumentParser) -> None:
        sub.add_argument("--scenario", choices=sorted(SCENARIOS), default="fiber-array")
        sub.add_argument("--optimizer", choices=sorted(LOCAL_OPTIMIZERS), default="hill-climb")
        sub.add_argument("--noise", choices=sorted(NOISE_LEVELS), default="medium")
        sub.add_argument("--seed", type=int, default=3)

    run = commands.add_parser("run", help="align, bond and verify one unit")
    common(run)
    run.add_argument(
        "--no-compensation", action="store_true", help="skip cure-shift pre-compensation"
    )
    run.add_argument("--trace", help="write the run as a JSON trace")
    run.set_defaults(handler=run_command)

    tolerances = commands.add_parser("tolerances", help="per-axis tolerance table")
    common(tolerances)
    tolerances.add_argument("--loss-db", type=float, default=1.0)
    tolerances.set_defaults(handler=tolerances_command)

    production = commands.add_parser("production", help="yield with and without compensation")
    common(production)
    production.add_argument("--units", type=int, default=40)
    production.set_defaults(handler=production_command)

    qualify = commands.add_parser("qualify", help="station repeatability on a golden unit")
    common(qualify)
    qualify.add_argument("--repeats", type=int, default=10)
    qualify.set_defaults(handler=qualify_command)

    export = commands.add_parser("export", help="write preset traces for the web app")
    export.add_argument("--out", default="web/public/data")
    export.set_defaults(handler=export_command)
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    return int(args.handler(args))


if __name__ == "__main__":
    raise SystemExit(main())
