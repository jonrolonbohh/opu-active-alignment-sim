"""Topic 2 - how the processor computes, and how misalignment corrupts the answer.

Run:  uv run python examples/02_how_it_computes.py
"""

import numpy as np

from opu_align.compute.toy import ToyMisregistration
from opu_align.geometry.pose import Pose6D
from opu_align.optics.metasurface import MetasurfaceRegistration

np.set_printoptions(precision=2, suppress=True)

W = np.array([[1.0, 2.0], [3.0, 4.0]])  # weights: reflectance of four metasurface pixels
x = np.array([5.0, 6.0])  # inputs: optical power on two channels

print("Light multiplies (reflectance x power) and adds (a detector sums a row): y = W x")
print(f"  aligned unit:        y = {ToyMisregistration(0.0).output(W, x)}")
for d in (0.10, 0.20):
    y = ToyMisregistration(d).output(W, x)
    print(f"  {d:.0%} misregistered:   y = {y}   total power {y.sum():.1f}")
print("  Total power went UP while the answer got worse. Power is not a safe metric here.\n")

model = MetasurfaceRegistration()
weights = np.random.default_rng(1).integers(0, 16, (8, 8)) / 15
vector = np.random.default_rng(2).integers(0, 16, 8) / 15
aligned = model.effective_weights(weights, Pose6D())
ideal = aligned @ vector
print("The same idea on an 8 x 8 tile, with Gaussian spots on 10 um pixels:")
print(f"  {'pose error':<22}{'worst output error':>20}{'gain':>8}")
for label, pose in [
    ("aligned", Pose6D()),
    ("1 um in x", Pose6D(x_um=1.0)),
    ("3 um in x", Pose6D(x_um=3.0)),
    ("one pixel in x", Pose6D(x_um=10.0)),
    ("0.4 mrad roll", Pose6D(rz_mrad=0.4)),
    ("60 urad tilt", Pose6D(ry_mrad=0.06)),
]:
    w_eff = model.effective_weights(weights, pose)
    gain = w_eff.sum() / aligned.sum()  # overall brightness, removed by calibration
    error = np.abs(w_eff @ vector / gain - ideal).max()
    print(f"  {label:<22}{error / ideal.max():>19.1%}{gain:>8.2f}")
print("  Tilt only dims the result (gain, which calibration removes);")
print("  lateral error and roll change WHICH weights the light sees.")
