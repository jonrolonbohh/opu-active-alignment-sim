import math

import numpy as np
import pytest

from opu_align.geometry.pose import Pose6D
from opu_align.optics.metasurface import MetasurfaceRegistration
from opu_align.optics.models import FiberArrayToPIC

MODEL = MetasurfaceRegistration()
RNG = np.random.default_rng(7)
W = RNG.uniform(0.0, 1.0, (8, 8))


def test_aligned_response_is_nearly_the_identity() -> None:
    h = MODEL.response(Pose6D())
    np.testing.assert_allclose(np.diag(h), 1.0, rtol=1e-5)
    assert np.abs(h - np.eye(8)).max() < 0.01  # spot tails leave a little baseline crosstalk


def test_translation_gives_a_separable_kernel() -> None:
    # Pure translation: W_eff = Ky @ W @ Kx^T with 1-D error-function kernels.
    dx, dy = 1.3, -0.8
    radius, half = 3.5, 0.5 * 0.9 * 10.0
    scale = math.sqrt(2.0) / radius

    def kernel(shift: float) -> np.ndarray:
        k = np.zeros((8, 8))
        for own in range(8):
            for other in range(8):
                d = (other - own) * 10.0 + shift
                k[own, other] = 0.5 * (math.erf((d + half) * scale) - math.erf((d - half) * scale))
        return k

    expected = kernel(dy) @ W @ kernel(dx).T
    np.testing.assert_allclose(MODEL.effective_weights(W, Pose6D(x_um=dx, y_um=dy)), expected)


def test_one_pixel_shift_reads_the_neighbouring_weight() -> None:
    shifted = MODEL.effective_weights(W, Pose6D(x_um=-10.0))  # spots land one column over
    aligned = MODEL.effective_weights(W, Pose6D())
    np.testing.assert_allclose(shifted[:, :-1], aligned[:, 1:], rtol=0.05, atol=0.02)


def test_roll_hurts_the_corners_most() -> None:
    h = MODEL.response(Pose6D(rz_mrad=0.4))
    assert h[0, 0] < h[3, 3]
    assert h[7, 7] == pytest.approx(h[0, 0], rel=1e-9)


def test_defocus_widens_the_kernel() -> None:
    def crosstalk(pose: Pose6D) -> float:
        h = MODEL.response(pose)
        return float(np.abs(h - np.diag(np.diag(h))).max())

    assert crosstalk(Pose6D(z_um=40.0)) > 3 * crosstalk(Pose6D())


def test_tilt_is_a_microradian_class_axis() -> None:
    # 62 urad of tilt walks the reflection 2.5 um off a 5.2 um mode: about 1 dB.
    gain = MODEL.pointing_gain(Pose6D(rx_mrad=0.0625))
    assert gain == pytest.approx(math.exp(-(2.5**2) / 5.2**2), rel=1e-9)
    assert MODEL.axis_scales().rx_mrad == pytest.approx(0.13)


def test_input_side_joint_mixes_inputs_before_the_weights() -> None:
    fiber = FiberArrayToPIC()
    pose = Pose6D(y_um=2.0, rz_mrad=3.0)
    np.testing.assert_allclose(fiber.effective_weights(W, pose), W @ fiber.response(pose))
    np.testing.assert_allclose(fiber.effective_weights(W, Pose6D()), W, atol=1e-12)
