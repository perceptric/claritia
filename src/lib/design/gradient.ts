// Gradients as the Fill panel handles them: read one from a background-image value, change its angle and stops, and
// write it back in the form checkValue allows (two to four stops).

import { mixColor } from "./color.ts";

export type Stop = { color: string; at: number };
export type Gradient = { kind: "linear" | "radial"; angle: number; stops: Stop[] };
export const MAX_STOPS = 4;

const SIDES: Record<string, number> = { "to top": 0, "to top right": 45, "to right top": 45, "to right": 90, "to bottom right": 135, "to right bottom": 135, "to bottom": 180, "to bottom left": 225, "to left bottom": 225, "to left": 270, "to top left": 315, "to left top": 315 };
const clamp = (n: number) => Math.min(100, Math.max(0, n));

/** Split on commas that aren't inside brackets. */
export function splitTop(v: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of v) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && !depth) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

export function parseGradient(raw: string | null | undefined): Gradient | null {
  const m = /^(linear|radial)-gradient\((.*)\)$/is.exec((raw ?? "").trim());
  if (!m) return null;
  const kind = m[1]!.toLowerCase() as Gradient["kind"];
  const parts = splitTop(m[2]!);
  let angle = kind === "linear" ? 180 : 0;
  const first = parts[0]?.toLowerCase() ?? "";
  if (kind === "linear" && (/^-?[\d.]+deg$/.test(first) || first in SIDES)) {
    angle = first in SIDES ? SIDES[first]! : ((parseFloat(first) % 360) + 360) % 360;
    parts.shift();
  } else if (kind === "radial" && /^(circle|ellipse|at )/.test(first)) parts.shift();
  if (parts.length < 2) return null;
  const read = parts.map((p) => {
    const pos = /\s+(-?[\d.]+)%$/.exec(p);
    return { color: p.replace(/\s+-?[\d.]+(%|px)$/, ""), at: pos ? clamp(parseFloat(pos[1]!)) : null };
  });
  const stops = read.map((s, i) => ({ color: s.color, at: s.at ?? Math.round((i / (read.length - 1)) * 100) }));
  return { kind, angle, stops: stops.slice(0, MAX_STOPS) };
}

export function writeGradient(g: Gradient): string {
  const stops = [...g.stops].sort((a, b) => a.at - b.at).slice(0, MAX_STOPS).map((s) => `${s.color} ${Math.round(clamp(s.at))}%`);
  return g.kind === "linear" ? `linear-gradient(${Math.round(((g.angle % 360) + 360) % 360)}deg, ${stops.join(", ")})` : `radial-gradient(circle, ${stops.join(", ")})`;
}

/** A gradient to start from: the color that's there now into a lighter one. */
export function gradientFrom(color: string | null | undefined, second = "#ffffff"): Gradient {
  const c = color || "#1f7a4d";
  return { kind: "linear", angle: 135, stops: [{ color: c, at: 0 }, { color: mixColor(c, second, 0.6), at: 100 }] };
}

/** A new stop where the bar was clicked, colored as the gradient is there. */
export function addStop(g: Gradient, at: number): Gradient {
  if (g.stops.length >= MAX_STOPS) return g;
  const s = [...g.stops].sort((a, b) => a.at - b.at);
  const right = s.findIndex((x) => x.at >= at);
  const b = right < 0 ? s[s.length - 1]! : s[right]!;
  const a = right <= 0 ? b : s[right - 1]!;
  const t = b.at === a.at ? 0.5 : (at - a.at) / (b.at - a.at);
  return { ...g, stops: [...g.stops, { color: mixColor(a.color, b.color, right < 0 ? 1 : t), at: Math.round(clamp(at)) }] };
}

export const removeStop = (g: Gradient, i: number): Gradient => (g.stops.length <= 2 ? g : { ...g, stops: g.stops.filter((_, k) => k !== i) });
