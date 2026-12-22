// The 18 form styles as they were before the 36 (docs/form-templates.md, Styles), kept as they were written. A form
// keeps the look it was saved with: its stylesheet is stored whole, so this is read only where a form names its style
// and no stylesheet: Studio chats from before the 36, forms from before the Studio made for a style's kit, and sheets
// saved when a style still had something behind the form (styleCss.ts freshStyle). Never offered, never changed.

import { FONTS, fontsUrl, type FontKey } from "../forms/gallery/themes.ts";
import { styleColors } from "./styleColors.ts";

type Before = {
  id: string;
  /** The page color it had once, before every style moved to white: it tells a sheet saved back then. */
  bg: string;
  font: FontKey;
  head: FontKey;
  headWeight: number;
  headItalic?: boolean;
  text: string;
  muted: string;
  faint: string;
  border: string;
  hover: string;
  field: string;
  soft: string;
  accent: string;
  accentInk: string;
  radius: number;
  btnRadius: number;
  bw: number;
  input: string;
  hard?: boolean;
  plain?: boolean;
};

const BEFORE: Before[] = [
  { id: "paper", bg: "#f4f4f2", font: "inter", head: "inter", headWeight: 600, text: "#0a0a0a", muted: "#5f5f5b", faint: "#a3a3a0", border: "#d4d4d0", hover: "#a8a8a4", field: "#ffffff", soft: "#f2f2f0", accent: "#0a0a0a", accentInk: "#ffffff", radius: 6, btnRadius: 6, bw: 1, input: "box" },
  { id: "midnight", bg: "#070b1a", font: "dm", head: "dm", headWeight: 700, text: "#0f1630", muted: "#535d83", faint: "#98a1c0", border: "#d2d8ea", hover: "#8c9bd0", field: "#ffffff", soft: "#e9effe", accent: "#3b6cf0", accentInk: "#ffffff", radius: 10, btnRadius: 10, bw: 1, input: "box" },
  { id: "coral", bg: "#ffe5da", font: "bricolage", head: "bricolage", headWeight: 800, text: "#2b1610", muted: "#7a5a4f", faint: "#b8998e", border: "#f0cfc3", hover: "#e2a693", field: "#fff8f5", soft: "#ffefe8", accent: "#ff5a36", accentInk: "#ffffff", radius: 12, btnRadius: 999, bw: 1, input: "box" },
  { id: "grove", bg: "#1f3a2e", font: "inter", head: "fraunces", headWeight: 600, text: "#1c2a21", muted: "#5d6b60", faint: "#9aa69c", border: "#d3dbd2", hover: "#8fa895", field: "#ffffff", soft: "#e9f1eb", accent: "#2f6b4f", accentInk: "#ffffff", radius: 8, btnRadius: 8, bw: 1, input: "box" },
  { id: "editorial", bg: "#f3eee4", font: "inter", head: "instrument", headWeight: 400, text: "#141210", muted: "#6b655c", faint: "#a39c90", border: "#c8c3ba", hover: "#141210", field: "transparent", soft: "#f3f0ea", accent: "#141210", accentInk: "#ffffff", radius: 0, btnRadius: 0, bw: 1, input: "line", headItalic: true, plain: true },
  { id: "terminal", bg: "#030504", font: "mono", head: "mono", headWeight: 600, text: "#0b1f12", muted: "#3f6a4b", faint: "#8dab97", border: "#bfd6c6", hover: "#0f8a3c", field: "#ffffff", soft: "#e4f7ea", accent: "#0f8a3c", accentInk: "#ffffff", radius: 0, btnRadius: 0, bw: 1, input: "box" },
  { id: "bubblegum", bg: "#ffd7ee", font: "nunito", head: "nunito", headWeight: 800, text: "#3a0b45", muted: "#7d5288", faint: "#b897c0", border: "#ecd0f2", hover: "#c58ed4", field: "#fdf6ff", soft: "#f6e8ff", accent: "#8b3dff", accentInk: "#ffffff", radius: 16, btnRadius: 999, bw: 1, input: "fill" },
  { id: "tide", bg: "#e1f1ff", font: "outfit", head: "outfit", headWeight: 700, text: "#0b2540", muted: "#4e6a86", faint: "#93a9bf", border: "#cfdeee", hover: "#86aedb", field: "#ffffff", soft: "#e8f3ff", accent: "#0a72ef", accentInk: "#ffffff", radius: 10, btnRadius: 10, bw: 1, input: "box" },
  { id: "poster", bg: "#ffdf3d", font: "space", head: "space", headWeight: 700, text: "#000000", muted: "#333333", faint: "#777777", border: "#000000", hover: "#000000", field: "#ffffff", soft: "#fff3a8", accent: "#000000", accentInk: "#ffdf3d", radius: 0, btnRadius: 0, bw: 2, input: "box", hard: true },
  { id: "gilded", bg: "#0c0b09", font: "inter", head: "playfair", headWeight: 600, text: "#1f1a10", muted: "#6a5f45", faint: "#aba183", border: "#ddd4bb", hover: "#b8922a", field: "#ffffff", soft: "#f8f2df", accent: "#b8922a", accentInk: "#14120e", radius: 2, btnRadius: 2, bw: 1, input: "box" },
  { id: "lilac", bg: "#efeaff", font: "dm", head: "dm", headWeight: 700, text: "#251c3d", muted: "#6b6188", faint: "#a59cc0", border: "#e2dbf5", hover: "#b9a8f0", field: "#f5f2ff", soft: "#efe9ff", accent: "#7c5cff", accentInk: "#ffffff", radius: 12, btnRadius: 12, bw: 1, input: "fill" },
  { id: "clay", bg: "#e7d4bd", font: "inter", head: "lora", headWeight: 600, text: "#3b2719", muted: "#7a6352", faint: "#b39f8e", border: "#e2d3c1", hover: "#c79f80", field: "#ffffff", soft: "#f3e8da", accent: "#c0582f", accentInk: "#ffffff", radius: 6, btnRadius: 6, bw: 1, input: "box" },
  { id: "studio", bg: "#ffffff", font: "space", head: "space", headWeight: 700, text: "#111111", muted: "#555555", faint: "#999999", border: "#d6d6d6", hover: "#111111", field: "#ffffff", soft: "#fff0e8", accent: "#ff4d00", accentInk: "#ffffff", radius: 4, btnRadius: 4, bw: 1, input: "box" },
  { id: "harbor", bg: "#eef3fb", font: "inter", head: "inter", headWeight: 700, text: "#0f1f3d", muted: "#4f5f7c", faint: "#94a1b8", border: "#d3dceb", hover: "#8ea6cf", field: "#ffffff", soft: "#e9f0fd", accent: "#1e4fd8", accentInk: "#ffffff", radius: 6, btnRadius: 6, bw: 1, input: "box" },
  { id: "mint", bg: "#d9f6ea", font: "outfit", head: "outfit", headWeight: 700, text: "#0b3326", muted: "#4b6d61", faint: "#94b3a8", border: "#cfe9de", hover: "#7cc9a8", field: "#f6fffb", soft: "#e4f8ef", accent: "#0c8c5e", accentInk: "#ffffff", radius: 999, btnRadius: 999, bw: 1, input: "box" },
  { id: "retro", bg: "#f6ead3", font: "inter", head: "bricolage", headWeight: 800, text: "#2d1b0e", muted: "#6d5442", faint: "#a99280", border: "#2d1b0e", hover: "#2d1b0e", field: "#ffffff", soft: "#fde3cf", accent: "#e4572e", accentInk: "#ffffff", radius: 10, btnRadius: 10, bw: 2, input: "box", hard: true },
  { id: "noir", bg: "#0e0e0e", font: "inter", head: "instrument", headWeight: 400, text: "#0e0e0e", muted: "#5f5f5f", faint: "#a0a0a0", border: "#cfcfcf", hover: "#0e0e0e", field: "transparent", soft: "#f1f1f1", accent: "#0e0e0e", accentInk: "#ffffff", radius: 0, btnRadius: 999, bw: 1, input: "line", plain: true },
  { id: "sunrise", bg: "#fff3d1", font: "nunito", head: "nunito", headWeight: 800, text: "#3a2700", muted: "#7b6431", faint: "#b8a477", border: "#f1e2bb", hover: "#e2b85a", field: "#fffcf2", soft: "#fff3cc", accent: "#e88a00", accentInk: "#ffffff", radius: 12, btnRadius: 12, bw: 1, input: "box" },
];
const BY_ID = new Map(BEFORE.map((x) => [x.id, x]));

/** The color behind the form each style's sheets had, by id: its page's, and its card's where that had one. */
const OLD_CARD: Record<string, string> = { midnight: "#0f1630", grove: "#f7f2e7", editorial: "#f3eee4", terminal: "#07100a", gilded: "#14120e", clay: "#fbf6ee", retro: "#fffaf0", noir: "#0e0e0e" };
export const oldBehind = (id: string): string[] => [BY_ID.get(id)?.bg, OLD_CARD[id], BY_ID.has(id) ? "transparent" : undefined].filter((c): c is string => !!c && c !== "#ffffff");

/** A style's stylesheet as it was before the 36, or null for a style that came with them. */
export function styleCssBefore(id: string): string | null {
  const t = BY_ID.get(id);
  if (!t) return null;
  const th = styleColors(t);
  const px = (n: number) => `${n}px`;
  const { hard, plain } = t;
  const rules = [
    `/* claritia-style: ${th.id} */`,
    `@import url("${fontsUrl([th.font, th.head])}");`,
    `:root{--brand-primary:${th.accent};--brand-on-primary:${th.accentInk};--brand-text:${th.text};--brand-muted:${th.muted};--brand-faint:${th.faint};--brand-bg:#ffffff;--brand-surface:#ffffff;--brand-field:${th.field};--brand-line:${th.border};--brand-hover:${th.hover};--brand-soft:${th.soft};--brand-focus:${th.accent};--brand-font:${FONTS[th.font].css};--brand-head:${FONTS[th.head].css};--brand-radius:${px(th.radius)};--brand-btn-radius:${px(th.btnRadius)};--brand-card-radius:0px;--brand-bw:${px(th.bw)}}`,
    // Only the form, on plain white: no page color, stage, pattern, drawing, card frame or shadow behind it.
    `.page.page{font-family:var(--brand-font);color:var(--brand-text);background:var(--brand-bg);padding:clamp(24px,6cqi,48px) clamp(16px,5cqi,40px);font-size:15px;line-height:1.5;-webkit-font-smoothing:antialiased;container-type:inline-size}`,
    `.page .form-card{position:relative;max-width:680px;gap:24px;padding:0;background:transparent;border:0;border-radius:0;box-shadow:none;box-sizing:border-box}`,
    `.page .logo{height:28px;width:auto;max-width:140px;object-fit:contain;object-position:left center}`,
    // Words.
    `.heading{font-family:var(--brand-head);font-weight:${th.headWeight};font-style:${th.headItalic ? "italic" : "normal"};letter-spacing:-.02em;line-height:1.12;color:var(--brand-text);margin:0}`,
    `h1.heading{font-size:${plain ? "clamp(34px,7cqi,46px);line-height:1.02" : "28px"}}h2.heading{font-size:20px}`,
    `[data-cl-step]>h2.heading{font-family:var(--brand-font);font-size:11.5px;font-weight:600;font-style:normal;letter-spacing:.08em;text-transform:uppercase;color:var(--brand-muted)}`,
    `[data-cl-thanks] h2.heading{font-size:26px;line-height:1.15}`,
    `.thanks .text{max-width:460px}`,
    `.text{color:var(--brand-muted);font-size:15px;line-height:1.55;margin:0}.page .help{font-size:13px;opacity:1}`,
    `.label{display:block;font-size:14px;font-weight:500;color:var(--brand-text);padding:0}`,
    `.q:has(>.field[required])>.label::after,.q:has([required])>legend.label::after{content:" *";color:var(--brand-faint)}`,
    `.page .fields{gap:20px 14px}`,
    // Fields.
    `.field{box-sizing:border-box;width:100%;min-height:42px;padding:0 12px;border:var(--brand-bw) solid var(--brand-line);border-radius:var(--brand-radius);background:var(--brand-field);font:inherit;font-size:14px;color:var(--brand-text);outline:none;transition:border-color .15s,box-shadow .15s}`,
    `textarea.field{min-height:104px;padding:10px 12px;line-height:1.55;resize:vertical;border-radius:min(var(--brand-radius),16px)}`,
    `.field::placeholder{color:var(--brand-faint)}.field:hover{border-color:var(--brand-hover)}.field:focus{border-color:var(--brand-primary);box-shadow:0 0 0 1px var(--brand-primary)}`,
    th.input === "fill" ? `.field{border-color:transparent}.field:hover{border-color:var(--brand-hover)}` : "",
    th.input === "line"
      ? `.field{padding-inline:0;border-width:0 0 var(--brand-bw);border-radius:0;background:transparent}.field:focus{box-shadow:0 1px 0 var(--brand-primary)}textarea.field{border-width:var(--brand-bw);padding-inline:12px}`
      : "",
    hard && th.input === "box" ? `.field{box-shadow:3px 3px 0 var(--brand-text)}.field:focus{box-shadow:3px 3px 0 var(--brand-primary)}` : "",
    // Choices.
    `.page .choices{display:grid;gap:8px}`,
    `.choice{position:relative;display:flex;align-items:center;gap:10px;min-height:42px;padding:8px 12px;box-sizing:border-box;border:var(--brand-bw) solid var(--brand-line);border-radius:var(--brand-radius);background:var(--brand-field);font-size:14px;color:var(--brand-text);cursor:pointer;transition:border-color .15s,background-color .15s}`,
    `.choice:hover{border-color:var(--brand-hover)}.choice:has(input:checked){border-color:var(--brand-primary);background:var(--brand-soft)}`,
    th.input === "fill" ? `.choice{border-color:transparent}` : "",
    th.input === "line" ? `.choice{border-radius:0}` : "",
    hard ? `.choice{box-shadow:3px 3px 0 var(--brand-text)}` : "",
    `.check{display:flex;align-items:flex-start;gap:10px;font-size:14px;color:var(--brand-text);cursor:pointer}`,
    `.choice input,.check input{flex-shrink:0;width:16px;height:16px;margin:0;accent-color:var(--brand-primary)}.check input{margin-top:2px}`,
    // Buttons.
    `.btn,.btn-secondary{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:0 22px;border:var(--brand-bw) solid var(--brand-primary);border-radius:var(--brand-btn-radius);font:inherit;font-size:14.5px;font-weight:600;cursor:pointer;transition:opacity .15s,transform .2s}`,
    `.btn{background:var(--brand-primary);color:var(--brand-on-primary)}.btn-secondary{border-color:var(--brand-line);background:transparent;color:var(--brand-text)}`,
    `.btn:hover,.btn-secondary:hover{opacity:.88}.btn:active,.btn-secondary:active{transform:scale(.97)}`,
    hard ? `.btn{box-shadow:3px 3px 0 var(--brand-text)}` : "",
    `.page .nav{justify-content:flex-start;gap:8px}.page .nav [data-cl-back]{margin-inline-end:0}`,
    // The rest: progress, cards, links, totals.
    `.page .bar{background:var(--brand-soft);border-radius:999px}.page .bar i{border-radius:999px;background:var(--brand-primary)}`,
    `.card{padding:16px;border:1px solid var(--brand-line);border-radius:min(var(--brand-radius),12px);background:var(--brand-soft)}`,
    `.link{color:var(--brand-text);text-decoration:underline;text-underline-offset:3px}`,
    `.cl-calc,.cl-pay{padding:14px 16px;border:var(--brand-bw) solid var(--brand-line);border-radius:min(var(--brand-radius),14px);background:var(--brand-soft)}`,
    `@media (prefers-reduced-motion:reduce){.field,.choice,.btn,.btn-secondary{transition:none}}`,
  ];
  return rules.filter(Boolean).join("\n");
}
