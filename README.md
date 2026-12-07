# OPU active-alignment simulator

A small, readable simulation of how an optical processor gets **aligned, glued and checked**:
a search algorithm steers a part to the brightest spot using only noisy detector readings, the
glue then shifts it as it cures, and a final test proves the bonded unit still computes the right
answers.

It is two things at once:

- a **tested Python package** (`opu_align`, numpy only) that is the source of truth, and
- an **interactive web app** (3D station view, animated explanations, a dashboard to switch between
  search methods, and a self-quiz) that replays the package's own output.

**Live demo:** <https://jonrolonbohh.github.io/opu-active-alignment-sim/>

![The Lab: 3D station view, merit landscape with the search path, and playback controls](docs/media/lab.jpg)

> **Scope, honestly.** This is an independent reconstruction from public information. It is not
> any company's design. Public descriptions of metasurface optical processors stop at block-diagram
> level, so every number below that level is a labelled assumption. [PROVENANCE.md](PROVENANCE.md)
> lists each one with its source.

## What it shows

| Question | Where the answer lives |
|---|---|
| How does light do a matrix multiply, and how does a small misalignment corrupt the answer? | Story chapter 1, `compute/`, `optics/metasurface.py` |
| Why do sideways offset, tilt and gap cost light, and which axes are fussy? | Story chapter 2, `optics/coupling.py`, `opu-align tolerances` |
| How do spiral scan, hill climb, gradient ascent, dither lock-in and Nelder–Mead find the peak? | Story chapter 3, the Lab, `search/` |
| What does glue shrinkage do, and how is it cancelled by aiming off on purpose? | Story chapter 4, `bonding/`, `opu-align production` |
| Does the bonded unit still compute correctly against a known reference? | The Lab's verdict card, `verify/inference.py` |

Two assemblies share all of the code:

1. **Fibre array → photonic chip** (power feedback). Eight channels; roll and tilt act through
   lever arms; sliding by exactly one channel pitch gives a false peak with 7/8 of the light,
   which the recipe detects and hops out of.
2. **Metasurface registration** (matrix feedback). Spots that spill onto neighbouring pixels mix
   the weights, so the merit is "how close is the measured matrix to the programmed one", not
   "how much light".

![Hill climb, gradient ascent, dither and Nelder–Mead walking the same merit landscape](docs/media/search.gif)

![Cure shift: one unit ruined by glue shrinkage, its twin parked off-peak so the glue pulls it home](docs/media/cure.gif)

## Quick start

### Python

```bash
uv sync
uv run opu-align run --scenario fiber-array --optimizer hill-climb
```

```text
Fibre array to photonic chip (power feedback)
optimizer hill-climb | noise medium | seed 3
placement error (hidden from the search): x -82.87  y -52.64  z +18.08  rx +0.33  ry -1.62  rz -0.67

step               measurements  time [s]    merit
coarse search               257       8.7   0.1407
    - topology check: off by +1 channel(s): hop
    - topology check: channels registered
fine alignment               92       4.1   0.9908
coupled polish               85       3.5   0.9912
tack cure                     4       3.1   0.9330
    - pre-bond reading: UV on
full cure                    30      30.3   0.9721
fixture release               1       1.0   0.9938
    - fixture released: bond now holds the part
verification                  1       7.7   0.9905

pre-compensation offset: x +0.00  y +1.39  z +0.22  rx +0.00  ry +0.00  rz +0.00
cure shift (measured):   x +0.20  y -1.58  z -0.24  rx +0.00  ry +0.00  rz +0.00
merit before bond 0.9879 -> after release 0.9938

  throughput                  0.9933 >= 0.944  ok
  worst channel               0.9916 >= 0.89   ok
  crosstalk                   0.0000 <= 0.01   ok
  known-answer error [LSB]    0.0520 <= 0.5    ok

cycle time 58.3 s, 489 measurements
RESULT: PASS
```

The metasurface joint with compensation switched off prints `RESULT: FAIL`, because the glue
pulls the die off its peak and nothing was done about it:

```bash
uv run opu-align run --scenario metasurface --optimizer gradient-ascent --no-compensation
```

Other commands:

```bash
uv run opu-align tolerances
```

```bash
uv run opu-align production
```

`production` runs 40 units twice. Without compensation about a quarter pass. With it, the
compensator learns the average cure shift from the first few units and every later unit passes:

```text
no compensation    yield  25.0%  after learning  22.9%
                   XX..XXXXXXX.X.XXX..XX..XXXXX.XXXXXXXXX.X
with compensation  yield  92.5%  after learning 100.0%
                   XX..X...................................
```

The four scripts in [`examples/`](examples) are one short, runnable lesson per topic.

### Web app

```bash
uv run python scripts/build_web_assets.py
```

```bash
npm --prefix web install
```

```bash
npm --prefix web run dev
```

The first command exports the preset runs and builds the package's wheel into `web/public/`.

## The web app

- **Story** — four chapters, 26 short steps, written to be read without a physics degree. Each
  step has one moving picture, a few plain sentences and, where it helps, one formula.
- **Lab** — pick the assembly, search method, detector noise and starting error, then replay the
  whole run: 3D station, merit landscape with the search path, convergence plot (per measurement
  or per second of station time), per-channel power, the programmed vs experienced weight matrix,
  and the pass/fail verdict. An overlay compares all four search methods on the same unit.
- **Run live** — a button in the Lab loads Python into the page (Pyodide) and runs this same
  package with your own starting error. It only unlocks after the live result reproduces a saved
  run exactly, so the browser and the package cannot silently disagree.
- **Quiz** — 29 questions with explanations and links back to the step that teaches each one,
  plus "say it out loud" prompts. A printable copy is in [docs/quiz.md](docs/quiz.md).

![Story mode: sliding a fibre sideways and watching the coupled light fall](docs/media/story.jpg)

## How the code is organised

One rule shapes it: **the search never sees the physics.** An optimizer can only command a pose
and read noisy detectors through `AlignmentStation.measure()`, exactly like software driving a
real station. [ARCHITECTURE.md](ARCHITECTURE.md) has the class diagram and a "read in this order"
list of 15 files, one idea each.

```text
src/opu_align/
  geometry/    Pose6D: six numbers, rigid transforms, lever arms
  optics/      Gaussian coupling, the two assembly models, the metasurface crosstalk kernel
  compute/     y = W·x with 4-bit outputs; the 2×2 teaching toy
  station/     hexapod (min step, repeatability), power meter (noise, drift), time accounting
  merit/       total power, matrix fidelity
  search/      spiral scan, hill climb, gradient ascent, dither lock-in, Nelder–Mead, staged recipe
  bonding/     adhesive, bond joint, cure kinetics, cure-shift compensator
  verify/      basis sweep, calibration, known-answer test → PASS / FAIL
  production/  many units: learning the shift, yield, station qualification
  session.py   one unit as a process traveler: align → bond → verify
  live.py      the entry point the browser calls
web/           Vite + TypeScript + three.js + KaTeX, no framework
```

## Checks

```bash
uv run ruff check && uv run mypy && uv run pytest
```

```bash
npm --prefix web test && npm --prefix web run build
```

The Python tests cover the closed-form coupling formulas, property tests (efficiency never
exceeds 1, never rises with offset), the one-pitch false peak, seeded convergence of every search
method, compensation raising yield, and verification catching an injected misregistration. The
web tests check that the TypeScript physics matches the Python numbers to 1e-9 and that every
exported run is well formed.

## Licence

MIT. See [LICENSE](LICENSE).
