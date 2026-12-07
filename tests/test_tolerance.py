import pytest

from opu_align.optics.coupling import tolerance_widths
from opu_align.optics.models import FiberArrayToPIC
from opu_align.optics.tolerance import sensitivity_table


def test_numeric_table_agrees_with_the_closed_forms() -> None:
    model = FiberArrayToPIC()
    table = {row.axis: row for row in sensitivity_table(model, loss_db_limit=1.0)}
    analytic = tolerance_widths(model.beam, 1.0)
    assert table["x_um"].width == pytest.approx(analytic.lateral_um, rel=1e-3)
    assert table["y_um"].width == pytest.approx(analytic.lateral_um, rel=1e-3)
    assert table["z_um"].width == pytest.approx(analytic.gap_um, rel=1e-3)
    assert table["rx_mrad"].width == pytest.approx(analytic.tilt_mrad, rel=1e-3)


def test_roll_is_the_tight_angle_for_an_array() -> None:
    table = {row.axis: row for row in sensitivity_table(FiberArrayToPIC())}
    # Roll works through the array's lever arm, so it is far tighter than pitch or yaw.
    assert table["rz_mrad"].width < table["rx_mrad"].width / 4
    assert table["rz_mrad"].width < table["ry_mrad"].width / 4
