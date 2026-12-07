# OPU Active-Alignment Simulator — design and build plan

## Context

A simulator of active alignment for a metasurface-based optical processing unit (OPU). It drives an
optical assembly to an objective with real search methods (coarse acquisition, hill climb, gradient
methods), bonds it while accounting for adhesive cure shrinkage, and then proves the bonded unit
still computes correctly against a known reference.

Design choices:
- **Delivery:** tested Python package as source of truth + interactive 3D browser dashboard
  (GitHub Pages) + short clips in the README.
- **Four teaching topics:** coupling physics, how the OPU computes, search algorithms, bonding and cure shift.
- **Honest scope:** an independent, plausible reconstruction from public sources, not any company's design.
- **Conventions:** uv + `uv.lock`, `src/` layout with hatchling, ruff, mypy `disallow_untyped_defs`,
  pytest + hypothesis, GitHub Actions CI.
- **Vocabulary:** a 7-block light path (Digital memory → Transmit PIC → Fan-out → Metasurface →
  Fan-in → Receive PIC → Digital output) and the effective-weight model `W_eff = g·C·W`.

## What is modelled (every number is a labelled assumption with a source in `PROVENANCE.md`)

Public sources stop at block level (no compute wavelength, pixel pitch or prescription published).

| Quantity | Value used | Basis |
|---|---|---|
| Wavelength | 1550 nm | Named only in Neurophos laser-test job ad; inferred for compute path |
| Fiber mode | MFD 10.4 µm → w₀ = 5.2 µm, 127 µm pitch, 8 channels | Corning SMF-28 datasheet; standard array pitch |
| Metasurface | reflective, reflectance 10–55 %, 10 µm pixel pitch | Public white paper; pitch claims range 5–10 µm |
| Stage | 0.2 µm / 2.5–5 µrad min step, ±0.1 µm / ±2 µrad repeatability | PI H-811.I2 datasheet |
| Capture range | ±100 µm, ±2 mrad | Illustrative assumption |
| Adhesive | 0.4–1.1 % linear shrinkage, 10–50 µm bond line | Dymax datasheets |

Two alignment scenarios share every other class:
1. **Fiber array → photonic chip** (power feedback). Per-channel Gaussian mode overlap; channel
   positions come from the 6-DOF rigid transform, so roll and tilt act through lever arms and a
   one-pitch shift creates a false optimum with exactly (N−1)/N of the power.
2. **Metasurface registration** (matrix feedback). Gaussian spots integrated over square pixels
   (erf) give a crosstalk kernel, so `W_eff = G·K·W`; misalignment visibly corrupts the computed result.

Coupling formulas (equal waists): lateral `exp(−d²/w²)`, tilt `exp(−(πwθ/λ)²)`, gap `1/(1+(z/2z_R)²)`.

## Python package `opu_align` (numpy only, so it also runs in the browser via Pyodide)

Units are in the names (`_um`, `_mrad`). Each module holds one idea; `ARCHITECTURE.md` gives a
Mermaid class diagram and a "read in this order" list.

- `geometry/pose.py` — `Pose6D`, rigid transforms.
- `optics/coupling.py` — `GaussianBeam`, overlap functions, tolerance table (1 dB width per axis).
- `optics/models.py` — `OpticalModel` ABC → `FiberArrayToPIC`, `MetasurfaceRegistration`,
  and `ToyMisregistration` (two-channel teaching model `C=[[1−d,d],[d,1−d]]`, `g=1+0.5d`, kept separate).
- `compute/processor.py` — `OpticalProcessor`: `y = W_eff·x`, reflectance window, 4-bit quantisation.
- `station/` — `Hexapod` (min step, repeatability, limits), `PowerMeter` (noise, drift, source-reference
  normalisation), `AlignmentStation.measure(q)` — the only thing optimizers see; logs time per action.
- `merit/` — `MeritFunction` ABC → `TotalPower`, `MatrixFidelity` (`α·mean(H_ii) − β·max|H_ij| − γ·σ(H_ii)`).
- `search/` — `Optimizer` ABC written as generators yielding step events, working in normalised
  coordinates (`q / [w₀, θ₀, z_R]`): `SpiralScan`, `HillClimb`, `GradientAscent`, `NelderMead`,
  `DitherGradient` (PI-style circular dither), and `StagedAlignment` (X,Y,θz → Z → θx,θy → 6-DOF polish).
- `bonding/` — `Adhesive`, `BondJoint` (bond-line thickness, fillet asymmetry → shift + tilt),
  `CureProcess` (tack → full cure → fixture release, with power monitored during cure),
  `CureShiftCompensator` (`q_prebond = q_target − E[Δq_cure]`, applied only when the learned mean is
  stable against its variance).
- `verify/inference.py` — basis sweep reconstructs `W_eff`; gain/offset calibration; compare with the
  golden reference (relative error, max crosstalk, worst channel); known-answer vectors must land
  within ½ LSB at 4 bits → PASS/FAIL.
- `production/` — `UnitRecord {q0, q_opt, M_prebond, Δq_cure, M_postbond, t_cycle}`, a small
  Monte Carlo run (yield with vs without compensation), `qualify_station()` (repeat-align a golden unit).
- `session.py` — `AlignmentSession.run()` reads like a process traveler: coarse → fine → tack → cure → release → verify.
- `io/trace.py` — the single serialiser; `cli.py` — `opu-align run | export`.
- `examples/01_coupling.py … 04_bonding.py` — one short script per study topic.

## Trace schema (one format for replay, live streaming and GIFs)

`{header, events[], summary}`. Event fields: `i` (measurement count), `t_s`, `phase`
(`coarse|fine|polish|tack|cure|release|verify`), `kind` (`probe|accept|reject|cure_tick|snapshot|done`),
`q[6]`, `merit`, `channels[N]`, `best_i`, `note` (drives captions), optional `aux` and `truth`.
`web/src/trace.ts` validates every exported trace in CI.

## Web app `web/` (Vite + TypeScript + three.js + KaTeX, no framework)

- **3D scene:** procedural parts (fiber-array V-groove block, transmit PIC with grating couplers,
  microlens array, fan-out/fan-in optics, metasurface pixel grid shaded by weight, receive PIC,
  hexapod, UV lamps, glowing bond line), translucent Gaussian beam envelopes, pose driven by the trace.
  Primitives only; no shaders or imported models.
- **Story mode (3Blue1Brown style):** four eased, captioned chapters with typeset maths, one per study
  topic — how light computes `y = Wx`; why offset, tilt and gap cost power; how each search walks the
  merit landscape; cure shift, precompensation and the inference check.
- **Lab mode (dashboard):** pick scenario, optimizer, noise level and starting error; synchronised 3D
  view, merit heat map with the search path, convergence plot (vs measurements and vs station time),
  per-channel bars, `W_eff` heat map, verification verdict.
- **Data:** precomputed preset traces replay instantly (~60 small files). A "Run live" button loads
  Pyodide in a module worker and runs the project's own wheel, unlocking free sliders; it stays hidden
  unless its smoke test passes.

## Build order (each milestone ends runnable, verified, committed and pushed; never start the next one red)

| # | Milestone | Proof |
|---|---|---|
| M0 | Skeleton, CI, private repo, Vite scaffold, design saved to `docs/design.md` | CI green, site builds |
| M1 | Pose, coupling, fiber-array scenario, toy OPU, tolerance table | Closed-form tests pass |
| M2 | Station, five optimizers, staged pipeline, trace export | Seeded convergence (≥18/20 seeds) |
| M3 | Bonding + compensator, registration kernel, verification, `AlignmentSession`, CLI, GIFs, README | CLI prints PASS; injected misregistration prints FAIL |
| M4 | Lab dashboard in 2D replay with optimizer switching; Pages workflow | Readouts match trace summary |
| M5 | 3D scene driven by the trace | Non-blank render check |
| M6 | Four story chapters | Each reaches its end state |
| M7 | Pyodide "Run live" (60-minute timebox) | Live trace equals golden within 1e-9 |
| M8 | Stretch: rotation/defocus in the registration kernel, SPC chart, optimizer side-by-side, raster scan, model-fit peak jump, Hadamard probing, glyph classifier | — |

M0–M6 are the deliverable. M7–M8 are cut first if the night runs short; the morning report says exactly
which milestones landed.

## Repo and GitHub

- `git init` inside the subfolder only; assert `git rev-parse --show-toplevel` is that subfolder
  before the first commit. No attribution lines in commits.
- `gh repo create opu-active-alignment-sim --private --source <abs path> --push`.
- Pages workflow is gated on the repo being public, so CI stays green while private. Going public and enabling Pages is a manual step.

## Verification

- **Python:** `uv run ruff check`, `uv run mypy`, `uv run pytest`. Tests cover closed-form coupling,
  hypothesis properties (η ≤ 1, monotonic in |offset|), the false-optimum fraction, seeded optimizer
  convergence, compensation lowering mean post-bond loss, verification catching injected
  misregistration, and the worked regression (`W=[[1,2],[3,4]]`, `x=[5,6]` → `[17,39]`; `d=0.10` → `[20.16, 38.64]`).
- **End to end:** `uv run opu-align run --scenario fiber-array --optimizer hill-climb` prints the
  traveler and PASS.
- **Web:** `npm run build`, trace validation with `node --test`, then open the built site in the in-app
  browser under a nested base path using deterministic URLs (`?mode=lab&trace=<id>&step=<n>`); a
  `window.__opu` hook exposes ready state, errors and a WebGL non-blank check; compare `data-value`
  readouts to the trace summary; switch optimizers and confirm the path changes; no console errors or 404s.
- **README images:** headless Chrome screenshots of the built site, plus matplotlib GIFs (Pillow writer; ffmpeg is not installed).
