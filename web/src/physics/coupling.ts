// Gaussian-beam coupling, the browser's copy of src/opu_align/optics/coupling.py.
// The story sliders call this directly; tests/coupling.test.mjs checks it against
// reference values exported by the Python package.

export interface Beam {
  wavelength_um: number;
  /** 1/e^2 intensity radius (half the mode field diameter). */
  waist_um: number;
  index?: number;
}

/** Standard single-mode fibre at 1550 nm: mode field diameter 10.4 um. */
export const SMF28: Beam = { wavelength_um: 1.55, waist_um: 5.2, index: 1.0 };

type Complex = [number, number];
const add = (a: Complex, b: Complex): Complex => [a[0] + b[0], a[1] + b[1]];
const mul = (a: Complex, b: Complex): Complex => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const scale = (a: Complex, s: number): Complex => [a[0] * s, a[1] * s];
const div = (a: Complex, b: Complex): Complex => {
  const d = b[0] * b[0] + b[1] * b[1];
  return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d];
};

export const rayleighRange = (beam: Beam): number =>
  (Math.PI * beam.waist_um ** 2 * (beam.index ?? 1)) / beam.wavelength_um;

/** Far-field half angle [rad]: the tilt that drops coupling to 1/e. */
export const divergence = (beam: Beam): number =>
  beam.wavelength_um / (Math.PI * beam.waist_um * (beam.index ?? 1));

/** One transverse dimension of the overlap integral, equal to 1 when aligned. */
function overlap1d(beam: Beam, offset: number, slope: number, travel: number, receiverWaist: number): number {
  const k = (2 * Math.PI * (beam.index ?? 1)) / beam.wavelength_um;
  const q: Complex = [travel, rayleighRange(beam)]; // complex beam parameter
  const a = div([0, k / 2], q); // incoming field: exp(-a t^2 - i k slope t)
  const bigA = add([1 / receiverWaist ** 2, 0], a);
  const bigB = add(scale(a, 2 * offset), [0, -k * slope]);
  const bigC = add(scale(a, -offset * offset), [0, k * slope * offset]);
  const exponent = add(div(mul(bigB, bigB), scale(bigA, 4)), bigC);
  const overlapSquared = (Math.PI / Math.hypot(bigA[0], bigA[1])) * Math.exp(2 * exponent[0]);
  const normReceiver = receiverWaist * Math.sqrt(Math.PI / 2);
  const normIncoming = Math.sqrt(Math.PI / (2 * a[0]));
  return overlapSquared / (normReceiver * normIncoming);
}

export interface Misalignment {
  dx_um?: number;
  dy_um?: number;
  /** Tilt in the x-z plane [rad]. */
  slope_x?: number;
  slope_y?: number;
  /** Distance travelled from the beam's own waist [um]. */
  gap_um?: number;
}

/** Fraction of the beam's power that ends up in the receiving mode. */
export function couplingEfficiency(beam: Beam, error: Misalignment = {}, receiverWaist = beam.waist_um): number {
  const { dx_um = 0, dy_um = 0, slope_x = 0, slope_y = 0, gap_um = 0 } = error;
  const eta =
    overlap1d(beam, dx_um, slope_x, gap_um, receiverWaist) *
    overlap1d(beam, dy_um, slope_y, gap_um, receiverWaist);
  return Math.min(1, Math.max(0, eta));
}

export const lateralCoupling = (offset_um: number, waist_um: number): number =>
  Math.exp(-(offset_um ** 2) / waist_um ** 2);

export const tiltCoupling = (tilt_rad: number, beam: Beam): number =>
  Math.exp(-((tilt_rad / divergence(beam)) ** 2));

export const gapCoupling = (gap_um: number, beam: Beam): number =>
  1 / (1 + (gap_um / (2 * rayleighRange(beam))) ** 2);

/** Insertion loss in decibels (a positive number). */
export const lossDb = (efficiency: number): number => -10 * Math.log10(Math.max(efficiency, 1e-300));
