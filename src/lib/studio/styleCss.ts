// A form style (src/lib/forms/gallery/themes.ts) as a Form Studio stylesheet: the same --brand-* variables and classes a
// brand's own stylesheet has (src/lib/studio/prompts.ts BRAND_RULES), with the style's look on top (looks.ts). Made by
// code, never by Claude. The first line names the style, so the Studio knows it again. A form keeps the stylesheet it
// was saved with, so a style can be redrawn without changing a form already made (stylesBefore.ts).

import { FONTS, fontsUrl, isTheme, themeById, type Theme } from "../forms/gallery/themes.ts";
import { lookCss } from "./looks.ts";
import { styleColors } from "./styleColors.ts";
import { oldBehind, styleCssBefore } from "./stylesBefore.ts";

export { styleColors, styleCssBefore };

/** Where the style drawings were served; a stylesheet that links one is from when forms had something behind them. */
export const STYLE_ART = "https://tryclaritia.com/assets/form-art";

const MARK = /^\s*\/\* claritia-style: ([a-z]+) \*\//;

/** The style a stylesheet was made from, or null for a brand's own (or edited-away) stylesheet. */
export function styleOf(css: string | null | undefined): string | null {
  const m = MARK.exec(String(css ?? ""));
  return m && isTheme(m[1]) ? m[1]! : null;
}

/** The style's name as the Studio and the template sheet show it. */
export const styleName = (id: string) => `${themeById(id).name} style`;

/** A style's stylesheet, by its id (the template's own style when the id isn't one). */
export const styleCssById = (id: string | null | undefined) => styleCss(themeById(id));

/** The look of something made before the 36 styles that names its style and has no stylesheet: as it was then. */
export const styleCssThen = (id: string | null | undefined) => styleCssBefore(id ?? "") ?? styleCssById(id);

/**
 * A style's stylesheet saved with a form when styles still put something behind it (a page color, a pattern, a
 * drawing, a card), as the style was right after: plain. Known by the page color it was written with, so a color a team
 * chose stays, as do its Design changes (they're in the form's own CSS). Any other stylesheet comes back as it is.
 */
export function freshStyle(css: string): string {
  const id = styleOf(css);
  if (!id) return css;
  const page = /--brand-bg:\s*([^;}]+)/.exec(css)?.[1]?.trim().toLowerCase();
  return (page && oldBehind(id).includes(page)) || css.includes(STYLE_ART) ? styleCssThen(id) : css;
}

/** The rules every style shares, in the order a sheet has them. The look comes after. */
const SHARED = `
.page.page{font-family:var(--brand-font);color:var(--brand-text);background:var(--brand-bg);padding:clamp(24px,6cqi,48px) clamp(16px,5cqi,40px);font-size:15px;line-height:1.5;-webkit-font-smoothing:antialiased;container-type:inline-size;--clr-accent:var(--brand-primary);--clr-text:var(--brand-text);--clr-muted:var(--brand-muted);--clr-border:var(--brand-line);--clr-input-bg:var(--brand-field);--clr-bg:var(--brand-bg);--clr-radius:min(var(--brand-radius),14px);--clr-btn-bg:var(--brand-primary);--clr-btn-text:var(--brand-on-primary);--clr-btn-radius:min(var(--brand-btn-radius),14px);--clr-input-h:44px}
.page .form-card{position:relative;max-width:680px;gap:26px;padding:0;background:transparent;border:0;border-radius:0;box-shadow:none;box-sizing:border-box}
.page .logo{height:28px;width:auto;max-width:140px;object-fit:contain;object-position:left center}
.heading{font-family:var(--brand-head);font-weight:var(--brand-head-weight);font-style:var(--brand-head-style);letter-spacing:-.02em;line-height:1.12;color:var(--brand-text);margin:0;text-wrap:balance}
h1.heading{font-size:clamp(calc(var(--brand-h1)*.76),8cqi,var(--brand-h1))}
h2.heading{font-size:21px}
[data-cl-step]>h2.heading{font-family:var(--brand-font);font-size:12px;font-weight:600;font-style:normal;letter-spacing:.08em;text-transform:uppercase;color:var(--brand-muted)}
[data-cl-thanks] h2.heading{font-size:28px;line-height:1.15}
.thanks .text{max-width:460px}
.text{color:var(--brand-muted);font-size:15.5px;line-height:1.55;margin:0}
.page .help{font-size:13.5px;opacity:1}
.label{display:block;font-size:14.5px;font-weight:500;line-height:1.4;color:var(--brand-text);padding:0}
.q:has(>.field[required])>.label::after,.q:has([required])>legend.label::after{content:" *";color:var(--brand-faint);font-weight:400}
.page .fields{gap:22px 14px}
.field{box-sizing:border-box;width:100%;min-height:44px;padding:0 13px;border:var(--brand-bw) solid var(--brand-line);border-radius:var(--brand-radius);background:var(--brand-field);font:inherit;font-size:15px;color:var(--brand-text);outline:none;transition:border-color .15s,box-shadow .15s,background-color .15s}
textarea.field{min-height:108px;padding:11px 13px;line-height:1.5;resize:vertical;border-radius:min(var(--brand-radius),16px)}
.field::placeholder{color:var(--brand-faint);opacity:1}
.field:hover{border-color:var(--brand-hover)}
.field:focus{border-color:var(--brand-primary);box-shadow:0 0 0 1px var(--brand-primary)}
output.field{display:flex;align-items:center;font-weight:600}
.field[type=file]{height:auto;padding-block:6px;align-content:center;color:var(--brand-muted);cursor:pointer}
.field::file-selector-button{margin-inline-end:12px;padding:5px 12px;border:1px solid var(--brand-text);border-radius:min(var(--brand-btn-radius),8px);background:#fff;color:var(--brand-text);font:inherit;font-size:13.5px;font-weight:500;cursor:pointer}
.page .choices{display:grid;gap:8px}
.choice{position:relative;display:flex;align-items:center;gap:11px;min-height:44px;padding:8px 13px;box-sizing:border-box;border:var(--brand-bw) solid var(--brand-line);border-radius:var(--brand-radius);background:var(--brand-field);font-size:15px;line-height:1.4;color:var(--brand-text);cursor:pointer;transition:border-color .15s,background-color .15s,box-shadow .15s}
.choice:hover{border-color:var(--brand-hover)}
.choice:has(input:checked){border-color:var(--brand-primary);background:var(--brand-soft)}
.check{display:flex;align-items:flex-start;gap:11px;font-size:14.5px;line-height:1.45;color:var(--brand-text);cursor:pointer}
:is(.choice,.check,.gd) input{appearance:none;-webkit-appearance:none;display:grid;place-content:center;box-sizing:border-box;flex-shrink:0;width:18px;height:18px;margin:0;border:1.5px solid var(--brand-muted);border-radius:50%;background:#fff;cursor:pointer}
:where(.choice,.check,.gd) input{color:var(--brand-on-primary)}
:is(.choice,.check,.gd) input:where([type=checkbox]){border-radius:min(var(--brand-radius),5px)}
:is(.choice,.check,.gd) input::before{content:"";width:8px;height:8px;border-radius:50%;background:currentColor;opacity:0}
:is(.choice,.check) input:where([type=checkbox])::before{width:11px;height:11px;border-radius:0;clip-path:polygon(12% 46%,0 60%,38% 96%,100% 18%,87% 6%,37% 69%)}
:is(.choice,.check,.gd) input:checked{border-color:var(--brand-primary);background:var(--brand-primary)}
:is(.choice,.check,.gd) input:checked::before{opacity:1}
.gd input{margin-inline:auto}
.check input{margin-top:2px}
.rn span{border-radius:min(var(--brand-radius),10px);font-variant-numeric:tabular-nums}
.rs span{font-family:system-ui,sans-serif;color:color-mix(in srgb,var(--brand-faint) 55%,var(--brand-bg))}
.rs .on span{color:var(--brand-primary)}
@media (hover:hover){.rs:hover span{color:var(--brand-primary)}.rs label:hover~label span{color:color-mix(in srgb,var(--brand-faint) 55%,var(--brand-bg))}}
.rq{margin-inline-start:.25em;color:var(--brand-faint);font-weight:400}
.gd th,.gd td{padding:8px 5px;font-size:.94em}
.sg{border:1.5px dashed var(--brand-muted)}
.py{border:0;border-radius:min(var(--brand-radius),14px);background:var(--brand-soft);color:var(--brand-text)}
.btn,.btn-secondary{display:inline-flex;align-items:center;justify-content:center;gap:10px;min-height:46px;padding:0 24px;border:var(--brand-bw) solid var(--brand-primary);border-radius:var(--brand-btn-radius);font:inherit;font-size:15px;font-weight:600;line-height:1.2;cursor:pointer;transition:opacity .15s,transform .15s,box-shadow .15s}
.btn{background:var(--brand-primary);color:var(--brand-on-primary)}
.btn-secondary{border-width:min(var(--brand-bw),2px);border-color:var(--brand-line);background:transparent;color:var(--brand-text)}
.btn:hover,.btn-secondary:hover{opacity:.88}
.btn:active,.btn-secondary:active{transform:scale(.98)}
.page .nav{justify-content:flex-start;align-items:center;gap:10px}
.page .nav [data-cl-back]{margin-inline-end:0}
.page .bar{background:var(--brand-soft);border-radius:999px}
.page .bar i{background:var(--brand-primary)}
.card{padding:16px;border:1px solid var(--brand-line);border-radius:min(var(--brand-radius),12px);background:var(--brand-soft)}
.link{color:var(--brand-text);text-decoration:underline;text-underline-offset:3px}
.cl-calc,.cl-pay{padding:14px 16px;border:0;border-radius:min(var(--brand-radius),14px);background:var(--brand-soft)}`.trim();

/** What comes last: less motion for who asks, and the browser's own marks where colors are the visitor's. */
const LAST = `@media (prefers-reduced-motion:reduce){.field,.choice,.btn,.btn-secondary{transition:none}}
@media (forced-colors:active){:is(.choice,.check,.gd) input{appearance:auto;-webkit-appearance:auto}}`;

/** A style's variables: its colors as its forms wear them, readable at the source, its fonts and its measures. */
export function styleVars(t: Theme): Record<string, string> {
  const th = styleColors(t);
  return {
    "--brand-primary": th.accent,
    "--brand-on-primary": th.accentInk,
    "--brand-text": th.text,
    "--brand-muted": th.muted,
    "--brand-faint": th.faint,
    "--brand-bg": th.card,
    "--brand-surface": th.card,
    "--brand-field": th.field,
    "--brand-line": th.border,
    "--brand-hover": th.hover,
    "--brand-soft": th.soft,
    "--brand-focus": th.accent,
    ...Object.fromEntries((th.more ?? []).map((c, i) => [`--brand-${i + 2}`, c])),
    "--brand-font": FONTS[th.font].css,
    "--brand-head": FONTS[th.head].css,
    "--brand-head-weight": String(th.headWeight),
    "--brand-head-style": th.headItalic ? "italic" : "normal",
    "--brand-h1": `${th.h1}px`,
    "--brand-radius": `${th.radius}px`,
    "--brand-btn-radius": `${th.btnRadius}px`,
    "--brand-card-radius": "0px",
    "--brand-bw": `${th.bw}px`,
  };
}

/** The rules every style shares, for what draws styles under other class names (src/lib/forms/gallery/wear.ts). */
export const sharedRules = SHARED;
/** What every style's sheet ends with. */
export const lastRules = LAST;

/** A style's stylesheet. */
export function styleCss(t: Theme): string {
  const vars = Object.entries(styleVars(t)).map(([k, v]) => `${k}:${v}`).join(";");
  return [`/* claritia-style: ${t.id} */`, `@import url("${fontsUrl([t.font, t.head])}");`, `:root{${vars}}`, SHARED, lookCss(t.id), LAST].filter(Boolean).join("\n");
}
