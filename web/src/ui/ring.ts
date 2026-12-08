// A progress ring: a circle that fills as `done` grows towards `total`.
// Nothing here touches `document` until progressRing() is called, so `node --test` can import it.

/** The dash numbers for a ring of this radius: the full circle, and the part still empty. */
export function ringDash(done: number, total: number, radius: number): { dasharray: string; dashoffset: string } {
  const circumference = 2 * Math.PI * radius;
  const share = total > 0 ? Math.min(1, Math.max(0, done / total)) : 0;
  return { dasharray: circumference.toFixed(2), dashoffset: (circumference * (1 - share)).toFixed(2) };
}

const SVG_NS = "http://www.w3.org/2000/svg";
const RADIUS = 50;

/** A ring drawn in a 120 x 120 box, scaled to `size` px. set() moves the fill and renames the picture. */
export function progressRing(size: number): { element: SVGSVGElement; set(done: number, total: number, label: string): void } {
  const element = document.createElementNS(SVG_NS, "svg");
  element.setAttribute("viewBox", "0 0 120 120");
  element.setAttribute("width", String(size));
  element.setAttribute("height", String(size));
  element.setAttribute("role", "img");
  element.setAttribute("class", "ring");
  const circle = (cls: string) => {
    const c = document.createElementNS(SVG_NS, "circle");
    c.setAttribute("cx", "60");
    c.setAttribute("cy", "60");
    c.setAttribute("r", String(RADIUS));
    c.setAttribute("fill", "none");
    c.setAttribute("class", cls);
    element.append(c);
    return c;
  };
  circle("ring-track");
  const fill = circle("ring-fill");
  return {
    element,
    set(done, total, label) {
      const { dasharray, dashoffset } = ringDash(done, total, RADIUS);
      fill.setAttribute("stroke-dasharray", dasharray);
      fill.setAttribute("stroke-dashoffset", dashoffset);
      element.setAttribute("aria-label", label);
    },
  };
}
