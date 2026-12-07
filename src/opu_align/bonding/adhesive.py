"""Adhesives and bond joints: where cure shift comes from.

An adhesive shrinks as it polymerises. In a perfectly symmetric joint the shrinkage
pulls equally from all sides and the part only moves along the bond-line thickness.
Real joints are not symmetric: uneven fillets pull sideways and a wedged bond line
tilts the part. The shift therefore has a repeatable part, set by the joint design
and the dispense pattern, and a random part from unit-to-unit variation::

    dq_cure = f(bond line, fillets, wedge, shrinkage) + noise
"""

from __future__ import annotations

from dataclasses import dataclass, replace

import numpy as np

from opu_align.geometry.pose import Pose6D


@dataclass(frozen=True)
class Adhesive:
    name: str
    linear_shrinkage: float  # fraction; volumetric shrinkage is roughly three times this
    dose_63_mj_cm2: float = 600.0  # UV dose that reaches 63 % conversion

    def conversion(self, dose_mj_cm2: float) -> float:
        """Degree of cure (0..1) after a given UV dose: first-order kinetics."""
        return float(1.0 - np.exp(-dose_mj_cm2 / self.dose_63_mj_cm2))


LOW_SHRINK_EPOXY = Adhesive("low-shrink UV epoxy (0.4 % linear)", 0.004)
UV_ACRYLATE = Adhesive("UV acrylate (1.1 % linear)", 0.011)


@dataclass(frozen=True)
class BondJoint:
    """Geometry of one adhesive joint, as built on one unit."""

    bond_line_um: float = 25.0  # adhesive thickness along z
    fillet_um: float = 500.0  # length of adhesive that pulls laterally
    asymmetry_x: float = 0.05  # -1..1: how lopsided the fillets are in x
    asymmetry_y: float = -0.27  # dispensing from above leaves more adhesive on one side
    wedge_x_um: float = 0.0  # bond-line thickness difference across the joint width, along x
    wedge_y_um: float = 0.0
    width_um: float = 3000.0  # joint footprint, for converting wedge to tilt

    def cure_shift(self, adhesive: Adhesive, conversion: float = 1.0) -> Pose6D:
        """Rigid-body motion of the part caused by curing this joint."""
        shrink = adhesive.linear_shrinkage * conversion
        return Pose6D(
            x_um=shrink * self.fillet_um * self.asymmetry_x,
            y_um=shrink * self.fillet_um * self.asymmetry_y,
            z_um=-shrink * self.bond_line_um,
            rx_mrad=shrink * self.wedge_y_um / self.width_um * 1e3,
            ry_mrad=shrink * self.wedge_x_um / self.width_um * 1e3,
        )

    def as_built(self, rng: np.random.Generator, variation: JointVariation) -> BondJoint:
        """This joint as it comes out on one particular unit."""
        return replace(
            self,
            bond_line_um=max(1.0, self.bond_line_um + rng.normal(0.0, variation.bond_line_um)),
            asymmetry_x=self.asymmetry_x + rng.normal(0.0, variation.asymmetry),
            asymmetry_y=self.asymmetry_y + rng.normal(0.0, variation.asymmetry),
            wedge_x_um=self.wedge_x_um + rng.normal(0.0, variation.wedge_um),
            wedge_y_um=self.wedge_y_um + rng.normal(0.0, variation.wedge_um),
        )


@dataclass(frozen=True)
class JointVariation:
    """Unit-to-unit spread (1 sigma) of the joint geometry."""

    bond_line_um: float = 3.0
    asymmetry: float = 0.05
    wedge_um: float = 0.0
