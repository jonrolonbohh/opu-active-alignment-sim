"""Topic 1 - coupling physics: why offset, tilt and gap each cost power.

Run:  uv run python examples/01_coupling.py
"""

from opu_align.optics.coupling import GaussianBeam, coupling_efficiency, loss_db, tolerance_widths
from opu_align.optics.models import FiberArrayToPIC
from opu_align.optics.tolerance import sensitivity_table

fiber = GaussianBeam(wavelength_um=1.55, waist_um=5.2)  # SMF-28: 10.4 um mode field diameter
collimated = GaussianBeam(wavelength_um=1.55, waist_um=250.0)  # after a collimating lens

print("Loss for a single error on a fibre-sized mode (w = 5.2 um):")
for label, kwargs in [
    ("1 um lateral", {"dx_um": 1.0}),
    ("2.5 um lateral", {"dx_um": 2.5}),
    ("1 degree tilt", {"slope_x": 0.01745}),
    ("50 um gap", {"propagation_um": 50.0}),
]:
    print(f"  {label:<16} {loss_db(float(coupling_efficiency(fiber, **kwargs))):5.2f} dB")

print("\nThe trade every optical packaging engineer lives with (1 dB widths):")
print(f"  {'beam':<22}{'lateral':>12}{'tilt':>14}{'gap':>12}")
for name, beam in [("fibre mode, 5.2 um", fiber), ("collimated, 250 um", collimated)]:
    t = tolerance_widths(beam)
    print(f"  {name:<22}{t.lateral_um:>9.2f} um{t.tilt_mrad:>9.3f} mrad{t.gap_um:>9.0f} um")
print(
    "  A bigger beam forgives position and punishes angle: lateral x tilt is fixed by wavelength."
)

print("\nAn 8-fibre array adds a lever arm (numeric 1 dB width per axis):")
for row in sensitivity_table(FiberArrayToPIC()):
    print(f"  {row.axis:<8} {row.width:8.3f} {row.unit}")
print("  Roll (rz) is the tight angle: it swings the outer fibres sideways.")
