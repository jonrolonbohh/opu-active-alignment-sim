import numpy as np
import pytest

from opu_align.geometry.pose import Pose6D
from opu_align.merit.functions import MatrixFidelity, TotalPower, WorstChannel
from opu_align.optics.models import FiberArrayToPIC
from opu_align.station.sensors import PowerMeter
from opu_align.station.stage import Hexapod
from opu_align.station.station import AlignmentStation

QUIET = dict(relative_noise=0.0, noise_floor=0.0, drift_per_sqrt_s=0.0)


def exact_stage() -> Hexapod:
    return Hexapod(repeatability=Pose6D())


def test_stage_snaps_to_its_resolution_grid_and_respects_travel() -> None:
    stage, rng = exact_stage(), np.random.default_rng(0)
    stage.move_to(Pose6D(x_um=1.07, y_um=5000.0), rng)
    assert stage.commanded.x_um == pytest.approx(1.0)  # 0.2 um grid
    assert stage.commanded.y_um == pytest.approx(1000.0)  # travel limit


def test_stage_repeatability_scatter() -> None:
    stage, rng = Hexapod(), np.random.default_rng(1)
    landings = []
    for k in range(400):
        stage.move_to(Pose6D(x_um=10.0 + 0.2 * (k % 2)), rng)
        landings.append(stage.position.x_um - stage.commanded.x_um)
    assert np.std(landings) == pytest.approx(0.05, rel=0.15)


def test_moves_take_time_and_staying_put_does_not() -> None:
    stage, rng = exact_stage(), np.random.default_rng(0)
    assert stage.move_to(Pose6D(x_um=200.0), rng) == pytest.approx(0.02 + 200.0 / 2000.0)
    assert stage.move_to(Pose6D(x_um=200.0), rng) == 0.0


def test_reference_tap_rejects_source_drift() -> None:
    rng = np.random.default_rng(2)
    truth = np.full(8, 0.8)
    drifted = PowerMeter(relative_noise=0.0, noise_floor=0.0, use_reference=False, source_level=1.2)
    assert drifted.read(truth, rng) == pytest.approx(np.full(8, 0.96))
    referenced = PowerMeter(
        relative_noise=0.0, noise_floor=0.0, use_reference=True, source_level=1.2
    )
    assert referenced.read(truth, rng) == pytest.approx(truth)


def test_station_hides_placement_error_but_the_optics_see_it() -> None:
    station = AlignmentStation(
        FiberArrayToPIC(), exact_stage(), PowerMeter(**QUIET), placement_error=Pose6D(y_um=5.2)
    )
    at_zero = station.measure(Pose6D())
    assert at_zero.channels == pytest.approx(np.full(8, np.exp(-1.0)))
    cancelled = station.measure(Pose6D(y_um=-5.2))
    assert cancelled.channels == pytest.approx(np.ones(8))
    assert station.truth_of(cancelled).y_um == pytest.approx(0.0)
    assert (at_zero.index, cancelled.index) == (1, 2)
    assert cancelled.time_s > at_zero.time_s > 0.0


def test_matrix_measurement_costs_one_exposure_per_channel() -> None:
    station = AlignmentStation(FiberArrayToPIC(), exact_stage(), PowerMeter(**QUIET))
    plain = station.measure(Pose6D())
    swept = station.measure(Pose6D(), matrix=True)
    assert swept.matrix is not None and swept.matrix.shape == (8, 8)
    assert swept.time_s - plain.time_s == pytest.approx(8 * station.meter.integration_s)


def test_total_power_cannot_see_the_false_optimum_but_the_matrix_can() -> None:
    station = AlignmentStation(FiberArrayToPIC(), exact_stage(), PowerMeter(**QUIET))
    aligned = station.measure(Pose6D(), matrix=True)
    shifted = station.measure(Pose6D(x_um=127.0), matrix=True)
    all_on = station.measure(Pose6D(x_um=127.0))
    assert TotalPower().evaluate(all_on) == pytest.approx(7 / 8)
    assert WorstChannel().evaluate(all_on) == pytest.approx(0.0, abs=1e-9)
    assert MatrixFidelity().evaluate(aligned) == pytest.approx(1.0)
    assert MatrixFidelity().evaluate(shifted) < 0.0


def test_matrix_fidelity_needs_a_matrix() -> None:
    station = AlignmentStation(FiberArrayToPIC(), exact_stage(), PowerMeter(**QUIET))
    with pytest.raises(ValueError):
        MatrixFidelity().evaluate(station.measure(Pose6D()))
