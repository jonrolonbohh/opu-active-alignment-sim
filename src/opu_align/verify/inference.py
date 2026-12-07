"""Verification: does the bonded unit still compute the right answer?

Alignment maximised a merit function; bonding then moved the part. Neither proves
the unit works. Verification asks the question that matters, against a known
reference:

1. **Response sweep.** Light one input at a time and read every output. This gives
   throughput, the weakest channel and the worst crosstalk.
2. **Weight reconstruction.** Program the reference weights and repeat the sweep:
   output ``j`` for input ``i`` *is* ``W_eff[j, i]``.
3. **Known-answer test.** Run input vectors whose correct outputs are known. Fit the
   per-output gain and offset on half of them (the calibration a real receiver has
   anyway) and check the other half to within half a least-significant bit.

A unit passes only if every limit holds.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import numpy as np
from numpy.typing import NDArray

from opu_align.compute.processor import OpticalProcessor, known_answer_vectors
from opu_align.station.station import AlignmentStation


@dataclass(frozen=True)
class AcceptanceLimits:
    min_throughput: float = 0.944  # mean coupling, -0.25 dB
    min_worst_channel: float = 0.89  # weakest channel, -0.5 dB
    max_crosstalk: float = 0.01  # strongest unwanted path, -20 dB
    max_error_lsb: float = 0.5  # known-answer error after calibration


@dataclass(frozen=True)
class VerificationReport:
    passed: bool
    throughput: float
    worst_channel: float
    crosstalk: float
    max_error_lsb: float
    code_mismatches: int  # test outputs whose quantised code differs from the reference
    n_test_outputs: int
    checks: dict[str, bool]
    w_eff: NDArray[np.float64]  # measured effective weights
    w_ref: NDArray[np.float64]

    def to_dict(self) -> dict[str, Any]:
        return {
            "pass": self.passed,
            "throughput": round(self.throughput, 5),
            "worst_channel": round(self.worst_channel, 5),
            "crosstalk": round(self.crosstalk, 5),
            "max_error_lsb": round(self.max_error_lsb, 4),
            "code_mismatches": self.code_mismatches,
            "n_test_outputs": self.n_test_outputs,
            "checks": self.checks,
        }


def calibrate_gain_offset(
    measured: NDArray[np.float64], reference: NDArray[np.float64]
) -> tuple[NDArray[np.float64], NDArray[np.float64]]:
    """Least-squares gain and offset per output so that ``measured = gain * reference + offset``."""
    gains, offsets = [], []
    for channel in range(measured.shape[1]):
        design = np.column_stack([reference[:, channel], np.ones(len(reference))])
        (gain, offset), *_ = np.linalg.lstsq(design, measured[:, channel], rcond=None)
        gains.append(gain)
        offsets.append(offset)
    return np.array(gains), np.array(offsets)


@dataclass(frozen=True)
class InferenceVerifier:
    processor: OpticalProcessor
    limits: AcceptanceLimits = AcceptanceLimits()
    n_vectors: int = 32
    averages: int = 16  # exposures averaged per reading, to beat down readout noise
    seed: int = 0

    def run(self, station: AlignmentStation) -> VerificationReport:
        n = station.model.n_channels
        weights = self.processor.weights

        # 1. response sweep with the calibration pattern
        sweeps = [station.measure(matrix=True).matrix for _ in range(self.averages)]
        response = np.mean([sweep for sweep in sweeps if sweep is not None], axis=0)
        diagonal = np.diag(response)
        crosstalk = float(np.abs(response[~np.eye(n, dtype=bool)]).max())

        # 2. weight reconstruction: column i of W_eff is the output for basis input e_i
        w_eff = np.column_stack(
            [station.run_inference(weights, basis, self.averages) for basis in np.eye(n)]
        )

        # 3. known-answer test, calibrated on the first half, judged on the second
        vectors = known_answer_vectors(n, self.n_vectors, self.seed, self.processor.bits)
        measured = np.array([station.run_inference(weights, x, self.averages) for x in vectors])
        expected = np.array([self.processor.ideal(x) for x in vectors])
        half = self.n_vectors // 2
        gain, offset = calibrate_gain_offset(measured[:half], expected[:half])
        calibrated = (measured[half:] - offset) / gain
        error_lsb = np.abs(calibrated - expected[half:]) / self.processor.lsb
        mismatches = self.processor.quantise(calibrated) != self.processor.quantise(expected[half:])

        checks = {
            "throughput": bool(diagonal.mean() >= self.limits.min_throughput),
            "worst_channel": bool(diagonal.min() >= self.limits.min_worst_channel),
            "crosstalk": bool(crosstalk <= self.limits.max_crosstalk),
            "known_answer": bool(error_lsb.max() <= self.limits.max_error_lsb),
        }
        return VerificationReport(
            passed=all(checks.values()),
            throughput=float(diagonal.mean()),
            worst_channel=float(diagonal.min()),
            crosstalk=crosstalk,
            max_error_lsb=float(error_lsb.max()),
            code_mismatches=int(mismatches.sum()),
            n_test_outputs=int(mismatches.size),
            checks=checks,
            w_eff=w_eff,
            w_ref=weights,
        )
