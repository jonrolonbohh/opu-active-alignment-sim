import numpy as np
import pytest

from opu_align.bonding.adhesive import UV_ACRYLATE, Adhesive, BondJoint, JointVariation
from opu_align.bonding.compensation import CureShiftCompensator
from opu_align.bonding.cure import CureProcess
from opu_align.geometry.pose import Pose6D
from opu_align.merit.functions import TotalPower
from opu_align.optics.models import FiberArrayToPIC
from opu_align.station.sensors import PowerMeter
from opu_align.station.stage import Hexapod
from opu_align.station.station import AlignmentStation


def test_cure_kinetics_saturate() -> None:
    glue = Adhesive("test", 0.01, dose_63_mj_cm2=600.0)
    assert glue.conversion(0.0) == 0.0
    assert glue.conversion(600.0) == pytest.approx(1 - np.exp(-1))
    assert glue.conversion(1e6) == pytest.approx(1.0)


def test_symmetric_joint_only_moves_along_the_bond_line() -> None:
    joint = BondJoint(bond_line_um=25.0, asymmetry_x=0.0, asymmetry_y=0.0)
    shift = joint.cure_shift(UV_ACRYLATE)
    assert (shift.x_um, shift.y_um, shift.rx_mrad, shift.ry_mrad) == (0.0, 0.0, 0.0, 0.0)
    assert shift.z_um == pytest.approx(-0.011 * 25.0)  # 1.1 % of 25 um


def test_lopsided_fillets_pull_sideways_and_a_wedge_tilts() -> None:
    joint = BondJoint(fillet_um=500.0, asymmetry_y=-0.27, wedge_x_um=6.0, width_um=3000.0)
    shift = joint.cure_shift(UV_ACRYLATE)
    assert shift.y_um == pytest.approx(-0.011 * 500.0 * 0.27)  # about -1.5 um
    assert shift.ry_mrad == pytest.approx(0.011 * 6.0 / 3000.0 * 1e3)  # 22 urad


def quiet_station(seed: int = 0) -> AlignmentStation:
    meter = PowerMeter(relative_noise=0.0, noise_floor=0.0, drift_per_sqrt_s=0.0)
    return AlignmentStation(FiberArrayToPIC(), Hexapod(repeatability=Pose6D()), meter, seed=seed)


def test_power_drifts_during_cure_then_steps_at_release() -> None:
    station = quiet_station()
    station.measure(Pose6D())
    process = CureProcess(UV_ACRYLATE, release_scatter=Pose6D())
    events = list(process.run(station, BondJoint(), TotalPower()))
    assert [e.phase for e in events][:2] == ["tack", "tack"] and events[-1].phase == "release"
    merits = [e.merit for e in events]
    assert merits[0] == pytest.approx(1.0)
    assert all(b <= a + 1e-12 for a, b in zip(merits, merits[1:], strict=False))  # only ever drops
    held_drop, release_drop = merits[0] - merits[-2], merits[-2] - merits[-1]
    assert held_drop > 0.01 and release_drop > 0.01
    # the stage never moved, yet the part did
    assert station.stage.commanded == Pose6D()
    final = station.bond_shift
    expected = BondJoint().cure_shift(UV_ACRYLATE, UV_ACRYLATE.conversion(100.0 * 33.0))
    assert final.y_um == pytest.approx(expected.y_um)
    assert station.released


def test_compensator_waits_for_evidence() -> None:
    comp = CureShiftCompensator(min_units=5)
    for _ in range(4):
        comp.observe(Pose6D(y_um=-1.5))
    assert comp.expected_shift() == Pose6D()  # too few units to trust
    comp.observe(Pose6D(y_um=-1.5))
    assert not comp.stable_axes().any() or comp.expected_shift().y_um == pytest.approx(-1.5)


def test_compensator_only_corrects_axes_with_a_stable_mean() -> None:
    rng = np.random.default_rng(0)
    comp = CureShiftCompensator(min_units=5)
    for _ in range(12):
        # y: clear repeatable shift. x: zero-mean scatter that must NOT be "corrected".
        comp.observe(Pose6D(x_um=rng.normal(0.0, 0.3), y_um=-1.5 + rng.normal(0.0, 0.2)))
    expected = comp.expected_shift()
    assert expected.y_um == pytest.approx(-1.5, abs=0.2)
    assert expected.x_um == 0.0
    target = comp.prebond_target(Pose6D(y_um=10.0))
    assert target.y_um == pytest.approx(11.5, abs=0.2)  # park high: the glue pulls it down


def test_joint_variation_is_reproducible() -> None:
    variation = JointVariation()
    a = BondJoint().as_built(np.random.default_rng(3), variation)
    b = BondJoint().as_built(np.random.default_rng(3), variation)
    assert a == b and a != BondJoint()
