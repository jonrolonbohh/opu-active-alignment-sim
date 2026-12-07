"""Topic 3 - search algorithms: four ways to climb the same hill.

Run:  uv run python examples/03_search.py
"""

import numpy as np

from opu_align.geometry.pose import Pose6D
from opu_align.scenarios import FIBER_ARRAY
from opu_align.search.local import LOCAL_OPTIMIZERS
from opu_align.session import AlignmentSession

start = Pose6D(90.0, -15.0, -20.0, -1.5, 1.0, -3.5)  # nearest light is the WRONG channel
model = FIBER_ARRAY.model

print(f"Unit loaded {start.x_um:+.0f} um off in x: one channel pitch is 127 um.\n")
print(f"{'noise':<8}{'optimizer':<18}{'measurements':>13}{'align time':>12}{'coupling':>10}")
for noise in ("low", "high"):
    for name in sorted(LOCAL_OPTIMIZERS):
        session = AlignmentSession(FIBER_ARRAY, name, noise, seed=7, placement_error=start)
        events = list(session.align())
        coupling = float(np.mean(np.diag(model.response(session.station.true_pose))))
        seconds = session.station.clock_s
        print(f"{noise:<8}{name:<18}{len(events):>13}{seconds:>10.1f} s{coupling:>10.4f}")
    print()

hops = [e.note for e in events if e.kind == "snapshot"]
print("Every recipe starts the same way:")
for note in hops:
    print(f"  {note}")
print("Total power alone would have accepted the neighbouring channel (7/8 of the light).")
