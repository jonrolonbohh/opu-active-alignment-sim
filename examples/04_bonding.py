"""Topic 4 - bonding: cure shift, pre-compensation and what it is worth in yield.

Run:  uv run python examples/04_bonding.py
"""

from opu_align.production.run import ProductionRun, trained_compensator
from opu_align.scenarios import FIBER_ARRAY
from opu_align.session import AlignmentSession

joint, glue = FIBER_ARRAY.joint, FIBER_ARRAY.adhesive
shift = joint.cure_shift(glue)
print(f"Adhesive: {glue.name}")
print(f"Design cure shift: x {shift.x_um:+.2f}  y {shift.y_um:+.2f}  z {shift.z_um:+.2f} um")
print("  (fillet asymmetry pulls sideways; the bond line itself only pulls in z)\n")

compensator = trained_compensator(FIBER_ARRAY)
learned = compensator.expected_shift()
print(f"Learned from {compensator.n_units} characterisation units:")
print(f"  mean shift y {compensator.mean().y_um:+.2f} um, sigma {compensator.std().y_um:.2f} um")
print(
    f"  compensated axes -> x {learned.x_um:+.2f}  y {learned.y_um:+.2f}  z {learned.z_um:+.2f} um"
)
print("  (x is left alone: its mean is not clear of its own scatter)\n")

print("The same unit, bonded twice:")
for label, comp in (("no offset", None), ("pre-compensated", compensator)):
    session = AlignmentSession(FIBER_ARRAY, "gradient-ascent", seed=7, compensator=comp)
    record = session.run_to_completion()
    verdict = "PASS" if record.passed else "FAIL"
    print(f"  {label:<16} merit {record.m_prebond:.3f} -> {record.m_postbond:.3f}   {verdict}")

print("\nForty units each way:")
for label, compensate in (("no offset", False), ("pre-compensated", True)):
    run = ProductionRun(FIBER_ARRAY, "gradient-ascent", 40, compensate, seed=1)
    run.run()
    marks = "".join("." if r.passed else "X" for r in run.records)
    print(f"  {label:<16} {marks}  yield after learning {run.yield_after_learning():.0%}")
