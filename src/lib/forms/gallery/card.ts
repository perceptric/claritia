// A template's card in every gallery (docs/form-templates.md, Cards): the Form Studio's picker, Forms › Templates and
// the website draw this same picture. It's the form itself, small: its title, first questions and button, wearing the
// very rules its form wears (cardLook.ts), so a style is written once and a card always matches the form it opens. One
// answer is picked, since how a pick looks is half of a style. One drawing holds both versions, since the first page of
// a multi-page form is the start of the one-page form: `data-pages` on the card, or on anything around it, picks which
// one shows. Browser and server.

import { templateTheme } from "./catalog.ts";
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

/** The answer part of a question, as its form draws it. */
function answer(f: FormField): string {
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
      return `<span class="fc-choices">${(f.options ?? []).slice(0, CARD_CHOICES).map((o, i) => `<span class="fc-rank"><b>${i + 1}</b><span>${esc(o)}</span></span>`).join("")}</span>`;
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
  if (f.kind === "name" && f.map === "name") return `<span class="fc-q fc-half${cls}"><span class="fc-label">First name${star}</span>${box()}</span><span class="fc-q fc-half${cls}"><span class="fc-label">Last name</span>${box()}</span>`;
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
  const shown = all.slice(0, CARD_QUESTIONS);
  // A heading whose questions didn't fit says nothing on its own.
  while (shown.at(-1)?.title) shown.pop();
  const qs = shown.map((f, i) => question(f, i < upTo ? "" : " fc-o"));
  return (
    `<span class="fc" data-s="${themeById(style).id}" aria-hidden="true"><span class="fc-in">` +
    `<span class="fc-bar fc-m" style="--n:${n}"><i></i></span>` +
    `<span class="fc-head"><span class="fc-h fc-h1">${esc(t.schema.title)}</span></span>` +
    `<span class="fc-h fc-name fc-m"><span>${esc(first.title ?? "")}</span><span>1 / ${n}</span></span>` +
    `<span class="fc-qs">${qs.join("")}</span>` +
    `<span class="fc-nav"><span class="fc-btn"><span class="fc-o">${esc(t.schema.submit)}</span><span class="fc-m">Next</span></span></span>` +
    `</span></span>`
  );
}

// The styles ---------------------------------------------------------------------------------------------------------
