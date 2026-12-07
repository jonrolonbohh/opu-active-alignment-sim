import json

import numpy as np
import pytest

from opu_align.cli import main
from opu_align.compute.processor import OpticalProcessor, known_answer_vectors
from opu_align.export import STARTS, coupling_golden, export_all
from opu_align.geometry.pose import Pose6D
from opu_align.landscape import landscape, true_merit
from opu_align.production.run import (
    ProductionRun,
    qualify_station,
    trained_compensator,
    yield_lower_bound,
)
from opu_align.scenarios import FIBER_ARRAY, METASURFACE, SCENARIOS
from opu_align.search.base import KINDS, PHASES
from opu_align.session import AlignmentSession
from opu_align.station.sensors import PowerMeter
from opu_align.station.stage import Hexapod
from opu_align.station.station import AlignmentStation
from opu_align.verify.inference import InferenceVerifier, calibrate_gain_offset


def station_at(scenario_name: str, pose: Pose6D) -> AlignmentStation:
    scenario = SCENARIOS[scenario_name]
    return AlignmentStation(
        scenario.model, Hexapod(repeatability=Pose6D()), PowerMeter(), placement_error=pose, seed=1
    )


def verify(scenario_name: str, pose: Pose6D):  # type: ignore[no-untyped-def]
    scenario = SCENARIOS[scenario_name]
    verifier = InferenceVerifier(OpticalProcessor.reference(8, seed=1), scenario.limits)
    return verifier.run(station_at(scenario_name, pose))


def test_processor_quantises_on_a_four_bit_grid() -> None:
    processor = OpticalProcessor.reference(8, seed=1)
    assert processor.levels == 15
    assert set(np.unique(np.round(processor.weights * 15))) <= set(range(16))
    assert processor.lsb == pytest.approx(processor.full_scale / 15)
    low, high = processor.reflectance().min(), processor.reflectance().max()
    assert 0.10 <= low and high <= 0.55
    vectors = known_answer_vectors(8, 5, seed=0)
    assert vectors.shape == (5, 8) and vectors.max() <= 1.0


def test_gain_offset_calibration_recovers_a_linear_receiver() -> None:
    rng = np.random.default_rng(0)
    reference = rng.uniform(0, 4, (20, 3))
    gain, offset = np.array([0.8, 1.1, 0.95]), np.array([0.02, -0.01, 0.0])
    fitted_gain, fitted_offset = calibrate_gain_offset(reference * gain + offset, reference)
    np.testing.assert_allclose(fitted_gain, gain)
    np.testing.assert_allclose(fitted_offset, offset, atol=1e-12)


@pytest.mark.parametrize("name", sorted(SCENARIOS))
def test_an_aligned_unit_passes_verification(name: str) -> None:
    report = verify(name, Pose6D())
    assert report.passed and all(report.checks.values())
    np.testing.assert_allclose(report.w_eff, report.w_ref * report.w_eff.max(), atol=0.05)


def test_verification_catches_injected_misregistration() -> None:
    # A whole-pixel slip: every spot reads its neighbour's weight.
    slipped = verify("metasurface", Pose6D(x_um=10.0))
    assert not slipped.passed
    assert not slipped.checks["crosstalk"] and not slipped.checks["known_answer"]
    assert slipped.max_error_lsb > 0.5 and slipped.code_mismatches > 10
    # Smaller errors fail the limit they should.
    assert not verify("metasurface", Pose6D(x_um=2.5)).checks["crosstalk"]
    assert not verify("metasurface", Pose6D(ry_mrad=0.06)).checks["throughput"]
    assert not verify("fiber-array", Pose6D(y_um=2.0)).checks["throughput"]
    assert not verify("fiber-array", Pose6D(x_um=127.0)).passed


def test_uniform_loss_is_calibrated_out_but_still_fails_the_power_budget() -> None:
    report = verify("fiber-array", Pose6D(y_um=2.0))
    assert report.checks["known_answer"]  # gain calibration absorbs a uniform loss
    assert not report.checks["throughput"]  # the link budget does not


@pytest.mark.parametrize("name", sorted(SCENARIOS))
def test_session_runs_the_traveler_and_produces_a_valid_trace(name: str) -> None:
    scenario = SCENARIOS[name]
    session = AlignmentSession(
        scenario, "gradient-ascent", seed=4, compensator=trained_compensator(scenario)
    )
    trace = session.trace().to_dict()
    assert json.loads(json.dumps(trace)) == trace
    phases = [e["phase"] for e in trace["events"]]
    assert set(phases) <= set(PHASES) and {e["kind"] for e in trace["events"]} <= set(KINDS)
    order = [p for k, p in enumerate(phases) if k == 0 or phases[k - 1] != p]
    assert order[-4:] == ["tack", "cure", "release", "verify"]
    assert [e["i"] for e in trace["events"]] == sorted(e["i"] for e in trace["events"])
    assert trace["header"]["schema_version"] == 1 and len(trace["header"]["axes"]) == 6
    assert trace["summary"]["verdict"]["pass"] is True
    assert trace["summary"]["n_meas"] == session.station.n_measurements
    assert len(trace["summary"]["W_eff"]) == 8


def test_same_seed_gives_the_same_trace() -> None:
    a = AlignmentSession(FIBER_ARRAY, "nelder-mead", seed=11).trace().to_json()
    b = AlignmentSession(FIBER_ARRAY, "nelder-mead", seed=11).trace().to_json()
    assert a == b


@pytest.mark.parametrize("scenario", [FIBER_ARRAY, METASURFACE], ids=lambda s: s.name)
def test_compensation_lowers_post_bond_loss_and_raises_yield(scenario) -> None:  # type: ignore[no-untyped-def]
    without = ProductionRun(scenario, "gradient-ascent", n_units=30, compensate=False, seed=1)
    with_comp = ProductionRun(scenario, "gradient-ascent", n_units=30, compensate=True, seed=1)
    without.run()
    with_comp.run()
    learned = slice(with_comp.compensator.min_units, None)
    loss_without = np.mean([r.m_prebond - r.m_postbond for r in without.records[learned]])
    loss_with = np.mean([r.m_prebond - r.m_postbond for r in with_comp.records[learned]])
    assert loss_with < 0.3 * loss_without
    assert with_comp.yield_after_learning() >= 0.95
    assert without.yield_after_learning() <= 0.6
    # the first units of both runs are identical: nothing has been learned yet
    assert [r.passed for r in without.records[:5]] == [r.passed for r in with_comp.records[:5]]


def test_yield_lower_bound_for_all_pass() -> None:
    assert yield_lower_bound(100, 100) == pytest.approx(0.970, abs=0.001)
    with pytest.raises(ValueError):
        yield_lower_bound(99, 100)


def test_station_qualification_reports_sub_tolerance_repeatability() -> None:
    q = qualify_station(FIBER_ARRAY, "gradient-ascent", repeats=6)
    assert q.repeats == 6 and q.merit_mean > 0.98
    assert q.command_spread.x_um < 0.5 and q.residual_error.y_um < 0.5


def test_landscape_shows_the_false_optima() -> None:
    view = landscape(
        FIBER_ARRAY.model, "total-power", ("x_um", "y_um"), (130.0, 5.0), (261, 3), "coarse"
    )
    middle = view.z[1]
    assert middle[130] == pytest.approx(1.0)  # x = 0
    assert middle[3] == pytest.approx(7 / 8, abs=1e-3)  # x = -127
    assert true_merit(METASURFACE.model, Pose6D(), "matrix-fidelity") > 0.95
    assert len(view.to_dict()["z"]) == 3


def test_export_writes_every_preset(tmp_path) -> None:  # type: ignore[no-untyped-def]
    ids = export_all(tmp_path, verbose=False)
    index = json.loads((tmp_path / "index.json").read_text())
    assert len(ids) == len(index["traces"]) == 2 * (4 * 3 * 2 + 1)
    assert set(STARTS) == set(index["scenarios"])
    for entry in index["traces"]:
        assert (tmp_path / f"{entry['id']}.json").exists()
        if not entry["compensated"]:
            assert entry["pass"] is False  # the same unit bonded without the offset fails
    showcase = [
        e
        for e in index["traces"]
        if (e["optimizer"], e["noise"], e["start"]) == ("gradient-ascent", "medium", "A")
    ]
    assert sorted(e["pass"] for e in showcase) == [False, False, True, True]
    compensated = [e["pass"] for e in index["traces"] if e["compensated"]]
    assert np.mean(compensated) > 0.9
    assert coupling_golden()[0]["eta"] == pytest.approx(1.0)
    fiber = index["scenarios"]["fiber-array"]["production"]
    assert fiber["with"]["yield_after_learning"] > fiber["without"]["yield_after_learning"]


def test_cli_run_prints_a_verdict(capsys) -> None:  # type: ignore[no-untyped-def]
    assert main(["run", "--scenario", "fiber-array", "--optimizer", "hill-climb"]) == 0
    assert "RESULT: PASS" in capsys.readouterr().out
    assert main(["run", "--scenario", "fiber-array", "--no-compensation", "--seed", "4"]) == 1
    assert "RESULT: FAIL" in capsys.readouterr().out
    assert main(["tolerances", "--scenario", "metasurface"]) == 0
    assert "rx_mrad" in capsys.readouterr().out
