import numpy as np

from opu_align.compute.toy import ToyMisregistration

W = np.array([[1.0, 2.0], [3.0, 4.0]])
X = np.array([5.0, 6.0])


def test_aligned_unit_computes_the_worked_example() -> None:
    np.testing.assert_allclose(ToyMisregistration(0.0).output(W, X), [17.0, 39.0])


def test_ten_percent_misregistration_matches_the_worked_numbers() -> None:
    np.testing.assert_allclose(ToyMisregistration(0.10).output(W, X), [20.16, 38.64])


def test_total_power_can_rise_while_the_answer_gets_worse() -> None:
    aligned = ToyMisregistration(0.0).output(W, X)
    shifted = ToyMisregistration(0.20).output(W, X)
    np.testing.assert_allclose(shifted, [23.54, 38.06])
    assert shifted.sum() > aligned.sum()
    assert np.abs(shifted - aligned).max() > 6
