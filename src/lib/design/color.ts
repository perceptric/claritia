// Colors as the pickers handle them: read any color the styles allow, turn it into hue, saturation, value and
// see-through (alpha), and write it back as a hex or an rgba().

export type Rgba = { r: number; g: number; b: number; a: number };
export type Hsva = { h: number; s: number; v: number; a: number };

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const round = (n: number, d = 0) => Math.round(n * 10 ** d) / 10 ** d;
const NAMED: Record<string, Rgba> = { white: { r: 255, g: 255, b: 255, a: 1 }, black: { r: 0, g: 0, b: 0, a: 1 }, transparent: { r: 0, g: 0, b: 0, a: 0 } };

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}

/** Any color a style can hold (hex, rgb, hsl, white, black, transparent), or null. */
export function parseColor(raw: string | null | undefined): Rgba | null {
  const v = (raw ?? "").trim().toLowerCase();
  if (NAMED[v]) return { ...NAMED[v]! };
  const hex = /^#?([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(v)?.[1];
  if (hex) {
    const full = hex.length <= 4 ? [...hex].map((c) => c + c).join("") : hex;
    const at = (i: number) => parseInt(full.slice(i, i + 2), 16);
    return { r: at(0), g: at(2), b: at(4), a: full.length === 8 ? round(at(6) / 255, 2) : 1 };
  }
  const fn = /^(rgb|hsl)a?\(([^)]+)\)$/.exec(v);
  if (!fn) return null;
  const parts = fn[2]!.split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 3) return null;
  const num = (s: string, of: number) => (s.endsWith("%") ? (parseFloat(s) / 100) * of : parseFloat(s));
  const a = parts[3] === undefined ? 1 : clamp(num(parts[3], 1), 0, 1);
  if (parts.some((p) => !Number.isFinite(parseFloat(p)))) return null;
  if (fn[1] === "rgb") return { r: clamp(Math.round(num(parts[0]!, 255)), 0, 255), g: clamp(Math.round(num(parts[1]!, 255)), 0, 255), b: clamp(Math.round(num(parts[2]!, 255)), 0, 255), a };
  const [r, g, b] = hslToRgb(((parseFloat(parts[0]!) % 360) + 360) % 360, clamp(parseFloat(parts[1]!) / 100, 0, 1), clamp(parseFloat(parts[2]!) / 100, 0, 1));
  return { r, g, b, a };
}

const two = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, "0");
export const hexOf = (c: Rgba): string => `#${two(c.r)}${two(c.g)}${two(c.b)}`;
/** How a picked color is saved: a hex when solid, rgba() when see-through (mail apps read that more widely than an 8-digit hex). */
export const writeColor = (c: Rgba): string => (c.a >= 1 ? hexOf(c) : `rgba(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${round(c.a, 2)})`);

export function toHsva(c: Rgba): Hsva {
  const r = c.r / 255;
  const g = c.g / 255;
  const b = c.b / 255;
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  return { h, s: max ? d / max : 0, v: max, a: c.a };
}

export function fromHsva({ h, s, v, a }: Hsva): Rgba {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return { r: Math.round(f(5) * 255), g: Math.round(f(3) * 255), b: Math.round(f(1) * 255), a };
}

/** The same color, however it was written. */
export function sameColor(a: string, b: string): boolean {
  const x = parseColor(a);
  const y = parseColor(b);
  return !!x && !!y && x.r === y.r && x.g === y.g && x.b === y.b && Math.abs(x.a - y.a) < 0.01;
}

/** Halfway (or t of the way) between two colors: where a new gradient stop starts. */
export function mixColor(a: string, b: string, t = 0.5): string {
  const x = parseColor(a);
  const y = parseColor(b);
  if (!x || !y) return a;
  const m = (p: number, q: number) => p + (q - p) * t;
  return writeColor({ r: m(x.r, y.r), g: m(x.g, y.g), b: m(x.b, y.b), a: m(x.a, y.a) });
}
