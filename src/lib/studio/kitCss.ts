// A brand kit as a Form Studio stylesheet. The Studio's own read of a brand (studio_css) is made the first time someone
// adds the brand there; until then, a form made in the brand wears what the quick read found (docs/brand-capture.md):
// its colors, fonts, corners and button, on the rules every style shares (styleCss.ts). Made by code, never by Claude.

import { mix, hasLook } from "../design/email/look.ts";
import { fontDef, fontUrl, tokenFonts } from "../design/fonts.ts";
import { cleanTokens, contrast, fixContrast, readableOn, type Tokens } from "../forms/brand.ts";
import { lastRules, sharedRules } from "./styleCss.ts";

export type KitStyle = { studio_css?: string | null; tokens?: unknown };

/** Below this, a button is too close to the page to be the brand's main color. */
const SEEN = 1.5;
const opaque = (c: string) => c.slice(0, 7);

/** The quick read's look as a stylesheet: every word readable on what it sits on. */
export function tokensStudioCss(raw: unknown): string {
  const t: Tokens = fixContrast(cleanTokens(raw).tokens).tokens;
  const bg = opaque(t.background);
  const primary = contrast(opaque(t.buttonBg), bg) >= SEEN ? opaque(t.buttonBg) : opaque(t.accent);
  const field = opaque(t.inputBg);
  const soft = mix(primary, bg, 0.07);
  const reads = (c: string) => [bg, field, soft].reduce((x, on) => readableOn(x, on), opaque(c));
  const text = reads(t.text);
  const vars: Record<string, string> = {
    "--brand-primary": primary,
    "--brand-on-primary": readableOn(opaque(t.buttonText), primary),
    "--brand-text": text,
    "--brand-muted": reads(t.muted),
    "--brand-faint": mix(t.muted, bg, 0.7),
    "--brand-bg": bg,
    "--brand-surface": bg,
    "--brand-field": field,
    "--brand-line": opaque(t.border),
    "--brand-hover": mix(text, opaque(t.border), 0.3),
    "--brand-soft": soft,
    "--brand-focus": primary,
    "--brand-good": primary,
    "--brand-on-good": readableOn(opaque(t.buttonText), primary),
    "--brand-bad": "#b3261e",
    "--brand-on-bad": "#ffffff",
    "--brand-font": t.font,
    "--brand-head": t.headingFont || t.font,
    "--brand-head-weight": "600",
    "--brand-head-style": "normal",
    "--brand-h1": "36px",
    "--brand-radius": `${t.radius}px`,
    "--brand-btn-radius": `${t.buttonRadius}px`,
    "--brand-card-radius": "0px",
    "--brand-bw": `${Math.max(1, t.borderWidth)}px`,
  };
  const known = tokenFonts(t).filter((f) => fontDef(f));
  const fonts = t.fontUrl || (known.length ? fontUrl(known) : "");
  return [
    ...(fonts ? [`@import url("${fonts}");`] : []),
    `:root{${Object.entries(vars).map(([k, v]) => `${k}:${v}`).join(";")}}`,
    sharedRules,
    `.btn{font-weight:${t.buttonWeight}${t.buttonCase === "uppercase" ? ";text-transform:uppercase;letter-spacing:.04em" : ""}}`,
    lastRules,
  ].join("\n");
}

/** The stylesheet a form wears in this brand: the Studio's own, else the quick read's, else "" (Claritia's plain one). */
export const kitCss = (kit: KitStyle | null | undefined): string => kit?.studio_css?.trim() || (hasLook(kit?.tokens) ? tokensStudioCss(kit!.tokens) : "");
