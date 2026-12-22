// How a form card looks: every style's rules (wear.ts) under the card's own class names, and a small sample form to show
// a style by. Apart from card.ts, which needs the whole catalog, so the Studio can show styles without loading it.

import { kindCss } from "../../studio/kinds.ts";
import { FONTS, THEMES } from "./themes.ts";
import { styleVarsCss, wearCss, wearRules, type Wearer } from "./wear.ts";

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
    [/\.k-(tap|quiz|ratings)\b/g, ".fc-k-$1"],
    [/\.ask\b/g, ".fc-ask"],
    [/\.row\b/g, ".fc-beside"],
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
.fc .fc-full{color:var(--brand-text)}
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
.fc-k{display:contents}
.fc-rank>span:nth-child(2){flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fc-rank>span:nth-child(n+3){color:var(--brand-muted)}
.fc-price{display:grid;gap:8px;padding:12px 16px;border:var(--brand-bw) solid var(--brand-line);border-radius:min(var(--brand-radius),16px);background:var(--brand-soft);color:var(--brand-text)}
.fc-price>span,.fc-slide{display:flex;align-items:baseline;justify-content:space-between;gap:14px;min-width:0}
.fc-price>span>span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13.5px}
.fc-price b,.fc-slide b{flex:none;font-family:var(--brand-head);font-weight:var(--brand-head-weight);font-size:23px;line-height:1.2;font-variant-numeric:tabular-nums}
.fc-slide b{font-size:20px}
.fc .fc-slide .fc-label{width:auto;text-align:start}
.fc-items{display:grid}
.fc-item{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:12px;padding:7px 0;border-top:1px solid var(--brand-line);font-weight:500;line-height:1.35}
.fc-item:first-child{border-top:0;padding-top:0}
.fc-item>span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fc-item small{display:block;font-size:14px;font-weight:400;color:var(--brand-muted)}
.fc-step{display:grid;grid-template-columns:repeat(3,36px);place-items:center;height:42px;border:var(--brand-bw) solid var(--brand-line);border-radius:min(var(--brand-radius),99px);background:var(--brand-field);font-size:17px;line-height:1}
.fc-step b{font-size:15px;font-weight:600}
.fc .fc-points{width:76px;min-height:40px;padding:0;text-align:center;font-weight:600;color:var(--brand-text)}
.fc-amounts{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
.fc-amounts>span{display:grid;place-content:center;height:46px;border:var(--brand-bw) solid var(--brand-line);border-radius:var(--brand-radius);background:var(--brand-field);font-weight:600}
.fc-amounts .on{border-color:var(--brand-primary);background:var(--brand-primary);color:var(--brand-on-primary)}
.fc-table,.fc-times{display:grid;grid-template-columns:minmax(0,1.35fr) repeat(var(--n),minmax(0,1fr));font-size:14px;line-height:1.3}
.fc-table{border:var(--brand-bw) solid var(--brand-line);border-radius:min(var(--brand-radius),14px);overflow:hidden}
.fc-table>*{display:flex;align-items:center;min-width:0;min-height:42px;padding:0 12px;border:0 solid var(--brand-line);border-top-width:1px;overflow:hidden;white-space:nowrap}
.fc-table>i{border-inline-start-width:1px;background:var(--brand-field)}
.fc-table>.fc-th,.fc-table>:first-child{min-height:36px;border-top-width:0;font-size:13px;color:var(--brand-muted)}
.fc-table>.fc-th{border-inline-start-width:1px}
.fc-times{gap:6px;align-items:center;grid-template-columns:minmax(0,1fr) repeat(var(--n),minmax(0,1fr))}
.fc-times>span{overflow:hidden;white-space:nowrap}
.fc-times .fc-th{text-align:center;font-size:12.5px;color:var(--brand-muted)}
.fc-times>i{display:grid;place-content:center;height:40px;border:var(--brand-bw) solid var(--brand-line);border-radius:min(var(--brand-radius),12px);background:var(--brand-field)}
.fc-times>.on{border-color:var(--brand-primary);background:var(--brand-primary);color:var(--brand-on-primary)}
.fc-times>.on::before{content:"";width:13px;height:13px;background:currentColor;clip-path:polygon(12% 46%,0 60%,38% 96%,100% 18%,87% 6%,37% 69%)}
.fc-group{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 12px}
.fc-group small{display:block;margin-bottom:4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13.5px;color:var(--brand-muted)}
.fc-more{align-self:flex-start;margin-top:4px;padding:9px 18px;border:var(--brand-bw) dashed var(--brand-muted);border-radius:var(--brand-btn-radius);font-size:14.5px;font-weight:600}
.fc-line{position:relative;display:block;height:26px;margin-top:4px}
.fc-line::before,.fc-line::after{content:"";position:absolute;top:10px;height:6px;border-radius:99px;inset-inline:0;background:var(--brand-line)}
.fc-line::after{inset-inline:var(--a,0%) calc(100% - var(--b));background:var(--brand-primary)}
.fc-line i{position:absolute;z-index:1;top:0;inset-inline-start:calc(var(--b) - 13px);width:26px;height:26px;border:3px solid var(--brand-bg);border-radius:min(calc(var(--brand-radius)*3),50%);background:var(--brand-primary);box-shadow:0 0 0 1.5px var(--brand-primary)}
.fc-line .fc-from{inset-inline-start:calc(var(--a) - 13px)}
.fc-ends{display:flex;justify-content:space-between;font-size:13px;color:var(--brand-muted)}
.fc-faces{display:flex;gap:6px}
.fc-faces>span{display:grid;place-content:center;width:46px;height:46px;border-radius:min(calc(var(--brand-radius)*3),50%);color:var(--brand-muted)}
.fc-faces .on{background:var(--brand-primary);color:var(--brand-on-primary)}
.fc-faces svg{display:block;width:34px;height:34px}
.fc-down svg{transform:rotate(180deg)}
.fc-marks{display:grid}
.fc-mark{display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));gap:7px 6px;padding:11px 0;border-top:1px solid var(--brand-line);font-weight:500}
.fc-mark>span{grid-column:1/-1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fc-mark>b{display:grid;place-content:center;height:40px;border:var(--brand-bw) solid var(--brand-line);border-radius:min(var(--brand-radius),12px);background:var(--brand-field);font-size:14px;font-weight:600}
.fc-mark .is-good{border-color:var(--brand-good);background:var(--brand-good);color:var(--brand-on-good)}
.fc-mark .is-bad{border-color:var(--brand-bad);background:var(--brand-bad);color:var(--brand-on-bad)}
.fc .fc-doc.fc-doc{gap:10px;padding:18px 20px;border:var(--brand-bw) solid var(--brand-line);border-radius:min(var(--brand-radius),16px);background:var(--brand-soft)}
.fc .fc-doc .fc-h{font-size:19px;text-align:start}
.fc-term{display:grid;grid-template-columns:1.8em minmax(0,1fr);font-size:14.5px;line-height:1.5}
.fc-term b{font-weight:600}
.fc-term>span{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden}
.fc-say{display:grid;gap:10px;font-size:21px;line-height:2;color:var(--brand-text)}
.fc-gap{padding:0 5px 2px;border-bottom:2px solid color-mix(in srgb,var(--brand-primary) 70%,var(--brand-text));font-weight:600;color:var(--brand-muted);white-space:nowrap}
.fc-in .fc-k-tap .fc-choice{min-height:88px}
.fc-in .fc-k-tap .fc-choice span{white-space:normal}
.fc-beside{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:14px;align-items:center}
[data-pages="multi"] .fc-o{display:none}
.fc-m:not([data-pages="multi"] *){display:none}`;

let made = "";
/** Every card's stylesheet: the rules all styles share once, then each style's look on the cards in it. */
export const cardCss = (): string => (made ||= [BASE.trim(), styleVarsCss(), [wearCss(CARD), ...(["tap", "quiz", "ratings"] as const).map((k) => wearRules(kindCss(k), CARD))].join("\n").replace(/;?(?:transition|cursor|outline|resize):[^;}]*/g, ""), AFTER.trim()].join("\n"));

/** The fonts the cards use, for the page's font link. */
export const CARD_FONTS = [...new Set(THEMES.flatMap((t) => [t.font, t.head]))].filter((k) => FONTS[k]);

/** A small form in a style, to pick the style by: a title, a question to type in, one to pick from, and a button. */
export const styleSample = (id: string): string =>
  `<div class="fc fc-sample" data-s="${id}" aria-hidden="true"><span class="fc-in"><span class="fc-head"><span class="fc-h fc-h1">Say hello</span></span>` +
  `<span class="fc-qs"><span class="fc-q"><span class="fc-label">Name</span><span class="fc-field"></span></span>` +
  `<span class="fc-q"><span class="fc-label">Day</span><span class="fc-choices">${["Friday", "Saturday"].map((d, i) => `<span class="fc-choice${i ? "" : " on"}"><i${i ? "" : ' class="on"'}></i><span>${d}</span></span>`).join("")}</span></span></span>` +
  `<span class="fc-nav"><span class="fc-btn">Send</span></span></span></div>`;
