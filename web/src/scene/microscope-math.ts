// Where the light spot sits relative to its target, at true scale. Pure numbers, no drawing,
// so the lever arms can be tested against the Python model.

export interface MicroscopeView {
  label: string;
  /** Position of this spot from the centre of the part [um]: roll acts through these lever arms. */
  leverX: number;
  leverY: number;
}

export interface MicroscopeSpec {
  /** Radius of the light spot [um]. */
  spotRadius: number;
  /** Radius of the round target mode [um], or half-width of the square pixel. */
  targetSize: number;
  targetShape: "ring" | "square";
  /** Half-width of the window [um]. */
  window: number;
  /**
   * +1 when the moving part carries the light (a fibre moving over a fixed chip);
   * -1 when it carries the target (a die moving under fixed spots), so the spot appears to
   * go the opposite way.
   */
  spotMoves: 1 | -1;
  /** Two places to look at. */
  views: MicroscopeView[];
}

/** Offset of the spot from its target [um] for a pose [x, y, z, rx, ry, rz] in um and mrad. */
export function spotOffset(spec: MicroscopeSpec, view: MicroscopeView, pose: number[]): [number, number] {
  const [x, y, , , , roll] = pose;
  // roll (in mrad) swings points that sit away from the centre
  const dx = x - roll * 1e-3 * view.leverY;
  const dy = y + roll * 1e-3 * view.leverX;
  return [spec.spotMoves * dx, spec.spotMoves * dy];
}

/**
 * The metasurface die. The simulated 8 x 8 tile stands for every 128th pixel of a 1024-wide
 * array at 10 um pitch (see optics/metasurface.py), so the pixel nearest the centre is 640 um
 * out and the corner pixel is 4480 um out.
 */
export const METASURFACE_MICROSCOPE: MicroscopeSpec = {
  spotRadius: 3.5,
  targetSize: 4.5,
  targetShape: "square",
  window: 9,
  spotMoves: -1,
  views: [
    { label: "centre pixel", leverX: 640, leverY: 640 },
    { label: "corner pixel", leverX: 4480, leverY: 4480 },
  ],
};
