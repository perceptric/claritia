// A template's card in every gallery (docs/form-templates.md, Cards): the Form Studio's picker, Forms › Templates and
// the website draw this same picture. It's the form itself, small: its title, first questions and button, wearing the
// very rules its form wears (cardLook.ts), so a style is written once and a card always matches the form it opens. One
// answer is picked, since how a pick looks is half of a style. One drawing holds both versions, since the first page of
// a multi-page form is the start of the one-page form: `data-pages` on the card, or on anything around it, picks which
// one shows. Browser and server.

import { face, THUMB } from "../faces.ts";
import { calcText } from "../formula.ts";
import { checkForm, withCalcs, type Form } from "../schema.ts";
import { templateTheme } from "./catalog.ts";
import { templateForm } from "./convert.ts";
import { kindOf } from "./kinds.ts";
import { pageCount, withPages } from "./pages.ts";
import { themeById } from "./themes.ts";
import type { FormField, FormTemplate } from "./types.ts";

export { CARD_FONTS, cardCss } from "./cardLook.ts";

/** How many questions a card draws, at most. The card cuts the rest off at its edge, like a page that goes on. */
export const CARD_QUESTIONS = 5;
/** How many choices of one question it draws. */
const CARD_CHOICES = 4;

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const box = (words = "", cls = "") => `<span class="fc-field${cls}">${esc(words)}</span>`;
const pair = (a: string, b: string) => `<span class="fc-two">${a}${b}</span>`;
const MONEY: Record<string, string> = { USD: "$", EUR: "€", GBP: "£", CAD: "$", AUD: "$", NZD: "$" };
/** Where a slider starts: the middle, on one of its steps. */
const middle = (f: FormField) => {
  const { min = 0, max = 100, step = 1 } = f;
  return min + Math.round((max - min) / 2 / step) * step;
};
/** A number someone might type, for a form that prices it: round, and nearer the low end of a wide range. */
function typical(min = 1, max = 0, money = false): number {
  const lo = Math.max(money && !max ? 1000 : 1, min);
  const hi = max > lo ? max : lo * 10;
  const n = hi / lo > 8 ? Math.sqrt(lo * hi) : (lo + hi) / 2;
  const p = 10 ** Math.max(0, Math.floor(Math.log10(n)) - (n < 100 ? 1 : 0));
  return Math.min(hi, Math.max(lo, Math.round(n / p) * p));
}
/** Kinds whose card shows a price, so the numbers people type are filled in too. */
const PRICED = new Set(["order", "calculator"]);
/** What a card's totals add up: the questions in the sum, and each total's own words by its label. */
type Sums = { of: Set<string>; says: Map<string, string> };
const inSums = (t: FormTemplate): Set<string> =>
  new Set(t.schema.pages.flatMap((p) => p.fields).flatMap((f) => [...(f.formula ?? "").matchAll(/\{(\w+)\}/g)].map((m) => m[1]!)));
const amountOf = (f: FormField, n: number) => `${f.format === "money" ? "$" : ""}${n.toLocaleString("en-US")}${f.unit ? `${f.unit === "%" ? "" : " "}${f.unit}` : ""}`;
/** Which box of a time grid's row is picked, so the picks spread out. */
const PICKED = [1, 2, 0, 1, 2, 0, 2];

/** The answer part of a question, as its form draws it. */
function answer(f: FormField, kind: string, sums: Sums): string {
  // The first one picked.
  const choices = (xs: string[], mark = "") =>
    `<span class="fc-choices">${xs.slice(0, CARD_CHOICES).map((o, i) => `<span class="fc-choice${i ? "" : " on"}"><i class="${[mark, i ? "" : "on"].filter(Boolean).join(" ")}"></i><span>${esc(o)}</span></span>`).join("")}</span>`;
  switch (f.kind) {
    case "single":
      return choices(f.options ?? []);
    case "multi":
      return choices(f.options ?? [], "fc-sq");
    case "yes_no":
      return choices(f.options?.length === 2 ? f.options : ["Yes", "No"]);
    case "ranking":
      return `<span class="fc-choices">${(f.options ?? []).slice(0, CARD_CHOICES).map((o, i) => `<span class="fc-rank"><b>${i + 1}</b><span>${esc(o)}</span><span>↑</span><span>↓</span></span>`).join("")}</span>`;
    case "products":
      return `<span class="fc-items">${(f.options ?? []).slice(0, CARD_CHOICES).map((o, i) => `<span class="fc-item"><span>${esc(o)}<small>$${(f.prices?.[i] ?? 0).toLocaleString("en-US", { minimumFractionDigits: (f.prices?.[i] ?? 0) % 1 ? 2 : 0 })}</small></span><span class="fc-step"><span>−</span><b>${i < 2 ? 1 : 0}</b><span>+</span></span></span>`).join("")}</span>`;
    case "points": {
      // 100 points shared out, most to the first.
      const give = [40, 30, 20, 10];
      return `<span class="fc-items">${(f.options ?? []).slice(0, CARD_CHOICES).map((o, i) => `<span class="fc-item"><span>${esc(o)}</span><span class="fc-field fc-points">${give[i]}</span></span>`).join("")}</span>`;
    }
    case "amount":
      return `<span class="fc-amounts">${(f.prices ?? []).slice(0, 4).map((p, i) => `<span${i === 1 ? ' class="on"' : ""}>$${p.toLocaleString("en-US")}</span>`).join("")}</span>`;
    case "table": {
      const cols = (f.options ?? []).slice(0, 3);
      return `<span class="fc-table" style="--n:${cols.length}"><span></span>${cols.map((c) => `<span class="fc-th">${esc(c)}</span>`).join("")}${(f.rows ?? []).slice(0, 4).map((r) => `<span>${esc(r)}</span>${cols.map(() => "<i></i>").join("")}`).join("")}</span>`;
    }
    case "rows":
      return `<span class="fc-group">${(f.cols ?? []).slice(0, 4).map((c) => `<span><small>${esc(c.label)}</small>${box()}</span>`).join("")}</span><span class="fc-more">${esc(f.add ?? "Add a row")}</span>`;
    case "times": {
      const cols = (f.options ?? []).slice(0, 5);
      return `<span class="fc-times" style="--n:${cols.length}"><span></span>${cols.map((c) => `<span class="fc-th">${esc(c)}</span>`).join("")}${(f.rows ?? []).slice(0, 5).map((r, i) => `<span>${esc(r)}</span>${cols.map((_, j) => `<i${j === PICKED[i]! % cols.length ? ' class="on"' : ""}></i>`).join("")}`).join("")}</span>`;
    }
    case "slider":
      return `<span class="fc-line" style="--b:50%"><i></i></span><span class="fc-ends"><span>${esc(amountOf({ ...f, unit: undefined }, f.min ?? 0))}</span><span>${esc(amountOf({ ...f, unit: undefined }, f.max ?? 100))}</span></span>`;
    case "range":
      return `<span class="fc-line" style="--a:20%;--b:70%"><i class="fc-from"></i><i></i></span><span class="fc-ends"><span>${esc(amountOf(f, f.min ?? 0))}</span><span>${esc(amountOf(f, f.max ?? 100))}</span></span>`;
    case "smileys":
      return `<span class="fc-faces">${[0, 1, 2, 3, 4].map((i) => `<span${i === 3 ? ' class="on"' : ""}>${face(i)}</span>`).join("")}</span>`;
    case "thumbs":
      return `<span class="fc-faces"><span class="fc-down">${THUMB}</span><span class="on">${THUMB}</span></span>`;
    case "dropdown":
      return `<span class="fc-field fc-drop"><span>Choose one</span><i></i></span>`;
    case "rating": {
      const n = Math.min(f.max ?? 5, 10);
      return `<span class="fc-stars">${Array.from({ length: n }, (_, i) => `<i${i < n - 1 ? ' class="on"' : ""}>★</i>`).join("")}</span>`;
    }
    case "nps":
    case "scale": {
      const lo = f.kind === "nps" ? 0 : (f.min ?? 1);
      const hi = Math.min(f.kind === "nps" ? 10 : (f.max ?? 5), lo + 10);
      return `<span class="fc-nums">${Array.from({ length: hi - lo + 1 }, (_, i) => `<span${lo + i === hi - 1 ? ' class="on"' : ""}>${lo + i}</span>`).join("")}</span>`;
    }
    case "matrix": {
      const cols = (f.options ?? []).slice(0, 5);
      if (kind === "checklist")
        return `<span class="fc-marks" style="--n:${cols.length}">${(f.rows ?? []).slice(0, 4).map((r, i) => `<span class="fc-mark"><span>${esc(r)}</span>${cols.map((c, j) => `<b${j === (i === 2 ? 1 : 0) ? ` class="is-${j ? "bad" : "good"}"` : ""}>${esc(c)}</b>`).join("")}</span>`).join("")}</span>`;
      return `<span class="fc-grid">${(f.rows ?? []).slice(0, 4).map((r) => `<span class="fc-row"><span>${esc(r)}</span>${cols.map(() => "<i></i>").join("")}</span>`).join("")}</span>`;
    }
    case "long_text":
      return box(f.placeholder, " fc-tall");
    case "address":
      return box("Street") + pair(box("City"), box("Postal code"));
    case "date_range":
      return pair(box("From"), box("To"));
    case "file":
      return `<span class="fc-field"><span><b class="fc-add">Choose file</b>No file chosen</span></span>`;
    case "signature":
      return `<span class="fc-sign"></span>`;
    case "number":
    case "money":
      if (PRICED.has(kind) && (f.required || sums.of.has(f.key))) return box(`${f.kind === "money" ? "$" : ""}${typical(f.min, f.max, f.kind === "money").toLocaleString("en-US")}`, " fc-full");
      return box(f.placeholder);
    default:
      return box(f.placeholder);
  }
}

function question(f: FormField, cls: string, kind: string, n: number, sums: Sums): string {
  const at = `fc-q${f.half ? " fc-half" : ""}${cls}`;
  const star = f.required ? "<i>*</i>" : "";
  if (f.title) return `<span class="fc-h fc-h2 fc-q${cls}">${esc(f.label)}</span>`;
  if (f.kind === "terms") return `<span class="${at} fc-doc"><span class="fc-h">${esc(f.label)}</span>${(f.lines ?? []).slice(0, 4).map((x, i) => `<span class="fc-term"><b>${i + 1}.</b><span>${esc(x)}</span></span>`).join("")}</span>`;
  if (f.kind === "slider") return `<span class="${at}"><span class="fc-slide"><span class="fc-label">${esc(f.label)}${star}</span><b>${esc(amountOf(f, middle(f)))}</b></span>${answer(f, kind, sums)}</span>`;
  if (n) return `<span class="${at} fc-ask"><span class="fc-label" data-cl-n="${n}">${esc(f.label)}</span>${answer(f, kind, sums)}</span>`;
  if (f.kind === "statement") return `<span class="${at} fc-text">${esc([f.label, f.help].filter(Boolean).join(" "))}</span>`;
  if (f.kind === "agree") return `<span class="${at} fc-check"><i class="fc-sq"></i><span>${esc(f.label)}</span></span>`;
  if (f.kind === "calc" || f.kind === "payment") return `<span class="${at} fc-calc"><span>${esc(f.label)}</span><b>${esc(sums.says.get(f.label) ?? (f.kind === "calc" && f.format !== "money" ? "0" : `${MONEY[f.currency ?? "USD"] ?? ""}${f.amount ?? 0}`))}</b></span>`;
  if (f.kind === "name" && f.map === "name") return `<span class="fc-q fc-half${cls}"><span class="fc-label">First name${star}</span>${box()}</span><span class="fc-q fc-half${cls}"><span class="fc-label">Last name</span>${box()}</span>`;
  const side = kind === "ratings" && ((f.kind === "rating" && (f.max ?? 5) <= 5) || (f.kind === "scale" && (f.max ?? 5) <= 5) || f.kind === "smileys" || f.kind === "thumbs");
  return `<span class="${at}${side ? " fc-beside" : ""}"><span class="fc-label">${esc(f.label)}${star}</span>${answer(f, kind, sums)}</span>`;
}

/** The answers a card draws, as its form would hold them: the first choice, one each of two products, a likely number. */
function drawnAnswers(form: Form, sum: Set<string>): Record<string, unknown> {
  const a: Record<string, unknown> = {};
  for (const f of form.steps.flatMap((s) => s.fields)) {
    if (f.type === "choice" || f.type === "dropdown") a[f.id] = f.options?.[0]?.value ?? "";
    else if (f.type === "multi") a[f.id] = f.options?.[0] ? [f.options[0].value] : [];
    else if (f.type === "products") a[f.id] = Object.fromEntries((f.options ?? []).slice(0, 2).map((o) => [o.value, 1]));
    else if (f.type === "number" && f.slider) a[f.id] = middle({ min: f.valid?.min, max: f.valid?.max, step: f.valid?.step } as FormField);
    else if (f.type === "number" && f.ui === "amounts") a[f.id] = (f.amounts?.[1] ?? f.amounts?.[0] ?? 0);
    else if (f.type === "number" && (f.required || sum.has(f.key.replace(/^q\./, "")))) a[f.id] = typical(f.valid?.min, f.valid?.max, f.unit === "money");
  }
  return a;
}

/** What a form shows as its price, worked out from the answers its card draws ("$0" when they can't give one). */
function prices(t: FormTemplate, sum: Set<string>): { label: string; text: string; n: number }[] {
  const shows = t.schema.pages.flatMap((p) => p.fields).filter((f) => (f.kind === "calc" && f.visible !== false) || f.kind === "payment");
  if (!shows.length) return [];
  const checked = checkForm(templateForm(t));
  const form = "form" in checked ? checked.form : null;
  const answers = form ? drawnAnswers(form, sum) : {};
  const all = form ? form.steps.flatMap((s) => s.fields) : [];
  const vals = form ? withCalcs(form, answers) : {};
  const at = (key: string) => all.find((f) => f.key === `q.${key}`);
  const list = shows.map((f) => {
    const src = f.kind === "payment" ? (f.from ? at(f.from) : undefined) : at(f.key);
    const n = src ? vals[src.id] : f.amount;
    const plain = `${f.kind === "calc" && f.format !== "money" ? "" : (MONEY[f.currency ?? "USD"] ?? "")}${f.amount ?? 0}`;
    return { label: f.label, n: typeof n === "number" ? n : 0, text: typeof n === "number" && Number.isFinite(n) ? (src?.calc ? calcText(src.calc, n) : `$${n}`) : plain };
  });
  // A line the sample answers can't fill says nothing on a card; with none filled, the first shows as the empty form does.
  const full = list.filter((x) => x.n > 0);
  return full.length ? full : list.slice(0, 1);
}

/** The form's sentences, a gap for each answer. `first` are the questions of the multi-page form's first page. */
function sentence(t: FormTemplate, first: Set<string>): string {
  const by = new Map(t.schema.pages.flatMap((p) => p.fields).map((f) => [f.key, f]));
  const gap = (words: string) => `<span class="fc-gap">${esc(words)}</span>`;
  return `<span class="fc-say">${t.schema.say!.map((line) => {
    const refs = [...line.matchAll(/\{([a-z][a-z0-9_]*)\}/g)].map((m) => m[1]!);
    const words = line.split(/(\{[a-z][a-z0-9_]*\})/).map((p) => {
      const f = p[0] === "{" ? by.get(p.slice(1, -1)) : undefined;
      if (!f) return esc(p);
      return f.kind === "name" && f.map === "name" ? `${gap("first name")} ${gap("last name")}` : gap(f.placeholder || (f.kind === "date" ? "mm/dd/yyyy" : f.label.toLowerCase()));
    });
    return `<span class="fc-say-line${refs.some((r) => first.has(r)) ? "" : " fc-o"}">${words.join("")}</span>`;
  }).join("")}</span>`;
}

const drawn = (f: FormField) => f.kind !== "hidden" && !(f.kind === "calc" && f.visible === false);
const askable = (f: FormField) => drawn(f) && f.kind !== "statement";

/** A template's two page counts, as its card says them. */
export const cardPages = (t: FormTemplate): number => pageCount(withPages(t, "multi"));

/** The card's picture in a style (its own when none is picked). Hidden from screen readers: the card's name says it. */
export function cardHtml(t: FormTemplate, style: string = templateTheme(t)): string {
  const multi = withPages(t, "multi");
  const first = multi.schema.pages[0]!;
  const kind = kindOf(t);
  // A price sits over the questions, as on the form.
  // Amounts nobody has to give are filled in only when the price is nothing without them (a travel claim).
  let of = new Set<string>();
  let priced = PRICED.has(kind) || kind === "sliders" ? prices(t, of) : [];
  if (priced.length && !priced.some((x) => x.n > 0)) priced = prices(t, (of = inSums(t)));
  const top = PRICED.has(kind) ? priced.slice(0, 2) : [];
  // On a form of sliders the total sits among them, worked out from where they're drawn.
  const sums: Sums = { of, says: new Map(top.length ? [] : priced.filter((x) => x.n > 0).map((x) => [x.label, x.text])) };
  const said = new Set((t.schema.say ?? []).flatMap((x) => [...x.matchAll(/\{([a-z][a-z0-9_]*)\}/g)].map((m) => m[1]!)));
  const here = (f: FormField) => drawn(f) && !said.has(f.key) && !(top.length && (f.kind === "calc" || f.kind === "payment"));
  const all = withPages(t, "one").schema.pages[0]!.fields.filter(here);
  // How far the multi-page form's first page goes: its own questions, or one when it asks one at a time.
  const own = first.fields.filter(here);
  const upTo = multi.schema.one ? own.findIndex(askable) + 1 : own.length;
  const n = cardPages(t);
  const shown = all.slice(0, CARD_QUESTIONS);
  // A heading whose questions didn't fit says nothing on its own.
  while (shown.at(-1)?.title) shown.pop();
  let ask = 0;
  const qs = shown.map((f, i) => question(f, i < upTo ? "" : " fc-o", kind, kind === "quiz" && f.points?.length ? ++ask : 0, sums));
  return (
    `<span class="fc" data-s="${themeById(style).id}" aria-hidden="true"><span class="fc-in">` +
    `<span class="fc-bar fc-m" style="--n:${n}"><i></i></span>` +
    `<span class="fc-head"><span class="fc-h fc-h1">${esc(t.schema.title)}</span></span>` +
    `<span class="fc-h fc-name fc-m"><span>${esc(first.title ?? "")}</span><span>1 / ${n}</span></span>` +
    (top.length ? `<span class="fc-price">${top.map((p) => `<span><span>${esc(p.label)}</span><b>${esc(p.text)}</b></span>`).join("")}</span>` : "") +
    `<span class="fc-k fc-k-${kind}">${said.size ? sentence(t, new Set(first.fields.map((f) => f.key))) : ""}${qs.length ? `<span class="fc-qs">${qs.join("")}</span>` : ""}</span>` +
    `<span class="fc-nav"><span class="fc-btn"><span class="fc-o">${esc(t.schema.submit)}</span><span class="fc-m">Next</span></span></span>` +
    `</span></span>`
  );
}

// The styles ---------------------------------------------------------------------------------------------------------
