// How a form card looks: every style's rules (wear.ts) under the card's own class names, and a small sample form to show
// a style by. Apart from card.ts, which needs the whole catalog, so the Studio can show styles without loading it.

import { FONTS, THEMES } from "./themes.ts";
import { styleVarsCss, wearCss, type Wearer } from "./wear.ts";

/** A form's classes as a card's: their own names, so they never meet a page's .btn or .label. */
const CARD: Wearer = {
  prefix: "fc",
  drop: /:(hover|focus|active)|::(placeholder|file-selector-button)|\[(required|type=file|data-cl-(thanks|back))\]|\.page\.page|output|legend|\.(form-card|logo|help|thanks|cl-pick|btn-secondary)\b/,
  names: [
    [/\[data-cl-step\]>h2\.heading/g, ".fc-name.fc-h"],
    [/h1\.heading/g, ".fc-h.fc-h1"],
    [/h2\.heading/g, ".fc-h.fc-h2"],
    [/\.heading\b/g, ".fc-h"],
    [/^header\b/, ".fc-head"],
    [/textarea\.field\b/g, ".fc-field.fc-tall"],
    [/:has\(input:checked\)/g, ".on"],
    [/\binput:checked/g, "i.on"],
    [/\binput:where\(\[type=checkbox\]\)/g, "i:where(.fc-sq)"],
    [/\binput\b/g, "i"],
    [/\.rs \.on span/g, ".fc-stars i.on"],
    [/\.rs span/g, ".fc-stars i"],
    [/\.rn span/g, ".fc-nums span"],
    [/\.rt\b/g, ":is(.fc-stars,.fc-nums)"],
    [/\.gd\b/g, ".fc-grid"],
    [/\.sg\b/g, ".fc-sign"],
    [/\.cl-(calc|pay)\b/g, ".fc-calc"],
    [/\.page\b/g, ".fc-in"],
    [/\.fields\b/g, ".fc-qs"],
    [/\.(q|field|label|choices|choice|check|text|bar|nav|btn|half)\b/g, ".fc-$1"],
  ],
};

/** A form at about two thirds of its size, as a phone shows it. */
const BASE = `
.fc{display:block;flex:none;height:var(--fc-height,286px);overflow:hidden;background:var(--brand-bg);color:var(--brand-text);font-family:var(--brand-font);text-align:start;content-visibility:auto;contain-intrinsic-size:auto var(--fc-height,286px)}
.fc span,.fc i{box-sizing:border-box}
.fc-in{zoom:.65;display:flex;flex-direction:column;gap:19px;padding:26px 26px 30px;font-size:15px;line-height:1.5}
.fc-head,.fc-h{display:block;min-width:0;overflow-wrap:anywhere}
.fc-qs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
.fc-q{grid-column:1/-1;display:flex;flex-direction:column;gap:6px;min-width:0}
.fc-half{grid-column:auto}
.fc-two{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.fc-bar{display:block;flex:none;height:4px;overflow:hidden;mask:linear-gradient(90deg,#000 calc(100% - 6px),transparent 0) 0 0/calc((100% + 6px)/var(--n)) 100%}
.fc-bar i{display:block;height:100%;width:calc(100%/var(--n))}
.fc-nav{display:flex}`;

const AFTER = `
.fc .fc-h1{font-size:calc(13px + var(--brand-h1)*.42)}
.fc .fc-name{display:flex;justify-content:space-between;gap:12px;margin-bottom:-6px}
.fc-name span:last-child{flex:none;font-weight:400;letter-spacing:0}
.fc-label>i{margin-inline-start:4px;font-style:normal;font-weight:400;color:var(--brand-faint)}
.fc .fc-text{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:4;overflow:hidden}
.fc .fc-field{display:grid;align-content:center;color:var(--brand-faint);white-space:nowrap;overflow:hidden}
.fc .fc-tall{align-content:start;min-height:84px;white-space:normal}
.fc .fc-drop{grid-template-columns:minmax(0,1fr) auto;align-items:center}
.fc-drop i{width:8px;height:8px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:translateY(-2px) rotate(45deg)}
.fc-add{margin-inline-end:10px;padding:4px 10px;border:1px solid var(--brand-text);border-radius:min(var(--brand-btn-radius),8px);background:#fff;color:var(--brand-text);font-size:13px;font-weight:500}
.fc-choice i,.fc-check i,.fc-grid i{font-style:normal}
.fc-choice span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fc .fc-check{flex-direction:row}
.fc-check>span{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.fc .fc-stars{display:flex;gap:7px;font-size:25px;line-height:1}
.fc-stars i{font-style:normal}
.fc .fc-nums{display:flex;gap:4px}
.fc-nums span{flex:1;display:grid;place-content:center;min-width:0;height:38px;border:1px solid var(--brand-line);background:var(--brand-field);font-size:13px}
.fc-nums .on{border-color:var(--brand-primary);background:var(--brand-primary);color:var(--brand-on-primary)}
.fc-sign{display:block;height:84px}
.fc-rank{display:flex;gap:10px;padding:9px 12px;border:1px solid var(--brand-line);border-radius:min(var(--brand-radius),14px);line-height:1.4}
.fc-rank b{color:var(--brand-muted);font-weight:600}
.fc-grid{display:flex;flex-direction:column}
.fc-row{display:flex;align-items:center;gap:14px;padding:8px 0;border-bottom:1px solid var(--brand-line)}
.fc-row span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fc-row i{margin:0}
.fc .fc-calc{flex-direction:row;align-items:baseline;justify-content:space-between;gap:12px}
.fc-calc b{font-size:20px;font-weight:600}
.fc .fc-btn{max-width:100%}
[data-pages="multi"] .fc-o{display:none}
.fc-m:not([data-pages="multi"] *){display:none}`;

let made = "";
/** Every card's stylesheet: the rules all styles share once, then each style's look on the cards in it. */
export const cardCss = (): string => (made ||= [BASE.trim(), styleVarsCss(), wearCss(CARD).replace(/;?(?:transition|cursor|outline|resize):[^;}]*/g, ""), AFTER.trim()].join("\n"));

/** The fonts the cards use, for the page's font link. */
export const CARD_FONTS = [...new Set(THEMES.flatMap((t) => [t.font, t.head]))].filter((k) => FONTS[k]);

/** A small form in a style, to pick the style by: a title, a question to type in, one to pick from, and a button. */
export const styleSample = (id: string): string =>
  `<div class="fc fc-sample" data-s="${id}" aria-hidden="true"><span class="fc-in"><span class="fc-head"><span class="fc-h fc-h1">Say hello</span></span>` +
  `<span class="fc-qs"><span class="fc-q"><span class="fc-label">Name</span><span class="fc-field"></span></span>` +
  `<span class="fc-q"><span class="fc-label">Day</span><span class="fc-choices">${["Friday", "Saturday"].map((d, i) => `<span class="fc-choice${i ? "" : " on"}"><i${i ? "" : ' class="on"'}></i><span>${d}</span></span>`).join("")}</span></span></span>` +
  `<span class="fc-nav"><span class="fc-btn">Send</span></span></span></div>`;
