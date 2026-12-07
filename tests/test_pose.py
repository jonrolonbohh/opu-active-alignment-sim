import numpy as np
import pytest

from opu_align.geometry.pose import AXIS_NAMES, Pose6D


def test_axis_order_and_round_trip() -> None:
    pose = Pose6D(1.0, 2.0, 3.0, 4.0, 5.0, 6.0)
    assert AXIS_NAMES == ("x_um", "y_um", "z_um", "rx_mrad", "ry_mrad", "rz_mrad")
    assert Pose6D.from_array(pose.as_array()) == pose


def test_translation_moves_points() -> None:
    pts = np.array([[0.0, 0.0, 0.0], [10.0, 0.0, 0.0]])
    out = Pose6D(x_um=1.0, y_um=-2.0, z_um=3.0).transform_points(pts)
    np.testing.assert_allclose(out, pts + np.array([1.0, -2.0, 3.0]))


def test_roll_acts_through_lever_arm() -> None:
    # 1 mrad of roll about the optical axis lifts a point 1000 um out by ~1 um.
    out = Pose6D(rz_mrad=1.0).transform_points(np.array([[1000.0, 0.0, 0.0]]))
    assert out[0, 1] == pytest.approx(1.0, rel=1e-5)
    # chord length for a pure rotation: 2 r sin(theta / 2)
    chord = np.linalg.norm(out[0] - np.array([1000.0, 0.0, 0.0]))
    assert chord == pytest.approx(2 * 1000.0 * np.sin(0.0005), rel=1e-9)


def test_rotation_matrix_is_orthonormal() -> None:
    r = Pose6D(rx_mrad=3.0, ry_mrad=-2.0, rz_mrad=5.0).rotation_matrix()
    np.testing.assert_allclose(r @ r.T, np.eye(3), atol=1e-12)
    assert np.linalg.det(r) == pytest.approx(1.0)


def test_yaw_tilts_the_beam_direction() -> None:
    direction = Pose6D(ry_mrad=2.0).transform_direction(np.array([0.0, 0.0, 1.0]))
    assert direction[0] == pytest.approx(np.sin(0.002))


def test_add_and_subtract_are_componentwise() -> None:
    a, b = Pose6D(1, 2, 3, 4, 5, 6), Pose6D(0.5, 0.5, 0.5, 1, 1, 1)
    assert (a + b) - b == a
