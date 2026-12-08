# OPU Active-Alignment Simulator — design notes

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
- `optics/models.py`, `optics/metasurface.py` — `OpticalModel` ABC → `FiberArrayToPIC`, `MetasurfaceRegistration`.
- `compute/toy.py` — `ToyMisregistration` (two-channel teaching model `C=[[1−d,d],[d,1−d]]`, `g=1+0.5d`, kept separate).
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
- **Data:** precomputed preset traces replay instantly (50 small files). A "Run live" button loads
  Pyodide in a module worker and runs the project's own wheel; its free inputs unlock only after a
  live run reproduces the saved run on screen to within 1e-9.
- **One colour source:** `web/src/theme.ts` holds every colour: the dark palette with one blue
  accent, the colour of each run phase and each search method, the merit-map ramp and the 3D
  scene's neutrals. At start-up it is written onto the page as CSS variables, so the stylesheet,
  the canvas charts, the SVG pictures and three.js all read the same values. Colours keep one
  meaning everywhere: orange is incoming light and coarse search, blue is a weight and fine
  alignment, green is polish and pass, violet is cure, yellow is release, red is fail.
  A test scans `web/src/` and fails on any colour or font list written by hand elsewhere.
- **Bundled fonts:** Space Grotesk for headings, Inter for body text and controls, JetBrains Mono
  for every reading and value; the maths stays in KaTeX. All three come from npm packages and are
  served with the site, so nothing is fetched from Google.
- **Controls:** `web/src/ui/controls.ts` builds every control from real focusable elements: a
  segmented button group, a stacked option list with colour dots, a drop-down picker (opens with
  Enter, Space or the up / down arrows, moves with them, closes with Escape and hands the keyboard
  back to its button), an on/off switch that is a checkbox underneath, a slider with a filled
  track, buttons, icon buttons and number boxes. Hover and press change colour only; every one
  shows the blue focus ring when reached by keyboard, and taps are at least 40 px tall on a phone.
  When a choice rebuilds the Lab's setup card, the keyboard stays on the same control.
- **Lab timeline:** the step bar under the Play button is a real slider laid over a strip painted
  one band per phase of the run, in the phase colours; the part not yet played is dimmed, and a
  phase's name shows under its band only when it fits. Dragging it, clicking it or using the arrow
  keys (Home / End jump to the ends) moves the whole dashboard to that step. The verification
  checks arrive one by one when playback reaches the end, and all at once when scrubbed there.
- **Story build-up:** each beat's picture appears in steps, in time with its words. A step shows
  its new parts and plays its motion while the paragraph that explains it is lit and the others
  are dimmed; after the last step the formula appears term by term, then the takeaway. Moving a
  slider or pressing a button in the picture interrupts the build-up and jumps straight to the
  finished picture. A Replay button in the frame's top corner plays it again (with the current
  slider values). With reduced motion turned on, every beat shows its finished picture at once,
  nothing moves, and Replay is hidden. The arrow keys change the beat, except while a slider has
  focus, where they move the slider.

## Checks

- **Python:** `uv run ruff check`, `uv run mypy`, `uv run pytest`. Tests cover closed-form coupling,
  hypothesis properties (η ≤ 1, monotonic in |offset|), the false-optimum fraction, seeded optimizer
  convergence, compensation lowering mean post-bond loss, verification catching injected
  misregistration, and the worked regression (`W=[[1,2],[3,4]]`, `x=[5,6]` → `[17,39]`; `d=0.10` → `[20.16, 38.64]`).
- **End to end:** `uv run opu-align run --scenario fiber-array --optimizer hill-climb` prints the
  traveler and PASS.
- **Web:** `npm run build` and `node --test` (trace validation, TypeScript physics against the Python
  values, the live-run parity check). The page exposes a `window.__opu` hook (ready state, errors,
  a WebGL non-blank check) and `data-value` readouts so a browser test can compare what is on
  screen with the trace summary.
- **Pages:** the deploy workflow only runs when the repository is public.
