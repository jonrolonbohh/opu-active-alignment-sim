import math

import numpy as np
import pytest
from hypothesis import given
from hypothesis import strategies as st

from opu_align.optics.coupling import (
    GaussianBeam,
    coupling_efficiency,
    gap_coupling,
    lateral_coupling,
    loss_db,
    tilt_coupling,
    tolerance_widths,
)

BEAM = GaussianBeam(wavelength_um=1.55, waist_um=5.2)


def test_beam_derived_quantities() -> None:
    assert BEAM.rayleigh_range_um == pytest.approx(math.pi * 5.2**2 / 1.55)
    assert BEAM.divergence_rad == pytest.approx(1.55 / (math.pi * 5.2))
    assert BEAM.radius_at(BEAM.rayleigh_range_um) == pytest.approx(5.2 * math.sqrt(2))


def test_perfect_alignment_couples_everything() -> None:
    assert coupling_efficiency(BEAM) == pytest.approx(1.0)


@pytest.mark.parametrize("d_um", [0.5, 1.0, 2.5, 5.2, 9.0])
def test_lateral_offset_matches_closed_form(d_um: float) -> None:
    assert coupling_efficiency(BEAM, dx_um=d_um) == pytest.approx(math.exp(-(d_um**2) / 5.2**2))
    assert coupling_efficiency(BEAM, dy_um=d_um) == pytest.approx(lateral_coupling(d_um, 5.2))


@pytest.mark.parametrize("theta_mrad", [5.0, 20.0, 60.0])
def test_tilt_matches_closed_form(theta_mrad: float) -> None:
    theta = theta_mrad * 1e-3
    expected = math.exp(-((math.pi * 5.2 * theta / 1.55) ** 2))
    assert coupling_efficiency(BEAM, slope_x=theta) == pytest.approx(expected)
    assert tilt_coupling(theta, BEAM) == pytest.approx(expected)


@pytest.mark.parametrize("z_um", [-80.0, 10.0, 55.0, 200.0])
def test_gap_matches_closed_form(z_um: float) -> None:
    expected = 1.0 / (1.0 + (z_um / (2 * BEAM.rayleigh_range_um)) ** 2)
    assert coupling_efficiency(BEAM, propagation_um=z_um) == pytest.approx(expected)
    assert gap_coupling(z_um, BEAM) == pytest.approx(expected)


def test_worked_numbers_from_the_literature() -> None:
    # SMF-28 at 1550 nm: 1 um lateral offset costs about 0.16 dB, 2.5 um about 1 dB.
    assert loss_db(coupling_efficiency(BEAM, dx_um=1.0)) == pytest.approx(0.16, abs=0.01)
    assert loss_db(coupling_efficiency(BEAM, dx_um=2.5)) == pytest.approx(1.0, abs=0.01)


def test_one_db_tolerance_widths() -> None:
    widths = tolerance_widths(BEAM, loss_db_limit=1.0)
    assert loss_db(lateral_coupling(widths.lateral_um, 5.2)) == pytest.approx(1.0)
    assert loss_db(tilt_coupling(widths.tilt_mrad * 1e-3, BEAM)) == pytest.approx(1.0)
    assert loss_db(gap_coupling(widths.gap_um, BEAM)) == pytest.approx(1.0)
    assert widths.gap_um == pytest.approx(56, abs=1)


def test_larger_beams_trade_lateral_for_angular_tolerance() -> None:
    collimated = GaussianBeam(wavelength_um=1.55, waist_um=250.0)
    small, big = tolerance_widths(BEAM), tolerance_widths(collimated)
    assert big.lateral_um > small.lateral_um
    assert big.tilt_mrad < small.tilt_mrad
    # the product of the two widths depends only on the wavelength
    assert big.lateral_um * big.tilt_mrad == pytest.approx(small.lateral_um * small.tilt_mrad)


def test_vectorised_over_channels() -> None:
    eta = coupling_efficiency(BEAM, dx_um=np.array([0.0, 5.2]))
    np.testing.assert_allclose(eta, [1.0, math.exp(-1.0)])


@given(
    dx=st.floats(-30, 30),
    dy=st.floats(-30, 30),
    sx=st.floats(-0.1, 0.1),
    sy=st.floats(-0.1, 0.1),
    z=st.floats(-300, 300),
)
def test_efficiency_is_a_valid_fraction(
    dx: float, dy: float, sx: float, sy: float, z: float
) -> None:
    eta = float(coupling_efficiency(BEAM, dx, dy, sx, sy, z))
    assert 0.0 <= eta <= 1.0 + 1e-12


@given(d1=st.floats(0, 20), d2=st.floats(0, 20))
def test_efficiency_falls_monotonically_with_offset(d1: float, d2: float) -> None:
    near, far = sorted((d1, d2))
    assert coupling_efficiency(BEAM, dx_um=far) <= coupling_efficiency(BEAM, dx_um=near) + 1e-12
