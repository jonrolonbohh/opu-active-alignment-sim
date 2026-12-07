"""Ready-made scenarios: an optical joint, its tolerances, its adhesive and its acceptance limits.

Every number here is an assumption chosen to be plausible, with its source listed in
``PROVENANCE.md``. None of it is any company's actual design.
"""

from __future__ import annotations

from dataclasses import dataclass, field

from opu_align.bonding.adhesive import (
    LOW_SHRINK_EPOXY,
    UV_ACRYLATE,
    Adhesive,
    BondJoint,
    JointVariation,
)
from opu_align.geometry.pose import Pose6D
from opu_align.merit.functions import MatrixFidelity, MeritFunction, TotalPower
from opu_align.optics.metasurface import MetasurfaceRegistration
from opu_align.optics.models import FiberArrayToPIC, OpticalModel
from opu_align.verify.inference import AcceptanceLimits


@dataclass(frozen=True)
class Scenario:
    name: str
    title: str
    model: OpticalModel
    capture_range: Pose6D  # +/- placement tolerance of the part as loaded
    fine_merit: MeritFunction
    adhesive: Adhesive
    joint: BondJoint
    variation: JointVariation = field(default_factory=JointVariation)
    limits: AcceptanceLimits = field(default_factory=AcceptanceLimits)
    lobe_pitch_um: float | None = None  # spacing of neighbouring-channel false optima


FIBER_ARRAY = Scenario(
    name="fiber-array",
    title="Fibre array to photonic chip (power feedback)",
    model=FiberArrayToPIC(),
    capture_range=Pose6D(100.0, 100.0, 30.0, 2.0, 2.0, 5.0),
    fine_merit=TotalPower(),
    adhesive=UV_ACRYLATE,
    joint=BondJoint(bond_line_um=25.0, fillet_um=500.0, asymmetry_x=0.05, asymmetry_y=-0.24),
    variation=JointVariation(bond_line_um=3.0, asymmetry=0.05),
    lobe_pitch_um=127.0,
)

METASURFACE = Scenario(
    name="metasurface",
    title="Metasurface die registration (matrix feedback)",
    model=MetasurfaceRegistration(),
    # machine vision on fiducials has already brought the die within a fraction of a pixel
    capture_range=Pose6D(3.0, 3.0, 30.0, 0.3, 0.3, 1.0),
    fine_merit=MatrixFidelity(),
    adhesive=LOW_SHRINK_EPOXY,
    joint=BondJoint(
        bond_line_um=15.0,
        fillet_um=300.0,
        asymmetry_x=0.45,
        asymmetry_y=0.10,
        wedge_x_um=8.0,
        width_um=1000.0,
    ),
    variation=JointVariation(bond_line_um=2.0, asymmetry=0.08, wedge_um=1.5),
    limits=AcceptanceLimits(max_crosstalk=0.02),
)

SCENARIOS: dict[str, Scenario] = {s.name: s for s in (FIBER_ARRAY, METASURFACE)}
