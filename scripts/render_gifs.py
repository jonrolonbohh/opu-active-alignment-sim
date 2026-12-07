"""Render the README animations from real traces (matplotlib + Pillow, no ffmpeg needed).

Run:  uv run python scripts/render_gifs.py
"""

from __future__ import annotations

from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from matplotlib.animation import FuncAnimation, PillowWriter

from opu_align.export import STARTS
from opu_align.geometry.pose import Pose6D
from opu_align.landscape import landscape
from opu_align.production.run import trained_compensator
from opu_align.scenarios import FIBER_ARRAY
from opu_align.session import AlignmentSession

BG, PANEL, FG, MUTED = "#111b24", "#162430", "#edf3f7", "#bccbd6"
BLUE, ORANGE, GREEN = "#79bfe1", "#e7ad78", "#a1c999"
OUT = Path(__file__).resolve().parent.parent / "docs" / "media"

plt.rcParams.update(
    {
        "figure.facecolor": BG,
        "axes.facecolor": PANEL,
        "axes.edgecolor": "#657b8b",
        "axes.labelcolor": MUTED,
        "text.color": FG,
        "xtick.color": MUTED,
        "ytick.color": MUTED,
        "font.size": 10,
    }
)


# A start a few beam widths from the peak, so the fine search is the whole story.
NEAR_START = Pose6D(-7.0, 5.5, 10.0, 0.5, -0.5, 2.0)


def fine_path(optimizer: str) -> tuple[np.ndarray, np.ndarray]:
    """True-pose (x, y) path and merit of the fine + polish stages of one run."""
    session = AlignmentSession(FIBER_ARRAY, optimizer, "medium", seed=7, placement_error=NEAR_START)
    events = [e for e in session.align() if e.phase in ("fine", "polish")]
    xy = np.array([e.truth["q_true"][:2] for e in events if e.truth])
    return xy, np.array([e.merit for e in events])


def render_search() -> None:
    names = ["hill-climb", "gradient-ascent", "dither-gradient", "nelder-mead"]
    paths = {name: fine_path(name) for name in names}
    view = landscape(
        FIBER_ARRAY.model, "total-power", ("x_um", "y_um"), (10.0, 10.0), (81, 81), "fine"
    )
    fig, axes = plt.subplots(1, 4, figsize=(13, 4.1))
    fig.suptitle("Four searches, same unit, same noisy detector", color=FG, fontsize=13)
    lines, heads, labels = [], [], []
    for ax, name in zip(axes, names, strict=True):
        ax.imshow(view.z, extent=[-10, 10, -10, 10], origin="lower", cmap="cividis", vmin=0, vmax=1)
        ax.plot(0, 0, marker="+", color=FG, markersize=10)
        (line,) = ax.plot([], [], color=ORANGE, linewidth=1.2, alpha=0.9)
        (head,) = ax.plot([], [], "o", color=FG, markersize=5)
        labels.append(ax.set_title(name, color=FG, fontsize=11))
        ax.set_xlabel("x error [um]")
        lines.append(line)
        heads.append(head)
    axes[0].set_ylabel("y error [um]")
    longest = max(len(xy) for xy, _ in paths.values())
    frames = list(range(1, longest + 1, 2)) + [longest] * 12

    def update(frame: int) -> list:
        for line, head, label, name in zip(lines, heads, labels, names, strict=True):
            xy, merit = paths[name]
            k = min(frame, len(xy))
            line.set_data(xy[:k, 0], xy[:k, 1])
            head.set_data([xy[k - 1, 0]], [xy[k - 1, 1]])
            label.set_text(f"{name}\n{k} measurements, merit {merit[k - 1]:.3f}")
        return lines + heads

    fig.tight_layout(rect=(0, 0.04, 1, 0.9))
    FuncAnimation(fig, update, frames=frames).save(
        OUT / "search.gif", writer=PillowWriter(fps=14), dpi=80
    )
    plt.close(fig)


def render_cure() -> None:
    compensator = trained_compensator(FIBER_ARRAY)
    runs = {}
    for label, comp in (("no offset", None), ("pre-compensated", compensator)):
        session = AlignmentSession(
            FIBER_ARRAY,
            "gradient-ascent",
            "medium",
            seed=7,
            placement_error=STARTS["fiber-array"]["A"],
            compensator=comp,
        )
        events = [e for e in session.run() if e.phase in ("tack", "cure", "release")]
        t0 = events[0].t_s
        verdict = "PASS" if session.report and session.report.passed else "FAIL"
        runs[label] = (
            np.array([e.t_s - t0 for e in events]),
            np.array([e.merit for e in events]),
            verdict,
        )
    fig, ax = plt.subplots(figsize=(8.5, 4.2))
    ax.set_title("Cure shift: the same unit bonded with and without a pre-offset", color=FG)
    ax.set_xlabel("time since UV on [s]")
    ax.set_ylabel("coupled power (merit)")
    ax.set_ylim(0.86, 1.02)
    ax.set_xlim(0, 36)
    ax.axhline(FIBER_ARRAY.limits.min_throughput, color=MUTED, linestyle="--", linewidth=1)
    ax.text(
        0.5, FIBER_ARRAY.limits.min_throughput + 0.004, "acceptance limit (-0.25 dB)", color=MUTED
    )
    colours = {"no offset": ORANGE, "pre-compensated": GREEN}
    artists = {
        label: ax.plot([], [], color=colours[label], linewidth=2, label=label)[0] for label in runs
    }
    notes = {label: ax.text(1, 0.9, "", color=colours[label], fontweight="bold") for label in runs}
    ax.legend(loc="lower left", facecolor=PANEL, edgecolor="#657b8b", labelcolor=FG)
    count = len(next(iter(runs.values()))[0])
    frames = list(range(1, count + 1)) + [count] * 14

    def update(frame: int) -> list:
        for label, (t, merit, verdict) in runs.items():
            artists[label].set_data(t[:frame], merit[:frame])
            if frame == count:
                notes[label].set_position((t[-1] - 6.5, merit[-1] + 0.008))
                notes[label].set_text(f"release: {verdict}")
        return list(artists.values())

    fig.subplots_adjust(left=0.1, right=0.97, top=0.9, bottom=0.14)
    FuncAnimation(fig, update, frames=frames).save(
        OUT / "cure.gif", writer=PillowWriter(fps=10), dpi=85
    )
    plt.close(fig)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    render_search()
    render_cure()
    print(f"wrote {OUT / 'search.gif'} and {OUT / 'cure.gif'}")
