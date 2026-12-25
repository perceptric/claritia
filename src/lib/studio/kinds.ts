// The twelve kinds of form on a page (docs/diverse-forms-plan.md Part 3): what each one's page holds beside its
// questions (Shape, made by src/lib/forms/gallery/convert.ts) and the layout rules it adds. A kind is a class on the
// form's card, k-quiz, so it stays with the page when the form gets another style. Colors, corners and fonts all come
// from the brand's variables, so every kind wears every style. Server and browser.

import type { TemplateKind } from "../forms/gallery/kinds.ts";

export type Shape = {
  kind: TemplateKind;
  /** The form's sentences, with a question's id where its answer goes: "Hi, I'm {t0}." */
  say?: string[];
  /** The text blocks that are an agreement, by id, and their titles. */
  terms?: Record<string, string>;
  /** The word after a slider's number, by id ("hours"). */
  units?: Record<string, string>;
  /** The thank-you's button ("Book a time"). Its link is the team's own, added in the Studio's Ending. */
  next?: string;
  /** A quiz's score: the calculation it's in, the most it can be and the words for each result, best first. */
  result?: { id: string; top: number; bands: { min: number; title: string; text: string }[] };
};

/** Two columns on a wide page: the questions, and what sits beside them (a price, or who's asking). */
const SIDE = `
.side{display:grid;gap:18px;align-content:start;min-width:0;box-sizing:border-box}
.price{position:sticky;top:0;z-index:3;gap:10px;margin-block-end:22px;padding:12px 16px;box-sizing:border-box;border:var(--brand-bw) solid var(--brand-line);border-radius:min(var(--brand-radius),16px);background:linear-gradient(var(--brand-soft),var(--brand-soft)),var(--brand-bg)}
.price:has(>:nth-child(3)){position:static}
.page .form-card .price .q,.page .form-card .price .fl{display:flex;flex-flow:row wrap;align-items:baseline;justify-content:space-between;gap:2px 12px}
.price .q>[data-cl-field]{flex:1;min-width:0}
.page .form-card .price.price :is(.q,.fl){margin:0;padding:0;border:0;border-radius:0;background:none;box-shadow:none;counter-increment:none}
.page .form-card .price.price .label{position:static;float:none;grid-column:auto;width:auto;margin:0;padding:0;border:0;background:none;transform:none;font-size:13.5px;text-align:start;color:var(--brand-text)}
.page .form-card .price.price .label::before{content:none}
.page .form-card .price.price :is(.q,.fl)>*{grid-column:auto;margin:0}
.page .price output.field{-webkit-mask:none;mask:none;display:block;width:auto;min-height:0;padding:0;border:0;border-radius:0;background:none;box-shadow:none;text-align:start;font-family:var(--brand-head);font-weight:var(--brand-head-weight);font-size:24px;line-height:1.2;font-variant-numeric:tabular-nums;color:var(--brand-text)}
.page .price .py{flex:1;flex-wrap:wrap;gap:2px 12px;padding:0;background:none;border:0;font-size:13.5px}
.page .price .py b{font-family:var(--brand-head);font-weight:var(--brand-head-weight);font-size:24px;line-height:1.2}
.beside form .q{scroll-margin-top:96px}
@container (min-width:760px){
.page .form-card.beside{max-width:960px}
.beside form{display:grid;grid-template-columns:minmax(0,1fr) 288px;column-gap:48px;align-items:start}
.beside form>*{grid-column:1;min-width:0}
.beside form>.side{grid-column:2;grid-row:1/span 60}
.beside form>.price{position:sticky;top:24px;margin:0;gap:18px;padding:22px 24px}
.page .form-card .price .q,.page .form-card .price .fl,.page .price .py{display:grid;grid-template-columns:minmax(0,1fr);gap:4px}
.page .price output.field,.page .price .py b{font-size:36px}
.page .form-card .price.price>.q~.q{padding-top:16px;border-top:1px solid var(--brand-line)}
.who{padding-inline-start:36px;border-inline-start:1px solid var(--brand-line)}
.beside .who .half{grid-column:1/-1}
}
@container (max-width:759px){.who:not(:first-child),.who+.fields{margin-block-start:22px}}`;

const KIND_CSS: Record<TemplateKind, string> = {
  classic: SIDE,
  calculator: SIDE,
  order: `${SIDE}
.k-order:has(.price) .xq+.xm{display:none}`,
  sentence: `
.say{display:grid;gap:14px;font-size:clamp(20px,4.6cqi,27px);line-height:1.5;color:var(--brand-text)}
.say .line{line-height:2.2}
form>.say+.fields{margin-block-start:26px}
.say .tight{display:inline;white-space:nowrap}
.say .q{white-space:normal;display:inline-flex;vertical-align:baseline;max-width:100%;margin:0 1px 0 2px;gap:0}
.say .tight>.q{max-width:calc(100% - .5em)}
.page .say.say .label,.say .help,.say .fl>.label{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.page .say.say :is(.q,.fl){padding:0;border:0;background:none;box-shadow:none}
.page .say.say .field{width:var(--w,9em);max-width:100%;min-height:44px;margin:0;padding:0 6px;border:0;border-bottom:2px solid color-mix(in srgb,var(--brand-primary) 70%,var(--brand-text));border-radius:0;background:transparent;box-shadow:none;font-family:inherit;font-size:inherit;font-weight:600;text-align:start;color:var(--brand-text)}
.page .say.say .field:focus{background:var(--brand-soft)}
.page .say.say .cl-pick{display:inline-flex;white-space:nowrap}
.say .error{font-size:13.5px;line-height:1.3}
@supports (field-sizing:content){.page .say.say input.field:not([type=date],[type=time]){field-sizing:content;width:auto;min-width:var(--w,6em)}}`,
  tap: `
.page .k-tap .choices{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(148px,calc(50% - 6px)),1fr));gap:12px}
.page .k-tap .choice{width:auto;min-height:104px;flex-direction:column;align-items:flex-start;justify-content:flex-end;gap:10px;padding:15px 16px;font-size:17px;font-weight:600;line-height:1.25;text-align:start;overflow-wrap:anywhere}
.page .k-tap .choice input:not([style]){margin-block-end:auto}`,
  ratings: `
.page .k-ratings .fields:has(>.row){row-gap:0}
.k-ratings .fields:has(>.row)>*{padding-block:16px}
.k-ratings .fields>*+.row,.k-ratings .fields>.row+*:not(fieldset){border-top:1px solid var(--brand-line)}
.page .k-ratings .fields>.row+fieldset{margin-top:14px}
.k-ratings .row{display:grid;grid-template-columns:minmax(0,1fr);gap:8px 24px;align-items:center}
.k-ratings .row>[data-cl-field],.k-ratings .row .fl{display:contents}
.k-ratings .row .error,.k-ratings .row .help{grid-column:1/-1}
@container (min-width:520px){.k-ratings .row{grid-template-columns:minmax(0,1fr) auto}}`,
  table: "",
  times: "",
  checklist: `
.page .k-checklist .gw{overflow:visible}
.page .k-checklist .gd,.k-checklist .gd :is(thead,tbody){display:block}
.page .k-checklist .gd tr:not(:has(input)){display:none}
.page .k-checklist .gd tr{display:grid;grid-template-columns:repeat(var(--n,3),minmax(0,1fr));gap:8px 6px;align-items:center;padding:14px 0;border-top:1px solid var(--brand-line)}
.page .k-checklist .gd :is(th,td){display:block;padding:0;border:0;background:none;text-align:start}
.page .k-checklist .gd th{grid-column:1/-1;font-size:15px;font-weight:500;color:var(--brand-text)}
.page .k-checklist .gd input{position:static;opacity:1;box-sizing:border-box;width:100%;padding:0 4px;height:44px;border:var(--brand-bw) solid var(--brand-line);border-radius:min(var(--brand-radius),12px);background:var(--brand-field);color:var(--brand-text);font:inherit;font-size:14px;font-weight:600}
.page .k-checklist .gd input::before{content:attr(data-l);width:auto;height:auto;border-radius:0;background:none;clip-path:none;opacity:1;color:inherit;text-align:center;line-height:1.15}
.page .k-checklist .gd input:checked{border-color:var(--brand-good,var(--brand-primary));background:var(--brand-good,var(--brand-primary));color:var(--brand-on-good,var(--brand-on-primary))}
.page .k-checklist .gd td:not(:first-of-type) input:checked{border-color:var(--brand-bad,var(--brand-text));background:var(--brand-bad,var(--brand-text));color:var(--brand-on-bad,var(--brand-bg))}
.page .k-checklist .gd td:nth-of-type(n+3) input:checked{border-color:var(--brand-muted);background:var(--brand-muted);color:var(--brand-bg)}
@container (min-width:560px){.page .k-checklist .gd tr{grid-template-columns:minmax(0,1fr) repeat(var(--n,3),minmax(84px,auto))}.page .k-checklist .gd th{grid-column:auto;padding-inline-end:14px}.page .k-checklist .gd input{padding:0 10px}}`,
  sign: `
.page .fields>.doc.doc{padding:clamp(18px,5cqi,32px)}
.doc{display:grid;gap:14px;border:var(--brand-bw) solid var(--brand-line);border-radius:min(var(--brand-radius),16px);background:var(--brand-soft)}
.page .doc .heading{font-size:20px;text-align:start}
.terms{display:grid;gap:12px;margin:0;padding:0;list-style:none;counter-reset:t;font-size:15px;line-height:1.6;color:var(--brand-text)}
.terms li{display:grid;grid-template-columns:1.9em minmax(0,1fr);counter-increment:t}
.terms li::before{content:counter(t) ".";font-weight:600;font-variant-numeric:tabular-nums}`,
  quiz: `
.page .k-quiz .ask>.label{display:grid;grid-template-columns:auto minmax(0,1fr);gap:10px;align-items:baseline;width:100%;margin-inline:0;font-size:18px;font-weight:600;line-height:1.35;text-align:start;letter-spacing:0;text-transform:none}
.page .k-quiz .ask>.label::before{content:attr(data-cl-n);box-sizing:border-box;min-width:1.75em;padding:.2em .35em;border-radius:min(var(--brand-radius),8px);background:var(--brand-primary);font:600 .85em/1.3 var(--brand-font);text-align:center;color:var(--brand-on-primary);font-variant-numeric:tabular-nums}
.page .k-quiz .ask>.label::after{display:none}
.page .k-quiz .choices{display:grid;grid-template-columns:minmax(0,1fr);gap:8px;counter-reset:l}
.page .k-quiz .choice.choice{flex-direction:row;width:auto;justify-content:flex-start;text-align:start;counter-increment:l}
.page .k-quiz .choice.choice::before,.page .k-quiz .choice.choice::after{content:none}
.page .k-quiz .ask .choice input{position:static;order:-1;margin:0;transform:none;clip-path:none;box-shadow:none;opacity:1;width:28px;height:28px;border:1.5px solid currentColor;border-radius:min(var(--brand-radius),8px);background:transparent;color:inherit}
.page .k-quiz .ask .choice input::before{content:counter(l,upper-alpha);width:auto;height:auto;border-radius:0;background:none;clip-path:none;transform:none;opacity:1;font:600 13px/1 var(--brand-font);color:inherit}
.score{display:grid;gap:4px;justify-items:center}
.page .score b{font-family:var(--brand-head);font-weight:var(--brand-head-weight);font-size:44px;line-height:1.05;color:var(--brand-text);font-variant-numeric:tabular-nums}
.band{display:grid;gap:8px;justify-items:center}`,
  sliders: "",
};

/** The layout rules a kind adds to its page, after the page's own. */
export const kindCss = (kind: TemplateKind): string => KIND_CSS[kind].trim();
/** Every kind's, each once, for the website's pages. */
export const allKindCss = (): string => [...new Set(Object.values(KIND_CSS).flatMap((c) => c.trim().split(/\n(?=[^}])/)))].filter(Boolean).join("\n");
