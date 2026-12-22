// A template's card in every gallery (docs/form-templates.md, Cards): the Form Studio's picker, Forms › Templates and
// the website draw this same picture. It's the form itself, small: its title, first questions and button, wearing the
// very rules its form wears (src/lib/studio/styleCss.ts styleRules), so a style is written once and a card always
// matches the form it opens. One drawing holds both versions, since the first page of a multi-page form is the start
// of the one-page form: `data-pages` on the card, or on anything around it, picks which one shows. Browser and server.

import { styleRules } from "../../studio/styleCss.ts";
import { templateTheme } from "./catalog.ts";
import { pageCount, withPages } from "./pages.ts";
import { FONTS, themeById, THEMES } from "./themes.ts";
import type { FormField, FormTemplate } from "./types.ts";

/** How many questions a card draws, at most. The card cuts the rest off at its edge, like a page that goes on. */
export const CARD_QUESTIONS = 5;
/** How many choices of one question it draws. */
const CARD_CHOICES = 4;

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const box = (words = "", cls = "") => `<span class="fc-field${cls}">${esc(words)}</span>`;
const pair = (a: string, b: string) => `<span class="fc-two">${a}${b}</span>`;
const MONEY: Record<string, string> = { USD: "$", EUR: "€", GBP: "£", CAD: "$", AUD: "$", NZD: "$" };

/** The answer part of a question, as its form draws it. */
function answer(f: FormField): string {
  const choices = (xs: string[], mark: string) =>
    `<span class="fc-choices">${xs.slice(0, CARD_CHOICES).map((o, i) => `<span class="fc-choice">${mark === "n" ? `<b>${i + 1}</b>` : `<i class="${mark}"></i>`}<span>${esc(o)}</span></span>`).join("")}</span>`;
  switch (f.kind) {
    case "single":
      return choices(f.options ?? [], "fc-dot");
    case "multi":
      return choices(f.options ?? [], "fc-sq");
    case "yes_no":
      return choices(f.options?.length === 2 ? f.options : ["Yes", "No"], "fc-dot");
    case "ranking":
      return choices(f.options ?? [], "n");
    case "dropdown":
      return `<span class="fc-field fc-drop"><span>Choose one</span><i></i></span>`;
    case "rating":
      return `<span class="fc-stars">${"★".repeat(Math.min(f.max ?? 5, 10))}</span>`;
    case "nps":
    case "scale": {
      const lo = f.kind === "nps" ? 0 : (f.min ?? 1);
      const hi = Math.min(f.kind === "nps" ? 10 : (f.max ?? 5), lo + 10);
      return `<span class="fc-nums">${Array.from({ length: hi - lo + 1 }, (_, i) => `<span class="fc-field">${lo + i}</span>`).join("")}</span>`;
    }
    case "matrix": {
      const cols = (f.options ?? []).slice(0, 5);
      return `<span class="fc-grid">${(f.rows ?? []).slice(0, 4).map((r) => `<span class="fc-row"><span>${esc(r)}</span>${cols.map(() => `<i class="fc-dot"></i>`).join("")}</span>`).join("")}</span>`;
    }
    case "long_text":
      return box(f.placeholder, " fc-tall");
    case "address":
      return box("Street") + pair(box("City"), box("Postal code"));
    case "date_range":
      return pair(box("From"), box("To"));
    case "file":
      return `<span class="fc-field fc-tall fc-file">Add a file</span>`;
    case "signature":
      return `<span class="fc-field fc-tall fc-sign">Sign here</span>`;
    default:
      return box(f.placeholder);
  }
}

function question(f: FormField, cls: string): string {
  const at = `fc-q${f.half ? " fc-half" : ""}${cls}`;
  const star = f.required ? "<i>*</i>" : "";
  if (f.title) return `<span class="fc-h fc-h2 fc-q${cls}">${esc(f.label)}</span>`;
  if (f.kind === "statement") return `<span class="${at} fc-text">${esc([f.label, f.help].filter(Boolean).join(" "))}</span>`;
  if (f.kind === "agree") return `<span class="${at} fc-check"><i class="fc-sq"></i><span>${esc(f.label)}</span></span>`;
  if (f.kind === "calc" || f.kind === "payment") return `<span class="${at} fc-calc"><span>${esc(f.label)}</span><b>${f.kind === "calc" && f.format !== "money" ? "0" : `${MONEY[f.currency ?? "USD"] ?? ""}${f.amount ?? 0}`}</b></span>`;
  if (f.kind === "name" && f.map === "name") return `<span class="${at} fc-two"><span class="fc-q"><span class="fc-label">First name${star}</span>${box()}</span><span class="fc-q"><span class="fc-label">Last name</span>${box()}</span></span>`;
  return `<span class="${at}"><span class="fc-label">${esc(f.label)}${star}</span>${answer(f)}</span>`;
}

const drawn = (f: FormField) => f.kind !== "hidden" && !(f.kind === "calc" && f.visible === false);
const askable = (f: FormField) => drawn(f) && f.kind !== "statement";

/** A template's two page counts, as its card says them. */
export const cardPages = (t: FormTemplate): number => pageCount(withPages(t, "multi"));

/** The card's picture in a style (its own when none is picked). Hidden from screen readers: the card's name says it. */
export function cardHtml(t: FormTemplate, style: string = templateTheme(t)): string {
  const multi = withPages(t, "multi");
  const first = multi.schema.pages[0]!;
  const all = withPages(t, "one").schema.pages[0]!.fields.filter(drawn);
  // How far the multi-page form's first page goes: its own questions, or one when it asks one at a time.
  const own = first.fields.filter(drawn);
  const upTo = multi.schema.one ? own.findIndex(askable) + 1 : own.length;
  const n = cardPages(t);
  const qs = all.slice(0, CARD_QUESTIONS).map((f, i) => question(f, i < upTo ? "" : " fc-o"));
  return (
    `<span class="fc" data-s="${themeById(style).id}" aria-hidden="true"><span class="fc-in">` +
    `<span class="fc-bar fc-m" style="--n:${n}"><i></i></span>` +
    `<span class="fc-h fc-h1">${esc(t.schema.title)}</span>` +
    `<span class="fc-h fc-name fc-m"><span>${esc(first.title ?? "")}</span><span>1 / ${n}</span></span>` +
    `<span class="fc-qs">${qs.join("")}</span>` +
    `<span class="fc-btn"><span class="fc-o">${esc(t.schema.submit)}</span><span class="fc-m">Next</span></span>` +
    `</span></span>`
  );
}

// The styles ---------------------------------------------------------------------------------------------------------

/** A form's classes as a card's: their own names, so they never meet a page's .btn or .label. */
const NAMES: [RegExp, string][] = [
  [/^:root$/, ".fc"],
  [/^\.heading$/, ".fc-h"],
  [/^h1\.heading$/, ".fc-h1"],
  [/^h2\.heading$/, ".fc-h2"],
  [/^\[data-cl-step\]>h2\.heading$/, ".fc-name"],
  [/^\.text$/, ".fc-text"],
  [/^\.label$/, ".fc-label"],
  [/^\.field$/, ".fc-field"],
  [/^textarea\.field$/, ".fc-tall"],
  [/^\.choice$/, ".fc-choice"],
  [/^\.(btn)$/, ".fc-btn"],
  [/^\.page \.bar$/, ".fc-bar"],
  [/^\.page \.bar i$/, ".fc-bar i"],
  [/^\.cl-calc$/, ".fc-calc"],
];
const nameOf = (sel: string) => NAMES.find(([re]) => re.test(sel))?.[1];

/** One of a form's rules as [card selector, body] pairs; what a card doesn't draw (hover, focus, the page) goes. */
function cardRules(rule: string): [string, string][] {
  if (/^\s*[@/]/.test(rule)) return [];
  const out: [string, string][] = [];
  for (const m of rule.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sels = m[1]!.split(",").map((x) => nameOf(x.trim())).filter((x): x is string => !!x);
    if (sels.length) out.push([sels.join(","), m[2]!.replace(/;?(transition|cursor|outline|resize):[^;]*/g, "").replace(/^;/, "")]);
  }
  return out;
}

/** A form at about two thirds of its size, as a phone shows it. */
const BASE = `
.fc{display:block;flex:none;height:var(--fc-height,286px);overflow:hidden;background:var(--brand-bg);color:var(--brand-text);font-family:var(--brand-font);text-align:start}
.fc span{box-sizing:border-box}
.fc-in{zoom:.65;display:flex;flex-direction:column;gap:17px;padding:26px 26px 0;font-size:15px;line-height:1.5}
.fc-h{display:block;overflow-wrap:anywhere;text-wrap:balance}
.fc-qs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px 12px}
.fc-q{grid-column:1/-1;display:flex;flex-direction:column;gap:6px;min-width:0}
.fc-half{grid-column:auto}
.fc-two{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.fc-two>.fc-q{grid-column:auto}
.fc .fc-label{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;line-height:1.4}
.fc-label>i{margin-inline-start:4px;font-style:normal;color:var(--brand-faint)}
.fc-text{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:4;overflow:hidden}
.fc-bar{display:block;flex:none;height:5px;overflow:hidden;mask:linear-gradient(90deg,#000 calc(100% - 6px),transparent 0) 0 0/calc((100% + 6px)/var(--n)) 100%}
.fc-bar i{display:block;height:100%;width:calc(100%/var(--n))}
.fc-name{display:flex;justify-content:space-between;gap:12px;margin-bottom:-6px}
.fc-name span:last-child{flex:none;font-weight:400;letter-spacing:0}`;

const AFTER = `
.fc .fc-field{display:flex;align-items:center;color:var(--brand-faint);white-space:nowrap;overflow:hidden}
.fc .fc-tall{align-items:flex-start;min-height:84px}
.fc .fc-drop{justify-content:space-between;color:var(--brand-muted)}
.fc-drop i{width:8px;height:8px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:translateY(-2px) rotate(45deg)}
.fc .fc-file{align-items:center;justify-content:center;border-style:dashed;min-height:64px;color:var(--brand-muted)}
.fc .fc-sign{align-items:flex-end;padding-bottom:10px}
.fc-choices{display:grid;gap:8px}
.fc-choice span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fc-choice b{color:var(--brand-primary);font-weight:600}
.fc-dot,.fc-sq{flex:none;display:inline-block;box-sizing:border-box;width:16px;height:16px;border:1.5px solid var(--brand-faint);border-radius:999px}
.fc-sq{border-radius:3px}
.fc .fc-check{flex-direction:row;align-items:flex-start;gap:10px;font-size:14px}
.fc-check>span{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.fc-check .fc-sq{margin-top:2px}
.fc-stars{color:var(--brand-primary);font-size:24px;line-height:1;letter-spacing:4px}
.fc-nums{display:flex;gap:4px}
.fc .fc-nums .fc-field{flex:1;justify-content:center;min-width:0;min-height:36px;padding:0;font-size:13px;color:var(--brand-text)}
.fc-grid{display:flex;flex-direction:column}
.fc-row{display:flex;align-items:center;gap:12px;padding:8px 0;border-bottom:1px solid var(--brand-line);font-size:14px}
.fc-row span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fc .fc-calc{flex-direction:row;align-items:baseline;justify-content:space-between;gap:12px;font-size:14px}
.fc-calc b{font-size:20px;font-weight:700}
.fc .fc-btn{align-self:flex-start;max-width:100%;margin-bottom:24px}
[data-pages="multi"] .fc-o{display:none}
.fc-m:not([data-pages="multi"] *){display:none}`;

let made = "";
/**
 * Every card's stylesheet. Each of a form's rules that a card draws, in its order; one that's the same in every style
 * is written once, and one that isn't is written once for the styles that share it.
 */
export function cardCss(): string {
  if (made) return made;
  const lists = THEMES.map((th) => ({ id: th.id, rules: styleRules(th) }));
  const out: string[] = [BASE.trim()];
  for (let i = 0; i < lists[0]!.rules.length; i++) {
    const same = new Map<string, string[]>();
    for (const l of lists) {
      const text = cardRules(l.rules[i]!).map(([sel, body]) => `${sel}{${body}}`).join("");
      if (text) same.set(text, [...(same.get(text) ?? []), l.id]);
    }
    for (const [text, ids] of same) {
      const who = ids.length === lists.length ? "" : ids.length === 1 ? `[data-s="${ids[0]}"]` : `:is(${ids.map((x) => `[data-s="${x}"]`).join(",")})`;
      out.push(text.replace(/([^{}]+)\{/g, (_, sels: string) => `${sels.split(",").map((s) => (s === ".fc" ? `.fc${who}` : `:where(.fc${who}) ${s}`)).join(",")}{`));
    }
  }
  // A card's title is a step smaller than its form's, so a long one fits.
  out.push(`.fc .fc-h1{font-size:22px;line-height:1.2}`, `:is(${THEMES.filter((t) => t.layout === "plain").map((t) => `.fc[data-s="${t.id}"]`).join(",")}) .fc-h1{font-size:30px;line-height:1.05}`);
  out.push(AFTER.trim());
  return (made = out.join("\n"));
}

/** The fonts the cards use, for the page's font link. */
export const CARD_FONTS = [...new Set(THEMES.flatMap((t) => [t.font, t.head]))].filter((k) => FONTS[k]);
