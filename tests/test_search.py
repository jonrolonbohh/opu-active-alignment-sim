import json

import numpy as np
import pytest

from opu_align.geometry.pose import Pose6D
from opu_align.merit.functions import TotalPower
from opu_align.optics.models import FiberArrayToPIC
from opu_align.search.acquisition import SpiralScan, square_spiral
from opu_align.search.base import KINDS, PHASES, Optimizer, Probe
from opu_align.search.local import LOCAL_OPTIMIZERS
from opu_align.search.pipeline import default_pipeline
from opu_align.station.sensors import PowerMeter
from opu_align.station.station import AlignmentStation

MODEL = FiberArrayToPIC()
CAPTURE = Pose6D(100.0, 100.0, 30.0, 2.0, 2.0, 5.0)


def station_with(error: Pose6D, seed: int, noise: float = 0.01) -> AlignmentStation:
    return AlignmentStation(
        MODEL, meter=PowerMeter(relative_noise=noise), placement_error=error, seed=seed
    )


def true_coupling(station: AlignmentStation) -> float:
    return float(np.mean(np.diag(MODEL.response(station.true_pose))))


def test_square_spiral_visits_each_grid_point_once_moving_one_step_at_a_time() -> None:
    points = list(square_spiral(3))
    assert points[:5] == [(0, 0), (1, 0), (1, 1), (0, 1), (-1, 1)]
    assert len(points) == len(set(points)) == 49
    steps = np.abs(np.diff(np.array(points), axis=0)).sum(axis=1)
    assert (steps == 1).all()


def test_spiral_scan_finds_first_light() -> None:
    station = station_with(Pose6D(x_um=-35.0, y_um=22.0), seed=3)
    probe = Probe(station, TotalPower(), ("x_um", "y_um"), Pose6D(), MODEL.axis_scales(), "coarse")
    events = list(SpiralScan().run(probe, np.zeros(2)))
    assert events[-1].kind == "accept" and "first light" in events[-1].note
    assert events[-1].merit >= 0.05
    assert all(e.kind == "probe" for e in events[:-1])
    assert [e.i for e in events] == list(range(1, len(events) + 1))


@pytest.mark.parametrize("name", sorted(LOCAL_OPTIMIZERS))
def test_local_optimizers_climb_to_the_peak_despite_noise(name: str) -> None:
    optimizer: Optimizer = LOCAL_OPTIMIZERS[name]()
    successes = 0
    for seed in range(20):
        rng = np.random.default_rng(100 + seed)
        error = Pose6D(x_um=rng.uniform(-4, 4), y_um=rng.uniform(-4, 4), rz_mrad=rng.uniform(-4, 4))
        station = station_with(error, seed)
        probe = Probe(
            station,
            TotalPower(),
            ("x_um", "y_um", "rz_mrad"),
            Pose6D(),
            MODEL.axis_scales(),
            "fine",
        )
        events = list(optimizer.run(probe, np.zeros(3)))
        assert events[-1].kind == "done"
        assert {e.kind for e in events} <= set(KINDS) and {e.phase for e in events} <= set(PHASES)
        successes += true_coupling(station) > 0.97
    assert successes >= 18, f"{name}: only {successes}/20 seeds reached 97 % coupling"


def test_events_serialise_to_plain_json() -> None:
    station = station_with(Pose6D(x_um=2.0), seed=0)
    probe = Probe(station, TotalPower(), ("x_um", "y_um"), Pose6D(), MODEL.axis_scales(), "fine")
    events = [e.to_dict() for e in LOCAL_OPTIMIZERS["nelder-mead"]().run(probe, np.zeros(2))]
    round_trip = json.loads(json.dumps(events))
    assert round_trip[0].keys() >= {"i", "t_s", "phase", "kind", "q", "merit", "channels", "best_i"}
    assert len(round_trip[0]["q"]) == 6 and len(round_trip[0]["channels"]) == 8
    assert any("simplex" in e.get("aux", {}) for e in round_trip)


def test_pipeline_recovers_from_the_neighbouring_channel_lobe() -> None:
    # 90 um of x error puts the nearest light one channel over (90 - 127 = -37 um).
    station = station_with(Pose6D(x_um=90.0, y_um=10.0, z_um=15.0, rz_mrad=3.0), seed=5)
    pipeline = default_pipeline(
        station, LOCAL_OPTIMIZERS["hill-climb"](), CAPTURE, lobe_pitch_um=MODEL.pitch_um
    )
    events = list(pipeline.run(station))
    checks = [e for e in events if e.kind == "snapshot"]
    assert checks[0].aux is not None and checks[0].aux["channel_offset"] != 0
    assert checks[-1].aux is not None and checks[-1].aux["channel_offset"] == 0
    assert true_coupling(station) > 0.97
    assert abs(station.true_pose.x_um) < 1.0


def test_pipeline_skips_axes_that_the_tolerance_budget_does_not_need() -> None:
    station = station_with(Pose6D(), seed=0)
    pipeline = default_pipeline(station, LOCAL_OPTIMIZERS["hill-climb"](), CAPTURE)
    moved = {axis for stage in pipeline.stages for axis in stage.axes}
    assert moved == {"x_um", "y_um", "z_um", "rz_mrad"}  # pitch and yaw are 2 mrad of 95


@pytest.mark.slow
@pytest.mark.parametrize("name", sorted(LOCAL_OPTIMIZERS))
def test_full_recipe_from_anywhere_in_the_capture_range(name: str) -> None:
    successes = 0
    for seed in range(20):
        rng = np.random.default_rng(500 + seed)
        error = Pose6D.from_array(rng.uniform(-1, 1, 6) * CAPTURE.as_array())
        station = station_with(error, seed)
        pipeline = default_pipeline(
            station, LOCAL_OPTIMIZERS[name](), CAPTURE, lobe_pitch_um=MODEL.pitch_um
        )
        list(pipeline.run(station))
        successes += true_coupling(station) > 0.97
    assert successes >= 18, f"{name}: only {successes}/20 units aligned"
