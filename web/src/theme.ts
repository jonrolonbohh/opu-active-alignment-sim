// The one place that defines every colour. Everything else (CSS, canvas charts, SVG
// drawings, the 3D scene) reads from here. Nothing in this file touches the DOM at import
// time, so tests can load it directly.

export const THEME = {
  bg: "#0B0E13",
  panel: "#10141B",
  border: "#1D2530",
  borderStrong: "#232C38",
  fg: "#E8ECF1",
  fgSoft: "#C5CCD6",
  muted: "#A7B0BD",
  faint: "#96A0AE",
  accent: "#6CB8F0",
  blue: "#6CB8F0",
  orange: "#F0A868",
  green: "#8FD19E",
  violet: "#C3A6F5",
  yellow: "#EFD77A",
  red: "#F28B82",
} as const;

/** Colour of each stage of an alignment run. */
export const PHASE_COLORS: Record<string, string> = {
  coarse: THEME.orange,
  fine: THEME.blue,
  polish: THEME.green,
  tack: THEME.violet,
  cure: THEME.violet,
  release: THEME.yellow,
  verify: THEME.fg,
};

/** Colour of each search method in the comparison charts. */
export const OPTIMIZER_COLORS: Record<string, string> = {
  "hill-climb": THEME.orange,
  "gradient-ascent": THEME.blue,
  "dither-gradient": THEME.green,
  "nelder-mead": THEME.violet,
};

/** Dark-to-bright ramp for merit maps (one hue, light = more signal). */
export const HEAT_RAMP: readonly string[] = ["#0E1218", "#173449", "#2B6C99", "#6CB8F0", "#F0FAFF"];

/** Colours used only by the 3D view. Neutrals are tuned to read on the dark ground. */
export const SCENE = {
  background: THEME.bg,
  table: "#1A222D",
  submount: "#232D3A",
  mountPlate: "#2E3948",
  bracket: "#2A3C4F",
  pad: "#4E5E72",
  metal: "#9AA6B4",
  darkMetal: "#4A5463",
  leg: "#C9D2DE",
  chip: "#1F3A52",
  pixelOff: "#121A24",
  glass: "#C4E4F8",
  cladding: "#E0E7EF",
  fibre: THEME.orange,
  light: "#F7B374",
  blue: THEME.blue,
  green: THEME.green,
  uv: THEME.violet,
  glueWet: "#E6C46E",
  glueCured: "#DCE3EC",
  skyLight: "#DFEBFF",
  groundLight: "#161D27",
  keyLight: "#FFFFFF",
  fillLight: "#9FC6FF",
  none: "#000000",
} as const;

/** The three bundled families (loaded by main.ts from the @fontsource-variable packages). */
export const FONTS = {
  heading: '"Space Grotesk Variable", "Inter Variable", system-ui, sans-serif',
  body: '"Inter Variable", system-ui, sans-serif',
  mono: '"JetBrains Mono Variable", ui-monospace, monospace',
} as const;

/** A canvas `ctx.font` string in one of the bundled families. */
export const canvasFont = (px: number, family: keyof typeof FONTS = "body", weight = 400): string =>
  `${weight} ${px}px ${FONTS[family]}`;

/** "borderStrong" becomes "--border-strong". */
export const cssVarName = (key: string): string =>
  `--${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;

/** Publish the palette as CSS variables on the given element. */
export function applyTheme(root: HTMLElement): void {
  for (const [key, value] of Object.entries(THEME)) root.style.setProperty(cssVarName(key), value);
  for (const [key, value] of Object.entries(FONTS)) root.style.setProperty(`--font-${key}`, value);
}

/** "#RRGGBB" as the number three.js takes. */
export const hexNumber = (hex: string): number => parseInt(hex.slice(1), 16);

export function rgb(hex: string): [number, number, number] {
  const n = hexNumber(hex);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const toHex = (channels: number[]): string =>
  `#${channels.map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`;

/** Blend a toward b by t (clamped to 0..1); returns "#rrggbb". */
export function mix(a: string, b: string, t: number): string {
  const f = Math.min(1, Math.max(0, t));
  const [ar, ag, ab] = rgb(a);
  const [br, bg, bb] = rgb(b);
  return toHex([ar + (br - ar) * f, ag + (bg - ag) * f, ab + (bb - ab) * f]);
}

/** The colour with a see-through level (0..1), as a CSS string. */
export function withAlpha(hex: string, alpha: number): string {
  const [r, g, b] = rgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}
