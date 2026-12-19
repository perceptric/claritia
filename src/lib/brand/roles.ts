// The brand reader's step 2 (docs/ai-build-plan.md Part 1, docs/brand-reader.md): the brand's colors and fonts by
// role, scored in code from the computed styles the browser saw. Nothing here guesses: the guide writer gets these as
// fixed facts. Pure, so it runs in the runner and in tests.

import { cleanColor, contrast } from "../forms/brand.ts";

/** Where a color was seen. */
export type ColorKind = "bg" | "text" | "border" | "button" | "link" | "brand";
export type ColorUse = { color: string; kind: ColorKind; weight: number };
export type ColorRole = "primary" | "accent" | "ink" | "muted" | "surface" | "hairline";
export type RoleColor = { role: ColorRole; hex: string };
export type FontKind = "heading" | "body" | "mono";
export type FontUse = { family: string; kind: FontKind; weight: number };
export type BrandFonts = { heading: string | null; body: string | null; mono: string | null };

/** Background area counts twice, text and borders once, buttons, links and brand classes three times. */
const BG_WEIGHT = 2;
const PLAIN_WEIGHT = 1;
const CLICK_WEIGHT = 3;
const KIND_WEIGHT: Record<ColorKind, number> = { bg: BG_WEIGHT, text: PLAIN_WEIGHT, border: PLAIN_WEIGHT, button: CLICK_WEIGHT, link: CLICK_WEIGHT, brand: CLICK_WEIGHT };
/** Colors closer than this (RGB distance) are one color; an accent sits at least twice this far from primary. */
const MERGE = 28;
const ACCENT_GAP = MERGE + MERGE;
/** Below this spread between channels a color reads as gray. */
const GRAY_CHROMA = 24;
/** Text with less spread than this can still be ink or muted (a dark navy body text). */
const INK_CHROMA = 60;
const NEAR_BLACK = 0.06;
const NEAR_WHITE = 0.96;
const MID_LIGHT = 0.5;
const CHANNEL_MAX = 255;
/** Perceived lightness weights (ITU-R BT.601). */
const LUMA_R = 0.299;
const LUMA_G = 0.587;
const LUMA_B = 0.114;
const LUMA: [number, number, number] = [LUMA_R, LUMA_G, LUMA_B];
/** Text must read at least this well on the surface to be ink or muted; a hairline reads less than this. */
const TEXT_CONTRAST = 3;
const HAIRLINE_CONTRAST = 2;
const HEX_LEN = 7;
const HEX_PAIR = 2;
const RED_AT = 1;
const GREEN_AT = RED_AT + HEX_PAIR;
const BLUE_AT = GREEN_AT + HEX_PAIR;
const CHANNEL_STARTS = [RED_AT, GREEN_AT, BLUE_AT] as const;
const HEX_BASE = 16;

export const hexOf = (c: string): string | null => cleanColor(c)?.slice(0, HEX_LEN) ?? null;
const rgb = (hex: string) => CHANNEL_STARTS.map((i) => parseInt(hex.slice(i, i + HEX_PAIR), HEX_BASE)) as [number, number, number];
const dist = (a: string, b: string) => {
  const [x, y] = [rgb(a), rgb(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
};
/** How far a color is from gray: 0 for any gray, up to 255 for a pure hue. */
export const chroma = (hex: string) => {
  const c = rgb(hex);
  return Math.max(...c) - Math.min(...c);
};
const lightness = (hex: string) => rgb(hex).reduce((sum, v, i) => sum + v * LUMA[i]!, 0) / CHANNEL_MAX;
/** Near-grays, near-black and near-white: never a brand color, but they still fill ink, muted, surface and hairline. */
export const isNeutral = (hex: string) => chroma(hex) < GRAY_CHROMA || lightness(hex) < NEAR_BLACK || lightness(hex) > NEAR_WHITE;

type Kinds = Partial<Record<ColorKind, number>>;
type Scored = { hex: string; score: number; kinds: Kinds };

const addKinds = (a: Kinds, b: Kinds): Kinds => Object.entries(b).reduce<Kinds>((acc, [k, v]) => ({ ...acc, [k]: (acc[k as ColorKind] ?? 0) + (v ?? 0) }), a);

/** Scored colors, close ones merged into the heavier one, heaviest first. */
export function scoreColors(uses: ColorUse[]): Scored[] {
  const raw = uses.reduce((m, u) => {
    const hex = hexOf(u.color);
    if (!hex || !(u.weight > 0)) return m;
    const s = m.get(hex) ?? { hex, score: 0, kinds: {} };
    const w = u.weight * KIND_WEIGHT[u.kind];
    return m.set(hex, { hex, score: s.score + w, kinds: addKinds(s.kinds, { [u.kind]: w }) });
  }, new Map<string, Scored>());
  const merged = [...raw.values()]
    .sort((a, b) => b.score - a.score)
    .reduce<Scored[]>((out, s) => {
      // A gray never merges into a tint, so a pale band can't swallow the border color.
      const i = out.findIndex((o) => dist(o.hex, s.hex) < MERGE && isNeutral(o.hex) === isNeutral(s.hex));
      if (i < 0) return [...out, s];
      const near = out[i]!;
      return out.map((o, j) => (j === i ? { hex: near.hex, score: near.score + s.score, kinds: addKinds(near.kinds, s.kinds) } : o));
    }, []);
  return merged.sort((a, b) => b.score - a.score);
}

/** What's clicked and branded: a pale band with lots of area never outranks the button color. */
const clicks = (c: Scored) => (c.kinds.button ?? 0) + (c.kinds.link ?? 0) + (c.kinds.brand ?? 0);
/** Brand colors by clicks first, then by how much of each there is. */
const byPull = (a: Scored, b: Scored) => clicks(b) - clicks(a) || b.score - a.score;
const quiet = (hex: string) => isNeutral(hex) || chroma(hex) < INK_CHROMA;

/**
 * The six roles. `theme-color` wins primary when it's a brand color. Primary is the brand color that's clicked and
 * branded most; accent is the next brand color far enough from it. Surface is the heaviest neutral background, ink the
 * heaviest quiet text that reads on it, muted a quieter text, hairline a border that barely shows.
 */
export function colorRoles(uses: ColorUse[], themeColor?: string | null): RoleColor[] {
  const all = scoreColors(uses);
  const ranked = all.filter((c) => !isNeutral(c.hex)).sort(byPull);
  const theme = themeColor ? hexOf(themeColor) : null;
  const brandPrimary = theme && !isNeutral(theme) ? theme : (ranked[0]?.hex ?? null);
  const accent = brandPrimary ? (ranked.find((c) => dist(c.hex, brandPrimary) >= ACCENT_GAP)?.hex ?? null) : null;
  const by = (k: ColorKind) => all.filter((c) => (c.kinds[k] ?? 0) > 0).sort((a, b) => (b.kinds[k] ?? 0) - (a.kinds[k] ?? 0));
  const surface = by("bg").find((c) => isNeutral(c.hex))?.hex ?? by("bg")[0]?.hex ?? "#ffffff";
  const texts = by("text").filter((c) => contrast(c.hex, surface) >= TEXT_CONTRAST);
  const ink = texts.find((c) => quiet(c.hex))?.hex ?? texts[0]?.hex ?? (lightness(surface) > MID_LIGHT ? "#111111" : "#f5f5f5");
  const muted = texts.find((c) => c.hex !== ink && quiet(c.hex) && contrast(c.hex, surface) < contrast(ink, surface))?.hex ?? null;
  const hairline = by("border").find((c) => c.hex !== ink && contrast(c.hex, surface) < HAIRLINE_CONTRAST)?.hex ?? null;
  const found: [ColorRole, string | null][] = [
    ["primary", brandPrimary ?? ink],
    ["accent", accent],
    ["ink", ink],
    ["muted", muted],
    ["surface", surface],
    ["hairline", hairline],
  ];
  return found.flatMap(([role, hex]) => (hex ? [{ role, hex }] : []));
}

// A CSS generic family or keyword, never a brand font. Matches "sans-serif", "ui-rounded", "inherit"; rejects "Inter".
// https://regex101.com/?regex=%5E(serif%7Csans-serif%7Cmonospace%7Csystem-ui%7C-apple-system%7Cui-%5Ba-z-%5D%2B%7Cinherit%7Cinitial)%24&testString=sans-serif
const GENERIC = /^(serif|sans-serif|monospace|system-ui|-apple-system|ui-[a-z-]+|inherit|initial)$/i;
// A plain family name we can pass on safely. Matches "Inter Variable"; rejects "Inter;}body{" and names over 80 characters.
// https://regex101.com/?regex=%5E%5BA-Za-z0-9%20_-%5D%7B1%2C80%7D%24&testString=Inter%20Variable
const SAFE_FAMILY = /^[A-Za-z0-9 _-]{1,80}$/;
// Quotes at either end of a family. Matches the quotes in "\"Inter\"" and "'Lora'"; leaves Inter alone.
// https://regex101.com/?regex=%5E%5B%22'%5D%7C%5B%22'%5D%24&testString=%22Inter%22
const END_QUOTES = /^["']|["']$/g;

/** One family name, quotes and fallbacks taken off: `"Inter Variable", sans-serif` → `Inter Variable`. */
export function firstFamily(stack: string): string | null {
  const f = stack.split(",")[0]?.trim().replace(END_QUOTES, "").trim();
  if (!f || GENERIC.test(f)) return null;
  return SAFE_FAMILY.test(f) ? f : null;
}

/** The family most used for each kind of text, from what the page really draws. */
export function brandFonts(uses: FontUse[]): BrandFonts {
  const top = (k: FontKind) => {
    const totals = uses
      .filter((u) => u.kind === k && u.weight > 0)
      .reduce((m, u) => {
        const f = firstFamily(u.family);
        return f ? m.set(f, (m.get(f) ?? 0) + u.weight) : m;
      }, new Map<string, number>());
    return [...totals.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  };
  return { heading: top("heading"), body: top("body"), mono: top("mono") };
}

// A family name that looks like a serif face. Matches "Playfair Display", "Georgia"; rejects "Inter" (and "Source Sans" via the sans check).
// https://regex101.com/?regex=serif%7Cgaramond%7Cgeorgia%7Ctimes%7Cplayfair&testString=Playfair%20Display
const SERIF_NAME = /serif|garamond|georgia|times|playfair|merriweather|lora|baskerville|caslon|didot|bodoni|tiempos|freight|canela/i;
// "Sans" anywhere in the name. Matches "Source Sans 3", "PT Sans Serif"; rejects "Lora".
// https://regex101.com/?regex=sans&flags=i&testString=Source%20Sans%203
const SANS_NAME = /sans/i;

/** A web-safe fallback for a family: a serif for serif-looking names, else the system sans. */
export function fallbackFor(family: string | null, kind: FontKind): string {
  if (kind === "mono") return "ui-monospace, Menlo, Consolas, monospace";
  if (family && SERIF_NAME.test(family) && !SANS_NAME.test(family)) return "Georgia, 'Times New Roman', serif";
  return "-apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
}
