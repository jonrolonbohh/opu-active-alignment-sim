import math

import numpy as np
import pytest

from opu_align.geometry.pose import Pose6D
from opu_align.optics.coupling import GaussianBeam
from opu_align.optics.models import FiberArrayToPIC

MODEL = FiberArrayToPIC()


def test_defaults_are_the_documented_assumptions() -> None:
    assert MODEL.n_channels == 8
    assert MODEL.pitch_um == 127.0
    assert MODEL.beam == GaussianBeam(wavelength_um=1.55, waist_um=5.2)


def test_perfect_alignment_gives_identity_response() -> None:
    np.testing.assert_allclose(MODEL.response(Pose6D()), np.eye(8), atol=1e-12)


def test_lateral_offset_hits_every_channel_equally() -> None:
    powers = MODEL.channel_powers(Pose6D(y_um=5.2))
    np.testing.assert_allclose(powers, math.exp(-1.0), rtol=1e-9)


def test_one_pitch_shift_is_a_false_optimum_with_n_minus_one_channels() -> None:
    powers = MODEL.channel_powers(Pose6D(x_um=127.0))
    assert powers.sum() / 8 == pytest.approx(7 / 8)
    assert powers[0] == pytest.approx(0.0, abs=1e-12)  # the edge receiver goes dark
    np.testing.assert_allclose(powers[1:], 1.0, rtol=1e-9)


def test_roll_misregisters_outer_channels_more_than_inner_ones() -> None:
    rz_mrad = 5.0
    powers = MODEL.channel_powers(Pose6D(rz_mrad=rz_mrad))
    np.testing.assert_allclose(powers, powers[::-1], rtol=1e-9)  # symmetric about the centre
    assert powers[0] < powers[1] < powers[2] < powers[3]
    lever_um = 3.5 * 127.0
    chord_um = 2 * lever_um * math.sin(rz_mrad * 1e-3 / 2)
    assert powers[0] == pytest.approx(math.exp(-(chord_um**2) / 5.2**2), rel=1e-6)


def test_yaw_changes_the_gap_across_the_array() -> None:
    powers = MODEL.channel_powers(Pose6D(ry_mrad=20.0))
    assert powers[0] < powers[3]  # outer fibres sit further from their waist plane


def test_axis_scales_are_the_one_over_e_widths() -> None:
    scales = MODEL.axis_scales()
    assert scales.x_um == pytest.approx(5.2)
    assert scales.z_um == pytest.approx(2 * MODEL.beam.rayleigh_range_um)
    assert scales.rx_mrad == pytest.approx(MODEL.beam.divergence_rad * 1e3)
    # roll: the outermost channel moves one waist
    assert scales.rz_mrad == pytest.approx(5.2 / (3.5 * 127.0) * 1e3)
    assert MODEL.channel_powers(Pose6D(x_um=scales.x_um))[0] == pytest.approx(math.exp(-1))
