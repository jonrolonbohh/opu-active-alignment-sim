# Architecture

One rule shapes the code: **the search never sees the physics.** An optimizer can only command a
pose and read noisy detectors through `AlignmentStation.measure()`, exactly like software driving
a real station. Everything else is a plug-in around that boundary.

```mermaid
classDiagram
    direction LR
    class AlignmentSession { run() align() bond() verify() trace() }
    class StagedAlignment { stages; run(station) }
    class Optimizer { <<abstract>> run(probe, start) }
    class Probe { measure(u) event(sample) }
    class AlignmentStation { measure(command, matrix) run_inference(W, x) }
    class Hexapod { move_to(command) }
    class PowerMeter { read(true_fraction) }
    class OpticalModel { <<abstract>> response(pose) effective_weights(W, pose) axis_scales() }
    class MeritFunction { <<abstract>> evaluate(measurement) }
    class CureProcess { run(station, joint, merit) }
    class CureShiftCompensator { observe(shift) prebond_target(aligned) }
    class InferenceVerifier { run(station) }

    AlignmentSession --> StagedAlignment
    AlignmentSession --> CureProcess
    AlignmentSession --> CureShiftCompensator
    AlignmentSession --> InferenceVerifier
    StagedAlignment --> Optimizer
    Optimizer --> Probe
    Probe --> MeritFunction
    Probe --> AlignmentStation
    AlignmentStation --> Hexapod
    AlignmentStation --> PowerMeter
    AlignmentStation --> OpticalModel
    Optimizer <|-- SpiralScan
    Optimizer <|-- HillClimb
    Optimizer <|-- GradientAscent
    Optimizer <|-- DitherGradient
    Optimizer <|-- NelderMead
    OpticalModel <|-- FiberArrayToPIC
    OpticalModel <|-- MetasurfaceRegistration
    MeritFunction <|-- TotalPower
    MeritFunction <|-- MatrixFidelity
```

## Read in this order

| # | File | The one idea in it |
|---|---|---|
| 1 | `geometry/pose.py` | A part's pose is six numbers; rotations act through lever arms |
| 2 | `optics/coupling.py` | Coupling is a Gaussian overlap; every tolerance comes from it |
| 3 | `optics/models.py` | A model maps pose → channel response matrix `H` |
| 4 | `compute/toy.py` | `W_eff = g C W`: power can rise while the answer gets worse |
| 5 | `optics/metasurface.py` | The same idea for real: spots spilling onto neighbouring pixels |
| 6 | `station/station.py` | The door between search and physics: move, read, pay time |
| 7 | `merit/functions.py` | Choosing the number to maximise is the real decision |
| 8 | `search/base.py` | `Probe` and `StepEvent`: what an optimizer may touch and what it reports |
| 9 | `search/acquisition.py`, `search/local.py` | Spiral scan, then four ways to climb |
| 10 | `search/pipeline.py` | The staged recipe, ordered by sensitivity, with a topology check |
| 11 | `bonding/adhesive.py`, `bonding/cure.py` | Where cure shift comes from and when it shows |
| 12 | `bonding/compensation.py` | Pre-compensate only what the data supports |
| 13 | `verify/inference.py` | Prove the bonded unit still computes the reference answers |
| 14 | `session.py` | One unit as a process traveler: align → bond → verify |
| 15 | `production/run.py` | Many units: learning the shift, yield, station qualification |

## Adding things

- **A new assembly:** subclass `OpticalModel` (three methods) and add a `Scenario`.
- **A new search:** subclass `Optimizer`; write `run` as a generator that yields
  `probe.event(...)` after each `probe.measure(...)`. Register it in `LOCAL_OPTIMIZERS`.
- **A new metric:** subclass `MeritFunction`; set `needs_matrix = True` if it needs a basis sweep.

## Data flow to the browser

`StepEvent.to_dict()` is the only serialiser. `opu-align export` writes one JSON trace per preset
run (`{header, events, summary}`) plus merit landscapes and an index. The web app replays those
files; its "Run live" mode runs this same package in the browser through Pyodide and streams the
same event dictionaries. Units are always in the names: `_um`, `_mrad`, `_s`.
