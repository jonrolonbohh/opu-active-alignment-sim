"""Regenerate everything the web app loads: preset traces, landscapes and the Python wheel.

Run:  uv run python scripts/build_web_assets.py
"""

from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

from opu_align.export import export_all

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "web" / "public"


def build_wheel() -> Path:
    """Build the pure-Python wheel that the in-browser "Run live" mode installs."""
    dist = ROOT / "dist"
    subprocess.run(["uv", "build", "--wheel", "--out-dir", str(dist)], cwd=ROOT, check=True)
    wheel = sorted(dist.glob("opu_align-*-py3-none-any.whl"))[-1]
    target = PUBLIC / "py"
    target.mkdir(parents=True, exist_ok=True)
    shutil.copy2(wheel, target / wheel.name)
    return target / wheel.name


if __name__ == "__main__":
    ids = export_all(PUBLIC / "data", verbose=False)
    print(f"exported {len(ids)} traces to {PUBLIC / 'data'}")
    print(f"wheel copied to {build_wheel()}")
