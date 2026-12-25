// An email in one of the form styles (docs/b2b-workflows.md), so a workflow's emails match its form. The style's own
// fonts and colors are written into the email, in place of the brand's: it then looks the same on the canvas, in a
// test and in every send, and nothing about the brand changes. Every bit stays editable. Browser and server.

import { contrast, readableOn, type Tokens } from "../../forms/brand.ts";
import { FONTS, themeById } from "../../forms/gallery/themes.ts";
import { fontStack } from "../fonts.ts";
import { allVariables, EMPTY_SYSTEM, type EmailStyles } from "../model.ts";
import { readEmailDoc, type EmailDoc } from "./doc.ts";
import type { ListLook } from "./gallery/kit.ts";
import { emailTokens, washes } from "./look.ts";

/** How colorful a color is, 0 to 1: a gray is 0. */
const chroma = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return (Math.max(...c) - Math.min(...c)) / 255;
};
/** Small words on the style's tint are the hardest to read, so every accent is checked there. */
const READS = 4.5;
/** A color this strong on white keeps its look when it's darkened to READS; a weaker one would turn into another. */
const NEARLY = 3.5;

/** A form style as an email's look. */
export function styleTokens(styleId: string): Tokens {
  const t = themeById(styleId);
  // The accent for small words: the style's most colorful one that nearly reads, darkened the last bit; else its main one.
  const near = [t.accent, ...(t.more ?? [])].filter((c) => contrast(c, t.card) >= NEARLY).sort((a, b) => chroma(b) - chroma(a))[0] ?? t.accent;
  const accent = readableOn(near, t.soft, READS);
  return emailTokens({
    font: fontStack(FONTS[t.font].family),
    headingFont: fontStack(FONTS[t.head].family),
    text: t.text,
    muted: readableOn(t.muted, t.soft, READS),
    background: t.card,
    inputBg: t.field,
    border: t.border,
    accent,
    // Ember's orange under white words is a shade short, and a button in an email has small ones.
    buttonBg: readableOn(t.accent, t.accentInk, READS),
    buttonText: t.accentInk,
    buttonRadius: Math.min(t.btnRadius, 60),
    buttonWeight: 600,
    radius: t.radius,
  });
}

/** Lists drawn the way the style draws its answers. */
const CARDS = new Set(["orbit", "tandem", "dusk", "ember", "meadow", "orchid", "fieldnotes", "slate", "aurora", "kiln", "sundown", "sprint", "blossom", "lichen", "timbre", "linen", "amethyst", "daylight", "paperstack", "fern", "headliner"]);
const BOXES = new Set(["signal", "lagoon", "citron", "terrace", "cobalt", "ultraviolet", "graphite", "datasheet", "keystone", "halo", "cropmark", "canopy", "vault", "mosaic", "gridpoint", "voltage", "axis", "glacier", "iris", "strata", "compass"]);
export const listLookOf = (styleId: string | null): ListLook => (!styleId ? "line" : CARDS.has(styleId) ? "card" : BOXES.has(styleId) ? "box" : "line");

type Decls = Record<string, string>;

/** The email with a style's fonts and colors written into it. */
export function wearStyle(doc: EmailDoc, styleId: string): EmailDoc {
  const t = styleTokens(styleId);
  const theme = themeById(styleId);
  const w = washes(t);
  const vars = new Map<string, string>([
    ...allVariables(EMPTY_SYSTEM, t).map((v): [string, string] => [v.id, v.value]),
    ["tint", theme.soft],
    ["surface", w.surface],
    ["tint-dark", w.tintDark],
    ["accent-dark", w.accentDark],
    ["button-bg-dark", w.buttonBgDark],
    ["button-text-dark", w.buttonTextDark],
  ]);
  const plain = (v: string) => (v.startsWith("$") ? (vars.get(v.slice(1)) ?? v) : v);
  const styles: Record<string, EmailStyles> = {};
  for (const [el, parts] of Object.entries(doc.styles ?? {}))
    styles[el] = Object.fromEntries(
      Object.entries(parts).map(([part, rules]) => [part, Object.fromEntries(Object.entries(rules as Record<string, Decls>).map(([state, d]) => [state, Object.fromEntries(Object.entries(d).map(([k, v]) => [k, plain(v)]))]))]),
    ) as EmailStyles;
  /** What the brand's own styles would fill in, written out; what the email says already wins. */
  const under = (id: string, part: keyof EmailStyles, d: Decls) => {
    const el = (styles[id] ??= {});
    const rule = (el[part] ?? {}) as { base?: Decls };
    (el as Record<string, unknown>)[part] = { ...rule, base: { ...d, ...rule.base } };
  };
  const words: Decls = { "font-family": t.font, color: t.text };
  const heads: Decls = { "font-family": t.headingFont, color: t.text };
  // The line along the top takes the style's second color, when it has one.
  const second = theme.more?.[0];
  if (second) for (const el of Object.values(styles)) if ((el.section as { base?: Decls } | undefined)?.base?.["border-top-width"] === "6px") (el.section as { base: Decls }).base["border-top-color"] = second;
  const round = `${t.buttonRadius}px`;
  for (const b of doc.sections.flatMap((s) => s.columns.flatMap((c) => c.blocks))) {
    if (b.type === "heading") {
      under(b.id, "heading", heads);
      // Big titles take the style's own weight (a light one stays light); small ones stay firm enough to read.
      const base = (styles[b.id]!.heading as { base: Decls }).base;
      const size = parseFloat(base["font-size"] ?? "0");
      base["font-weight"] = String(size >= 30 ? theme.headWeight : Math.max(500, Math.min(theme.headWeight, 700)));
    } else if (b.type === "text") under(b.id, "text", words);
    // The team's name, where it has no logo.
    else if (b.type === "logo") under(b.id, "image", { "font-family": t.headingFont });
    else if (b.type === "footer") under(b.id, "footer", { "font-family": t.font, color: t.muted });
    else if (b.type === "button")
      under(b.id, "button", {
        "font-family": t.font,
        "background-color": t.buttonBg,
        color: t.buttonText,
        "border-top-left-radius": round,
        "border-top-right-radius": round,
        "border-bottom-left-radius": round,
        "border-bottom-right-radius": round,
      });
  }
  return readEmailDoc({ ...doc, styles }, { allowHtml: true });
}
