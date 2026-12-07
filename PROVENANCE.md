# Provenance: what is sourced, what is assumed

This simulator is an independent reconstruction built from public information. It is **not**
any company's design, and nothing here comes from non-public material. Public descriptions of
metasurface optical processors stop at block-diagram level, so everything below that level is
an assumption chosen to be physically plausible. This page lists each one.

## The processor (block level, from public sources)

| Claim used here | Status | Source |
|---|---|---|
| Light path: transmit photonic chip → fan-out optics → reflective programmable metasurface → fan-in optics → receive photonic chip | Public | Neurophos white paper and product page. (A patent application, WO2025151899, is cited in secondary material; I could not re-verify that number, so treat it as unconfirmed) |
| The metasurface holds the weights; reflected light is input × weight; summing along one direction is the optical add | Public | Same |
| Metasurface reflectance tunable over roughly 10–55 % | Public (company experiment) | White paper |
| 4-bit weights and outputs (INT4 / FP4) | Public (design target) | Product page |
| Parts to align: fibre arrays, microlens arrays, collimators, metasurfaces, photonic and detector chips, at sub-micron and micro-radian tolerances | Public | Job posting, Principal Optical Engineer – Active Alignment |

## Assumptions made for the simulation

| Quantity | Value | Why this value |
|---|---|---|
| Wavelength | 1550 nm | Named only in a laser-test job posting; assumed for the compute path |
| Fibre mode | 10.4 µm mode field diameter (w₀ = 5.2 µm) | Corning SMF-28 Ultra datasheet at 1550 nm |
| Fibre array | 8 channels at 127 µm pitch | Common commercial V-groove pitch; 8 keeps plots readable |
| Metasurface pixel pitch | 10 µm, 90 % fill | Public claims range from about 5 to 10 µm |
| Spot on the metasurface | Gaussian, w₀ = 3.5 µm | Chosen so an aligned spot sits inside one pixel |
| Simulated tile | 8 × 8, standing in for every 128th row and column of a 1024-wide array | Lets roll act through a realistic ~4.5 mm lever arm |
| Working distance and collection mode | 20 mm, w = 5.2 µm | Illustrative and deliberately harsh: tilt is costed as if the die were a fold mirror whose reflection must land on a 5.2 µm mode 20 mm away (miss = 2 × tilt × distance), giving about 0.06 mrad for 1 dB. See the note on tilt below |
| Placement (capture) range | ±100 µm, ±2 mrad for the fibre array; ±3 µm, ±0.3 mrad for the die after vision pre-alignment | Illustrative |
| Stage | 0.2 / 0.2 / 0.08 µm and 2.5–5 µrad steps; ~0.05 µm and 2 µrad repeatability | PI H-811.I2 hexapod datasheet |
| Detector noise | 0.2 %, 1 %, 4 % relative ("low", "medium", "high") | Illustrative |
| Adhesive shrinkage | 0.4 % and 1.1 % linear | Dymax OP-4-20632 and 9803 datasheets (the latter quoted as volumetric; used here as a pessimistic linear value) |
| Joint geometry (bond line 15–25 µm, fillet 300–500 µm, fillet asymmetry, wedge) | See `scenarios.py` | Illustrative; tuned to give sub-micron to ~1.5 µm shifts, in line with published fibre-attach experience |
| Share of shift that appears before fixture release | 65 % | Illustrative |
| Cure-shift metrology noise | 0.05 µm, 3 µrad | Illustrative |
| Acceptance limits | throughput ≥ −0.25 dB, worst channel ≥ −0.5 dB, crosstalk ≤ −20 dB (−17 dB for the die), known-answer error ≤ ½ LSB | Illustrative link budget |

## Physics references

- D. Marcuse, "Loss analysis of single-mode fiber splices", *Bell Syst. Tech. J.* 56 (1977).
- W. B. Joyce and B. C. DeLoach, "Alignment of Gaussian beams", *Appl. Opt.* 23, 4187 (1984).
- PI (Physik Instrumente), H-811 hexapod and F-712 fast multi-channel photonics alignment
  datasheets: spiral first-light scans and gradient search by circular dither.
- M. van Gastel et al., "A concept for accurate edge-coupled multi-fiber photonic interconnects",
  *J. Lightwave Technol.* (2019): fixation, not alignment, limits accuracy.

## What the model leaves out

Polarisation, wavelength dependence, coherent interference between channels, thermal drift after
cure, stage backlash and hexapod pivot-point errors, adhesive creep and humidity ageing, and the
real optical prescription of any product. The fibre-array model treats channels as independent
Gaussian modes; the metasurface model treats spots as incoherent Gaussian intensity profiles.

**Tilt of the metasurface die is a worst-case stand-in.** Two separate simplifications meet in
that model. The crosstalk kernel assumes each beam is focused to a 3.5 µm spot on its pixel. The
tilt term assumes the reflected light behaves like a beam in a collimated leg of the path: the die
acts as a fold mirror, and a 20 mm lever arm turns a small tilt into a sideways miss at a 5.2 µm
mode. That gives a tolerance near 0.06 mrad for 1 dB. These are not one consistent lens
prescription. In a pure imaging relay, where each pixel is re-imaged onto its waveguide, die tilt
would be forgiven to tens of milliradians, and the micro-radian sensitivity would sit on the
collimators and fold mirrors elsewhere in the path. The harsh version is kept because it exercises
a tilt-first recipe; it lives in one function (`MetasurfaceRegistration.pointing_gain`) and is easy
to swap.
