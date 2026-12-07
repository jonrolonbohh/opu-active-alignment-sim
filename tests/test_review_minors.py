"""Regression tests for the smaller findings of the final review."""

import dataclasses
import inspect

import numpy as np

from opu_align.geometry.pose import Pose6D
from opu_align.merit.functions import TotalPower
from opu_align.optics.models import FiberArrayToPIC
from opu_align.scenarios import FIBER_ARRAY
from opu_align.search import acquisition, local
from opu_align.search.acquisition import SpiralScan
from opu_align.search.base import Probe
from opu_align.search.local import NelderMead
from opu_align.search.pipeline import default_pipeline
from opu_align.session import AlignmentSession
from opu_align.station.sensors import PowerMeter
from opu_align.station.station import AlignmentStation, Measurement

MODEL = FiberArrayToPIC()
CAPTURE = Pose6D(100.0, 100.0, 30.0, 2.0, 2.0, 5.0)


def station_with(error: Pose6D, seed: int = 1, noise: float = 0.01) -> AlignmentStation:
    return AlignmentStation(
        MODEL, meter=PowerMeter(relative_noise=noise), placement_error=error, seed=seed
    )


# ---- 1. the search cannot see the truth ---------------------------------------------


def test_what_an_optimizer_is_handed_carries_no_ground_truth() -> None:
    assert "true_pose" not in {f.name for f in dataclasses.fields(Measurement)}


def test_search_code_never_mentions_the_truth_or_the_station() -> None:
    for module in (local, acquisition):
        source = inspect.getsource(module)
        for forbidden in ("true_pose", "truth", "placement_error", "bond_shift", ".station"):
            assert forbidden not in source, f"{module.__name__} mentions {forbidden}"


def test_the_station_still_logs_the_truth_for_plots() -> None:
    station = station_with(Pose6D(x_um=3.0))
    measurement = station.measure(Pose6D(x_um=-1.0))
    logged = station.truth_of(measurement)
    assert abs(logged.x_um - station.true_pose.x_um) < 1e-12
    assert abs(logged.x_um - 2.0) < 0.5  # command + placement, give or take stage scatter


# ---- 2. channel readings mean the same thing in both readout modes -------------------


def test_channels_are_what_each_detector_sees_in_matrix_mode_too() -> None:
    # One pitch over: seven fibres feed the *neighbouring* waveguide. The detectors still
    # see 7/8 of the light, so the channel readings must not go dark.
    station = station_with(Pose6D(x_um=MODEL.pitch_um), noise=0.0)
    plain = station.measure().channels
    swept = station.measure(matrix=True).channels
    assert abs(plain.sum() - 7.0) < 0.05
    assert np.allclose(swept, plain, atol=0.02)


# ---- 3. search edge cases ----------------------------------------------------------------


def test_spiral_that_finds_nothing_says_so_and_goes_back_to_the_start() -> None:
    station = station_with(Pose6D(x_um=5000.0, y_um=5000.0))
    probe = Probe(station, TotalPower(), ("x_um", "y_um"), Pose6D(), MODEL.axis_scales(), "coarse")
    events = list(SpiralScan(max_radius=6.0).run(probe, np.zeros(2)))
    assert events[-1].kind == "done"
    assert "no light" in events[-1].note
    assert events[-1].q[:2] == (0.0, 0.0)


def test_recipe_does_not_hop_channels_on_noise_when_no_light_was_found() -> None:
    station = station_with(Pose6D(x_um=5000.0, y_um=5000.0), noise=0.04)
    pipeline = default_pipeline(station, NelderMead(), CAPTURE, lobe_pitch_um=MODEL.pitch_um)
    events = list(pipeline.run(station))
    checks = [e for e in events if e.note.startswith("topology check")]
    assert len(checks) == 1
    assert "no light" in checks[0].note
    assert all(abs(e.q[0]) < MODEL.pitch_um / 2 for e in events if e.phase != "coarse")


def test_nelder_mead_never_calls_a_losing_stretch_an_accepted_one() -> None:
    lost = 0
    for seed in range(12):
        station = station_with(Pose6D(x_um=2.0, y_um=-1.5), seed=seed, noise=0.04)
        probe = Probe(
            station, TotalPower(), ("x_um", "y_um"), Pose6D(), MODEL.axis_scales(), "fine"
        )
        events = list(NelderMead().run(probe, np.zeros(2)))
        for before, event in zip(events, events[1:], strict=False):
            if event.note.startswith("expand"):
                assert before.note == "reflect"
                won = event.merit > before.merit
                assert (event.kind == "accept") == won
                lost += not won
    assert lost > 0  # the case really occurs in these runs


# ---- 4. random streams ----------------------------------------------------------------------


def test_part_variation_and_station_noise_use_separate_random_streams() -> None:
    session = AlignmentSession(FIBER_ARRAY, seed=3, placement_error=Pose6D())
    same_seed_stream = np.random.default_rng(3).random(4)
    assert not np.allclose(session.station.rng.random(4), same_seed_stream)
    # and the run is still reproducible from the seed
    again = AlignmentSession(FIBER_ARRAY, seed=3, placement_error=Pose6D())
    assert np.allclose(
        again.station.rng.random(4),
        AlignmentSession(FIBER_ARRAY, seed=3, placement_error=Pose6D()).station.rng.random(4),
    )
    assert again.joint == session.joint
