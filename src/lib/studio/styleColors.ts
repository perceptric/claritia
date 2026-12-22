// A style's colors as its forms wear them (src/lib/studio/styleCss.ts): readable at the source.

import { hex, parseColor, readableCss, readablePair } from "./readable.ts";

/** A text color that reads on every one of `bgs` (4.5 to 1), nearest to its own. */
const onAll = (fg: string, bgs: string[]) => bgs.reduce((c, b) => readableCss(c, b), fg);

/**
 * Text and muted text that read on white, the fields and the picked color, and a button's words that read on it (the
 * button's color darkens a touch when that moves less than its words would).
 */
export function styleColors<T extends { text: string; muted: string; field: string; soft: string; accent: string; accentInk: string }>(t: T): T {
  const surfaces = ["#ffffff", t.field, ...(t.soft.startsWith("#") ? [t.soft] : [])];
  const btn = readablePair(parseColor(t.accentInk)!, parseColor(t.accent)!);
  return { ...t, text: onAll(t.text, surfaces), muted: onAll(t.muted, surfaces), accentInk: hex(btn.fg), accent: hex(btn.bg) };
}
