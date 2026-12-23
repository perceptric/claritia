// Distances on the canvas (docs/email-editor-framer.md): with Alt held, the lines and numbers from the picked part to the
// one under the pointer, as design tools show them.

export type MBox = { x: number; y: number; w: number; h: number };
export type Line = { axis: "x" | "y"; x: number; y: number; length: number };

const inside = (a: MBox, b: MBox) => a.x >= b.x - 0.5 && a.y >= b.y - 0.5 && a.x + a.w <= b.x + b.w + 0.5 && a.y + a.h <= b.y + b.h + 0.5;
const mid = (a0: number, a1: number, b0: number, b1: number) => {
  const lo = Math.max(a0, b0);
  const hi = Math.min(a1, b1);
  return hi > lo ? (lo + hi) / 2 : (a0 + a1) / 2;
};

/**
 * From `a` to `b`. One inside the other: the four gaps to its edges. Apart: the gap across, down, or both. Lines
 * shorter than a pixel are left out.
 */
export function distances(a: MBox, b: MBox): Line[] {
  const out: Line[] = [];
  const add = (axis: Line["axis"], x: number, y: number, length: number) => {
    if (length >= 1) out.push({ axis, x, y, length });
  };
  const inner = inside(a, b) ? a : inside(b, a) ? b : null;
  if (inner) {
    const outer = inner === a ? b : a;
    const cx = inner.x + inner.w / 2;
    const cy = inner.y + inner.h / 2;
    add("y", cx, outer.y, inner.y - outer.y);
    add("y", cx, inner.y + inner.h, outer.y + outer.h - inner.y - inner.h);
    add("x", outer.x, cy, inner.x - outer.x);
    add("x", inner.x + inner.w, cy, outer.x + outer.w - inner.x - inner.w);
    return out;
  }
  const cx = mid(a.x, a.x + a.w, b.x, b.x + b.w);
  const cy = mid(a.y, a.y + a.h, b.y, b.y + b.h);
  if (b.y >= a.y + a.h) add("y", cx, a.y + a.h, b.y - a.y - a.h);
  else if (a.y >= b.y + b.h) add("y", cx, b.y + b.h, a.y - b.y - b.h);
  if (b.x >= a.x + a.w) add("x", a.x + a.w, cy, b.x - a.x - a.w);
  else if (a.x >= b.x + b.w) add("x", b.x + b.w, cy, a.x - b.x - b.w);
  return out;
}

/** A dragged spacing value: whole pixels, steps of 8 with Shift, never under 0 or past `max`. */
export const dragSpace = (from: number, delta: number, step = 1, max = 200): number => Math.max(0, Math.min(max, Math.round((from + delta) / step) * step));

/** Column widths while the line between two is dragged: only those two change, in steps of 5%, each at least 10%. */
export function dragColumns(widths: number[], i: number, deltaPercent: number, step = 5): number[] {
  const a = widths[i]!;
  const b = widths[i + 1]!;
  const both = a + b;
  const near = [a, both / 2, 33, 67, 25, 75].find((v) => Math.abs(a + deltaPercent - v) < 1.2);
  const want = near ?? Math.round((a + deltaPercent) / step) * step;
  const left = Math.round(Math.max(10, Math.min(both - 10, want)));
  return widths.map((w, k) => (k === i ? left : k === i + 1 ? both - left : w));
}
