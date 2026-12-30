// An older form, or a gallery template, as a studio page (docs/forms-chat-plan.md Part 8, "Turn into HTML"). The
// form's questions become the page's inputs and Claritia blocks in the brand's classes (.heading, .text, .label,
// .field, .choice, .check, .btn, .btn-secondary, .card), each keeping its field id (data-cl-id), so past answers stay
// tied to their questions and formulas keep working. Show-if rules, page skips and paths become data-cl-show-if, the
// end becomes the thanks section and the page's after-send. What a page can't hold is listed in
// `lost`, in plain words, so nothing is dropped without a note. Plain functions: the server and the tests run them.

import type { Cond, Field, Form, Rule, Step } from "../forms/schema.ts";
import type { PageAfter } from "./page.ts";
import { kindCss, type Shape } from "./kinds.ts";
import { writeList } from "./page.ts";
import { AGE_IF } from "./showIf.ts";

export type Converted = { html: string; css: string; after: PageAfter; title: string; lost: string[] };

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** Contact fields a page saves to with data-cl-save (src/lib/studio/page.ts SAVE). */
const SAVE = new Set(["email", "first_name", "last_name", "name", "phone", "company", "title", "website", "country", "region"]);

// Conditions -------------------------------------------------------------------------------------------------------
// A show-if is clauses joined with "and" (binding first) and "or", with no brackets, so every condition is kept as an
// OR of ANDs. Null means "can't be said in a show-if": the part shows always, and `lost` says so.

type Dnf = string[][];
const MAX_TERMS = 24;
const quote = (v: string) => (v.includes("'") ? `"${v.replace(/"/g, "'")}"` : `'${v}'`);
const and = (a: Dnf | null, b: Dnf | null): Dnf | null => {
  if (!a || !b) return null;
  const out: Dnf = [];
  for (const x of a) for (const y of b) out.push([...x, ...y]);
  return out.length > MAX_TERMS ? null : out;
};
const or = (a: Dnf | null, b: Dnf | null): Dnf | null => (!a || !b ? null : a.length + b.length > MAX_TERMS ? null : [...a, ...b]);
const NEG: Record<string, string> = { "==": "!=", "!=": "==", ">": "<=", ">=": "<", "<": ">=", "<=": ">" };

function negClause(c: string): Dnf | null {
  let m = /^([\w-]+)\s+(filled|empty)$/i.exec(c);
  if (m) return [[`${m[1]} ${m[2]!.toLowerCase() === "filled" ? "empty" : "filled"}`]];
  m = /^([\w-]+)\s+in\s+\((.*)\)$/i.exec(c);
  if (m) {
    const vals = [...m[2]!.matchAll(/'([^']*)'|"([^"]*)"/g)].map((y) => y[1] ?? y[2] ?? "");
    return [vals.map((v) => `${m![1]} != ${quote(v)}`)];
  }
  m = AGE_IF.exec(c);
  if (m) return [[`${m[1]} age ${NEG[m[2]!]} ${m[3]}`]];
  m = /^([\w-]+)\s*(==|!=|>=|<=|>|<)\s*(.+)$/.exec(c);
  return m ? [[`${m[1]} ${NEG[m[2]!]} ${m[3]}`]] : null;
}
/** Not (A or B): not A and not B, each "not (x and y)" being "not x or not y". */
function not(a: Dnf | null): Dnf | null {
  if (!a) return null;
  let out: Dnf | null = [[]];
  for (const conj of a) {
    let alt: Dnf | null = [];
    for (const c of conj) alt = or(alt, negClause(c));
    out = and(out, alt);
    if (!out) return null;
  }
  return out;
}
const text = (d: Dnf | null) => (d && d.length && d.every((x) => x.length) ? d.map((x) => x.join(" and ")).join(" or ") : "");

function condDnf(c: Cond, name: (id: string) => string | undefined): Dnf | null {
  const n = name(c.field);
  if (!n) return null;
  const v = c.value ?? "";
  switch (c.op) {
    case "is":
      return [[`${n} == ${quote(v)}`]];
    case "is_not":
      return [[`${n} != ${quote(v)}`]];
    case "filled":
      return [[`${n} is answered`]];
    case "empty":
      return [[`${n} empty`]];
    case "gt":
      return [[`${n} > ${Number(v)}`]];
    case "gte":
      return [[`${n} >= ${Number(v)}`]];
    case "lt":
      return [[`${n} < ${Number(v)}`]];
    case "lte":
      return [[`${n} <= ${Number(v)}`]];
    case "between":
      return [[`${n} >= ${Number(v)}`, `${n} <= ${Number(c.value2 ?? v)}`]];
    case "age_under":
      return [[`${n} age < ${Number(v)}`]];
    case "age_from":
      return [[`${n} age >= ${Number(v)}`]];
    case "any_of":
      return c.values?.length ? [[`${n} in (${c.values.map(quote).join(", ")})`]] : null;
    case "none_of":
      return c.values?.length ? [c.values.map((x) => `${n} != ${quote(x)}`)] : null;
    default:
      // Text matching (contains, starts with) and dates (before, after, within days) have no show-if words.
      return null;
  }
}
function ruleDnf(r: Rule, name: (id: string) => string | undefined): Dnf | null {
  const base = condDnf(r.when, name);
  if (!r.group?.when.length) return base;
  const parts = r.group.when.map((c) => condDnf(c, name));
  const g = r.group.logic === "all" ? parts.reduce<Dnf | null>((acc, p) => and(acc, p), [[]]) : parts.reduce<Dnf | null>((acc, p) => or(acc, p), []);
  return and(base, g);
}

// Fields -----------------------------------------------------------------------------------------------------------

/** A page name for each field: words from its label, unique, so Tia and formulas read it plainly. */
function names(form: Form): Map<string, string> {
  const taken = new Set<string>();
  const out = new Map<string, string>();
  for (const f of form.steps.flatMap((s) => s.fields)) {
    if (f.key && SAVE.has(f.key) && !taken.has(f.key)) {
      taken.add(f.key);
      out.set(f.id, f.key);
      continue;
    }
    const base =
      (f.label ?? "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .split("_")
        .slice(0, 4)
        .join("_")
        .slice(0, 30) || f.id;
    let n = /^[a-z]/.test(base) ? base : `q_${base}`;
    for (let i = 2; taken.has(n); i++) n = `${base.slice(0, 27)}_${i}`;
    taken.add(n);
    out.set(f.id, n);
  }
  return out;
}

const listItems = (xs: { value: string; label: string }[] | undefined) => writeList((xs ?? []).map((o) => ({ value: o.value, label: o.label || o.value })));

function fieldHtml(f: Field, n: string, ifs: string, ctx: { name: (id: string) => string | undefined; lost: Set<string>; shape: Shape; asked: { n: number } }): string {
  const id = `q_${f.id}`;
  const show = ifs ? ` data-cl-show-if="${esc(ifs)}"` : "";
  const req = f.required ? " required" : "";
  // Each question keeps its id, and where its answer saves (on the submission, or a custom contact field), so past
  // answers line up with new ones.
  const cid = ` data-cl-id="${f.id}"${f.key && /^[qf]\./.test(f.key) ? ` data-cl-key="${f.key}"` : ""}`;
  const save = f.key && SAVE.has(f.key) && n === f.key ? ` data-cl-save="${f.key}"` : "";
  const help = f.help ? `<p class="text help">${esc(f.help)}</p>` : "";
  const err = `<p class="error" data-cl-error-for="${n}"></p>`;
  const ph = f.placeholder ? ` placeholder="${esc(f.placeholder)}"` : "";
  const label = `<label class="label" for="${id}">${esc(f.label)}</label>`;
  const block = (type: string, extra = "") => `<div class="q"${show}><div data-cl-field="${type}" data-cl-name="${n}" data-cl-label="${esc(f.label)}"${cid}${save}${f.required ? " data-cl-required" : ""}${extra} id="${id}"></div>${help}</div>`;
  const opts = f.options ?? [];
  const score = (o: { score?: number }) => (o.score !== undefined ? ` data-cl-score="${o.score}"` : "");
  if (f.prefill) ctx.lost.add(`${f.label}: no longer prefilled from the URL`);
  if (f.optionsBy) ctx.lost.add(`${f.label}: its list no longer follows an earlier answer`);
  switch (f.type) {
    case "heading":
      return `<h2 class="heading"${show}>${esc(f.content?.text)}</h2>`;
    case "paragraph":
      // An agreement: its title and its clauses, numbered, on a sheet of their own.
      if (ctx.shape.terms?.[f.id]) return `<div class="doc"${show}><h2 class="heading">${esc(ctx.shape.terms[f.id])}</h2><ol class="terms">${String(f.content?.text ?? "").split("\n").filter((x) => x.trim()).map((x) => `<li>${esc(x)}</li>`).join("")}</ol></div>`;
      return `<p class="text"${show}>${esc(f.content?.text)}</p>`;
    case "divider":
      return `<hr${show}>`;
    case "html": {
      const words = String(f.content?.html ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
      return words ? `<p class="text"${show}>${esc(words)}</p>` : "";
    }
    case "text":
    case "email":
    case "url":
    case "number": {
      if (f.type === "number" && f.slider) return sliderHtml(f, n, show, `${cid}${req}`, help, ctx.shape.units?.[f.id]);
      if (f.type === "number" && f.ui === "amounts") return block("amount", ` data-cl-amounts="${(f.amounts ?? []).join("|")}"`);
      const t = f.type === "text" ? "text" : f.type;
      const mm = f.type === "number" && f.valid ? `${(f.valid as { min?: number }).min !== undefined ? ` min="${(f.valid as { min?: number }).min}"` : ""}${(f.valid as { max?: number }).max !== undefined ? ` max="${(f.valid as { max?: number }).max}"` : ""}` : "";
      const work = f.type === "email" && f.check === "work_email" ? ` data-cl-check="work_email"` : "";
      return `<div class="q"${show}>${label}${help}<input class="field" id="${id}" name="${n}" type="${t}"${ph}${mm}${req}${cid}${save}${work}>${err}</div>`;
    }
    case "textarea":
      return `<div class="q"${show}>${label}${help}<textarea class="field" id="${id}" name="${n}" rows="4"${ph}${req}${cid}${save}${f.sort?.length ? ` data-cl-sort="${f.sort.join(" ")}"` : ""}></textarea>${err}</div>`;
    case "phone":
      return block("phone");
    case "date":
      return block(f.ui === "birth" ? "birth" : "date");
    case "time":
    case "daterange":
    case "address":
    case "signature":
    case "country":
      return block(f.type);
    case "rating": {
      const r = f.rating;
      const box = block("rating", ` data-cl-scale="${r?.scale ?? 5}" data-cl-style="${r?.style ?? "stars"}"${r?.zero ? " data-cl-zero" : ""}${r?.low ? ` data-cl-low="${esc(r.low)}"` : ""}${r?.high ? ` data-cl-high="${esc(r.high)}"` : ""}`);
      // Short ones sit beside their question, a row each.
      return ctx.shape.kind === "ratings" && (r?.scale ?? 5) <= 5 ? box.replace('class="q"', 'class="q row"') : box;
    }
    case "products":
      return block("products", ` data-cl-options="${esc(listItems(opts))}" data-cl-prices="${opts.map((o) => o.score ?? 0).join("|")}" data-cl-currency="${f.currency ?? "USD"}"`);
    case "table":
    case "slots":
      return block(f.type, ` data-cl-rows="${esc(listItems(f.grid?.rows))}" data-cl-cols="${esc(listItems(f.grid?.cols))}"`);
    case "sum":
      return block("sum", ` data-cl-options="${esc(listItems(opts))}" data-cl-total="${f.total ?? 100}"`);
    case "range":
      return block("range", ` data-cl-min="${f.valid?.min ?? 0}" data-cl-max="${f.valid?.max ?? 100}"${f.valid?.step ? ` data-cl-every="${f.valid.step}"` : ""}`);
    case "file":
      return block("file", ` data-cl-kinds="${(f.file?.kinds ?? ["pdf", "image", "office"]).join(" ")}" data-cl-max="${f.file?.maxMb ?? 10}"`);
    case "hidden": {
      const h = f.hidden ?? { from: "param" as const, name: n };
      return `<div data-cl-field="hidden" data-cl-name="${n}"${cid} data-cl-from="${h.from}"${h.name ? ` data-cl-param="${esc(h.name)}"` : ""}${h.value ? ` data-cl-value="${esc(h.value)}"` : ""}></div>`;
    }
    case "grid":
      return block("grid", ` data-cl-rows="${esc(listItems(f.grid?.rows))}" data-cl-cols="${esc(listItems(f.grid?.cols))}"`);
    case "ranking":
      return block("ranking", ` data-cl-options="${esc(listItems(opts))}"`);
    case "calc": {
      const formula = (f.calc?.formula ?? "").replace(/\{([a-z0-9]{1,24})\}/g, (m, x: string) => (ctx.name(x) ? `{${ctx.name(x)}}` : m));
      if (/\{@/.test(formula)) ctx.lost.add(`${f.label}: a setting it read is now a number in its formula`);
      const c = f.calc;
      return `<div class="q"${show}><div data-cl-field="calc" data-cl-name="${n}" data-cl-label="${esc(f.label)}"${cid} data-cl-formula="${esc(formula)}"${c?.format ? ` data-cl-format="${c.format}"` : ""}${c?.decimals !== undefined ? ` data-cl-decimals="${c.decimals}"` : ""}${c?.currency ? ` data-cl-currency="${c.currency}"` : ""}${c?.show === false ? " data-cl-hide" : ""} id="${id}"></div></div>`;
    }
    case "payment": {
      const p = f.pay;
      const from = p?.field ? ctx.name(p.field) : undefined;
      return `<div class="q"${show}><div data-cl-field="payment" data-cl-name="${n}" data-cl-label="${esc(f.label || "Total")}"${cid}${from ? ` data-cl-from="${from}"` : p?.amount ? ` data-cl-amount="${p.amount}"` : ""} data-cl-currency="${p?.currency ?? "USD"}" id="${id}"></div></div>`;
    }
    case "result": {
      const r = f.result;
      if (!r || r.kind === "email" || r.kind === "outcome") {
        if (r?.kind === "email") ctx.lost.add("Email my results: results are displayed on the page");
        return r?.kind === "outcome" ? `<div class="card"${show}><p class="text">${esc(f.label)}</p></div>` : "";
      }
      const of = (r.field ? [r.field] : (r.fields ?? [])).map((x) => ctx.name(x)).filter(Boolean).join(" ");
      return `<div class="q"${show}><div data-cl-field="result" data-cl-name="${n}" data-cl-label="${esc(f.label)}"${cid} data-cl-kind="${r.kind}" data-cl-of="${of}"${r.max ? ` data-cl-max="${r.max}"` : ""} id="${id}"></div></div>`;
    }
    case "choice":
    case "multi": {
      if (f.ui === "tiles") return block("list", ` data-cl-multi data-cl-tiles data-cl-options="${esc(listItems(opts.filter((o) => !o.none)))}"`);
      const t = f.type === "choice" ? "radio" : "checkbox";
      const items = opts.map((o, i) => `<label class="choice"><input type="${t}" name="${n}" value="${esc(o.value)}"${i === 0 ? `${req}${cid} data-cl-label="${esc(f.label)}"` : ""}${score(o)}${o.none && t === "checkbox" ? " data-cl-none" : ""}> ${esc(o.label || o.value)}</label>`);
      const quiz = ctx.shape.kind === "quiz" && opts.some((o) => o.score !== undefined);
      const other = f.other ? `<label class="choice"><input type="${t}" name="${n}" value="Other"${score({})}> Other</label>` : "";
      const otherBox = f.other ? `<div class="q" data-cl-show-if="${n} == 'Other'"><label class="label" for="${id}_other">Please specify</label><input class="field" id="${id}_other" name="${n}_other" type="text"></div>` : "";
      if (f.shuffle) ctx.lost.add(`${f.label}: choices are displayed in the same order for every respondent`);
      return `<fieldset class="q${quiz ? " ask" : ""}"${show}><legend class="label"${quiz ? ` data-cl-n="${++ctx.asked.n}"` : ""}>${esc(f.label)}</legend>${help}<div class="choices">${items.join("")}${other}</div>${otherBox}${err}</fieldset>`;
    }
    case "dropdown":
      // A list that followed another answer (regions by country) has no list of its own: a box to type in.
      if (!opts.length) return `<div class="q"${show}>${label}${help}<input class="field" id="${id}" name="${n}" type="text"${ph}${req}${cid}${save}>${err}</div>`;
      return `<div class="q"${show}>${label}${help}<select class="field" id="${id}" name="${n}"${req}${cid}${save}><option value="">${esc(f.placeholder || "Choose one")}</option>${opts.map((o) => `<option value="${esc(o.value)}"${score(o)}>${esc(o.label || o.value)}</option>`).join("")}</select>${err}</div>`;
    case "checkbox":
      return `<div class="q"${show}><label class="check"><input type="checkbox" name="${n}" id="${id}"${req}${cid} data-cl-label="${esc(f.label)}"> ${esc(f.label)}</label>${help}${err}</div>`;
    case "group":
      // Rows whose questions the page can ask, under the ids it gives them; an older form's own keep their answers.
      if (f.group?.fields.every((x, i) => x.id === `${f.id}r${i}` && (x.type !== "dropdown" || (x.options ?? []).every((o) => o.value === o.label && !/[|;]|::/.test(o.value))))) return block("group", ` data-cl-fields="${esc(f.group.fields.map((x) => `${x.label.replace(/[|]|::/g, " ")}::${x.type === "dropdown" ? `choice::${x.options!.map((o) => o.value).join(";")}` : x.type}`).join("|"))}" data-cl-max="${f.group.max}"${f.group.add ? ` data-cl-add="${esc(f.group.add)}"` : ""}`);
      ctx.lost.add(`${f.label}: repeating rows were converted to one text field`);
      return `<div class="q"${show}>${label}${help}<textarea class="field" id="${id}" name="${n}" rows="4"${req}${cid}></textarea>${err}</div>`;
    default:
      return "";
  }
}

/** A slider: its number beside the question, and the two ends under the line. It starts in the middle. */
function sliderHtml(f: Field, n: string, show: string, attrs: string, help: string, unit = ""): string {
  const { min = 0, max = 100, step = 1 } = f.valid ?? {};
  const mid = min + Math.round((max - min) / 2 / step) * step;
  const money = f.unit === "money" ? "$" : "";
  const words = (x: number | string) => `${money}${typeof x === "number" ? x.toLocaleString("en-US") : x}`;
  const after = unit && `${unit === "%" ? "" : " "}${unit}`;
  return `<div class="q slide"${show}><div class="slide-top"><label class="label" for="q_${f.id}">${esc(f.label)}</label><output class="val" data-cl-pipe="${esc(`${words(`{${n}:n}`)}${after}`)}">${words(mid)}${esc(after)}</output></div>${help}<input class="range" id="q_${f.id}" name="${n}" type="range" min="${min}" max="${max}" step="${step}" value="${mid}"${attrs}><div class="slide-ends" aria-hidden="true"><span>${words(min)}</span><span>${words(max)}</span></div><p class="error" data-cl-error-for="${n}"></p></div>`;
}

// The page ----------------------------------------------------------------------------------------------------------

/** The form's look, kept to layout: everything else comes from the brand's classes and variables. */
function pageCss(form: Form, shape: Shape): string {
  const w = form.layout?.width === "wide" ? 720 : 600;
  return `.page{min-height:100%;padding-block:40px;padding-inline:16px;background:var(--brand-bg,#fff);box-sizing:border-box;container-type:inline-size}
.form-card{max-width:${w}px;margin-inline:auto;display:flex;flex-direction:column;gap:22px}
.form-card>header{display:flex;flex-direction:column;gap:10px}
.form-card>header>.bar{margin-block-end:8px}
.fields>h2.heading{margin-block-start:10px}
.logo{height:32px;width:auto;align-self:flex-start}
.q{display:flex;flex-direction:column;gap:6px;border:0;margin:0;padding:0;min-width:0}
.q legend{padding:0;margin-block-end:6px}
.fields{display:grid;grid-template-columns:minmax(0,1fr);gap:22px 14px}
@container (min-width:560px){.fields{grid-template-columns:repeat(2,minmax(0,1fr))}.fields>*{grid-column:1/-1}.fields>.half{grid-column:auto}}
.choices{display:flex;flex-direction:column;gap:8px}
.help{margin:0;font-size:.9em;opacity:.75}
.error{margin:0;font-size:.9em;color:#b23a26}
.error:empty{display:none}
[data-cl-step]{display:flex;flex-direction:column;gap:22px}
[data-cl-step]>h2.heading{display:flex;justify-content:space-between;align-items:baseline;gap:12px}
[data-cl-step]>h2.heading::after{counter-reset:page var(--cl-page,1) pages var(--cl-pages,1);content:counter(page) " / " counter(pages);flex:none;font-weight:400;letter-spacing:0;font-variant-numeric:tabular-nums}
.nav{display:flex;flex-wrap:wrap;gap:10px;justify-content:flex-end}
:where(form)>:where(*)+:where(.nav:not(:has(.cl-consent,.cl-notice))){margin-block-start:22px}
.nav [data-cl-back]{margin-inline-end:auto}
.bar{height:4px;border-radius:2px;background:var(--brand-line,rgba(127,127,127,.25));overflow:hidden;-webkit-mask:linear-gradient(90deg,#000 calc(100% - 6px),transparent 0) 0 0/calc((100% + 6px)/var(--cl-pages,1)) 100%;mask:linear-gradient(90deg,#000 calc(100% - 6px),transparent 0) 0 0/calc((100% + 6px)/var(--cl-pages,1)) 100%}
.bar i{display:block;height:100%;width:calc(var(--cl-progress,0) * 100%);background:var(--brand-primary,currentColor);transition:width .3s}
[data-cl-thanks]{display:flex;flex-direction:column;gap:12px}
.thanks{align-items:center;text-align:center;justify-content:center;min-height:320px;gap:14px}
.thanks-mark{width:56px;height:56px;border-radius:999px;background:var(--brand-primary,#111);color:var(--brand-on-primary,#fff);display:flex;align-items:center;justify-content:center;flex:none}
.thanks-mark::after{content:"";width:20px;height:10px;border-left:3px solid currentColor;border-bottom:3px solid currentColor;transform:translateY(-3px) rotate(-45deg)}
.thanks:has([data-cl-book]){justify-content:flex-start;min-height:0}
.thanks [data-cl-book]{align-self:stretch;text-align:start}
${kindCss(shape.kind)}`.trim();
}

/** Questions about who someone is, which can sit beside the rest. */
const WHO = new Set(["email", "first_name", "last_name", "name", "phone", "company", "title", "website", "country"]);

/** The page for a form: one card, its pages as steps with Back and Next, and the thanks, laid out as its kind. */
export function formToPage(form: Form, shape: Shape = { kind: "classic" }): Converted {
  const lost = new Set<string>();
  const nm = names(form);
  const name = (id: string) => nm.get(id);
  const fields = form.steps.flatMap((s) => s.fields);
  // Show-if per field from the rules: shown when any of its show rules holds (or all, with logic "all"), and none of
  // its hide rules does. A require rule can't be said on a page: the question stays optional.
  const ifFor = new Map<string, string>();
  for (const f of fields) {
    const rules = form.rules.filter((r) => r.then.field === f.id);
    if (!rules.length) continue;
    const shows = rules.filter((r) => r.then.action === "show").map((r) => ruleDnf(r, name));
    const hides = rules.filter((r) => r.then.action === "hide").map((r) => ruleDnf(r, name));
    if (rules.some((r) => r.then.action === "require")) lost.add(`${f.label}: required only by an answer, now optional`);
    let d: Dnf | null = [[]];
    if (shows.length) d = f.logic === "all" ? shows.reduce<Dnf | null>((acc, x) => and(acc, x), [[]]) : shows.reduce<Dnf | null>((acc, x) => or(acc, x), []);
    for (const h of hides) d = and(d, not(h));
    const t = text(d);
    if (t) ifFor.set(f.id, t);
    else if (shows.length || hides.length) lost.add(`${f.label}: always displayed because its condition isn't supported`);
  }
  // Pages that a skip or a path passes over show only when it doesn't hold.
  const stepIf = form.steps.map(() => [[]] as Dnf | null);
  const sendNow = form.steps.map(() => [] as Dnf);
  form.steps.forEach((s, i) => {
    const jumps = [...(s.skip ? [s.skip] : []), ...(s.jumps ?? [])];
    for (const j of jumps) {
      const d = condDnf(j.when, name);
      if (!d) {
        lost.add(`Page ${i + 1}: a skip rule isn't supported`);
        continue;
      }
      const end = Math.min(j.to, form.steps.length);
      for (let k = i + 1; k < end; k++) stepIf[k] = and(stepIf[k]!, not(d));
      if (j.to >= form.steps.length) sendNow[i] = [...sendNow[i]!, ...d];
    }
  });
  const many = form.steps.length > 1;
  const submit = esc(form.submit?.label || "Submit");
  const asked = { n: 0 };
  // What sits beside the questions on a wide page: a calculator's or an order's price, there from the first page on; or,
  // on a one-page form with enough to ask, who's asking.
  const screens = form.layout?.mode === "screens";
  const priced = (f: Field) => f.type === "payment" || (f.type === "calc" && f.calc?.show !== false);
  const asks = (f: Field) => !priced(f) && !["heading", "paragraph", "divider", "hidden", "calc"].includes(f.type);
  const beside = new Set<string>();
  if (!screens && (shape.kind === "calculator" || shape.kind === "order")) for (const s of form.steps) if (s.fields.some(asks)) for (const f of s.fields) if (priced(f)) beside.add(f.id);
  if (!screens && !many && shape.kind === "classic" && !shape.say) {
    const list = form.steps[0]!.fields;
    const who = list.filter((f) => WHO.has(f.key ?? ""));
    const from = list.indexOf(who[0]!);
    // Three or more in a row, at the start or the end, with four or more questions to sit beside.
    if (who.length >= 3 && list.lastIndexOf(who[who.length - 1]!) - from === who.length - 1 && (from === 0 || from + who.length === list.length) && list.filter(asks).length - who.length >= 4) for (const f of who) beside.add(f.id);
  }
  const stepHtml = (s: Step, i: number) => {
    // Fields sit in a grid: a half-width one shares its row with the next, as on the website's template pages.
    const one = (f: Field) => {
      const html = fieldHtml(f, nm.get(f.id) ?? f.id, ifFor.get(f.id) ?? "", { name, lost, shape, asked });
      return f.width && f.width !== "full" ? html.replace(/^<(div|fieldset) class="q"/, '<$1 class="q half"') : html;
    };
    // The sentences that name this page's questions, each question where its word goes; the rest sit under them.
    const lines = (shape.say ?? []).filter((x) => s.fields.some((f) => x.includes(`{${f.id}}`)));
    const inline = new Set(s.fields.filter((f) => lines.some((x) => x.includes(`{${f.id}}`))).map((f) => f.id));
    const word = (f: Field) => {
      const ph = f.placeholder || f.label.toLowerCase();
      // A phone number is typed in place too, so it can say what goes there.
      const html = one({ ...f, width: "full", placeholder: ph, ui: f.ui === "birth" ? undefined : f.ui, ...(f.type === "phone" ? { type: "text" as const } : {}) });
      return (f.type === "phone" ? html.replace('type="text"', 'type="tel"') : html).replace('class="q"', `class="q" style="--w:${f.type === "date" ? 8.6 : f.type === "dropdown" ? Math.max(5, ph.length * 0.55 + 2.4) : Math.min(14, Math.max(3.2, +(ph.length * 0.55 + 1).toFixed(1)))}em"`);
    };
    // The comma or the full stop after a gap stays on the gap's line.
    const inLine = (p: string) => {
      const [id, after] = p.slice(1).split("}") as [string, string];
      const f = s.fields.find((x) => x.id === id);
      return !f ? esc(after) : after ? `<div class="tight">${word(f)}${esc(after)}</div>` : word(f);
    };
    const say = lines.length ? `<div class="say">\n${lines.map((x) => `<div class="line">${x.split(/(\{[a-z0-9]{1,24}\}[,.!?;:)]*)/).map((p) => (p[0] === "{" ? inLine(p) : esc(p))).join("")}</div>`).join("\n")}\n</div>\n` : "";
    const rest = s.fields.filter((f) => !inline.has(f.id));
    const side = many ? [] : rest.filter((f) => beside.has(f.id) && !priced(f));
    const main = rest.filter((f) => !beside.has(f.id)).map(one).filter(Boolean).join("\n");
    const who = side.length ? `<div class="side who fields">\n${side.map(one).join("\n")}\n</div>` : "";
    const first = side.length > 0 && s.fields[0] === side[0];
    const body = `${say}${first ? `${who}\n` : ""}${main ? `<div class="fields">\n${main}\n</div>` : ""}${who && !first ? `\n${who}` : ""}`;
    if (!many) return `${body}\n<div class="nav"><button class="btn" type="submit">${submit}</button></div>`;
    const last = i === form.steps.length - 1;
    const now = text(sendNow[i]!.length ? sendNow[i]! : null);
    const buttons = [
      i > 0 ? `<button class="btn-secondary" type="button" data-cl-back>Back</button>` : "",
      last ? `<button class="btn" type="submit">${submit}</button>` : now ? `<button class="btn" type="button" data-cl-next data-cl-show-if="${esc(text(not(sendNow[i]!)))}">Next</button><button class="btn" type="submit" data-cl-show-if="${esc(now)}">${submit}</button>` : `<button class="btn" type="button" data-cl-next>Next</button>`,
    ].join("");
    const cond = text(stepIf[i]!);
    if (stepIf[i] === null) lost.add(`Page ${i + 1}: always displayed because its skip rule is too long`);
    return `<section data-cl-step id="s${i}"${s.title ? ` data-cl-page="${esc(s.title)}"` : ""}${cond ? ` data-cl-show-if="${esc(cond)}"` : ""}>${s.title ? `<h2 class="heading">${esc(s.title)}</h2>` : ""}\n${body}\n<div class="nav">${buttons}</div></section>`;
  };
  const end = form.after?.end;
  const thanksText = end?.kind === "message" ? (end.text ?? "").split("\n").filter((x) => x.trim()).map((x) => `<p class="text">${esc(x)}</p>`).join("") : "";
  // The thank-you: centred, a round check in the brand's color, the heading and its words, and the next step's button
  // (data-cl-cta: hidden until it has a link).
  const thanks = `<section data-cl-thanks hidden id="thanks" class="thanks"><span class="thanks-mark" aria-hidden="true"></span><h2 class="heading">${esc(end?.kind === "message" ? end.title : "Thank you. Your response has been received")}</h2>${scoreHtml(shape, name)}${thanksText}${shape.next ? `<a class="btn" data-cl-cta>${esc(shape.next)}</a>` : ""}</section>`;
  // The price is drawn once, from the first page on.
  const price = form.steps.flatMap((s) => s.fields).filter((f) => beside.has(f.id) && priced(f)).map((f) => fieldHtml(f, nm.get(f.id) ?? f.id, ifFor.get(f.id) ?? "", { name, lost, shape, asked })).join("\n");
  const intro = form.intro ? `<p class="text">${esc(form.intro)}</p>` : "";
  const bar = (many || form.layout?.mode === "screens") && form.layout?.progress !== "none" ? `<div class="bar" data-cl-progress aria-hidden="true"><i></i></div>` : "";
  // The welcome screen, first on the page; one question at a time when the form showed screens.
  const cv = form.layout?.cover;
  const cover = cv ? `<section data-cl-cover id="cover"><img data-cl-logo alt="Brand logo" class="logo"><h1 class="heading">${esc(cv.title)}</h1>${cv.text ? `<p class="text">${esc(cv.text)}</p>` : ""}<button class="btn" type="button" data-cl-start>${esc(cv.button || "Start")}</button></section>\n` : "";
  const html = `<div class="page" id="page">${cover}<div class="form-card${shape.kind === "classic" ? "" : ` k-${shape.kind}`}${beside.size ? " beside" : ""}" id="card">
<header><img data-cl-logo alt="Brand logo" class="logo">${bar}${form.title ? `<h1 class="heading">${esc(form.title)}</h1>` : ""}${intro}</header>
<form id="form"${form.layout?.mode === "screens" ? " data-cl-one" : ""}>
${price ? `<div class="side price">\n${price}\n</div>\n` : ""}${form.steps.map(stepHtml).join("\n")}
</form>
${thanks}
</div></div>`;
  if (form.copy) lost.add("A copy of the answers emailed to the respondent");
  if ((form.constants ?? []).length) lost.add("Settings formulas read are now numbers in the formulas");
  return { html, css: pageCss(form, shape), after: afterOf(form), title: form.title ?? "", lost: [...lost] };
}

/** A quiz's result on the thank-you: the score out of the most there is, and the words for it. */
function scoreHtml({ result }: Shape, name: (id: string) => string | undefined): string {
  const n = result && name(result.id);
  if (!result || !n) return "";
  // Best first: each shows from its own least up to the one above it, and the last one shows for anything lower.
  const bands = result.bands.map((b, i, all) => {
    const from = i < all.length - 1 ? `${n} >= ${b.min}` : "";
    const to = i > 0 ? `${n} < ${all[i - 1]!.min}` : "";
    const when = [from, to].filter(Boolean).join(" and ");
    return `<div class="band"${when ? ` data-cl-show-if="${esc(when)}"` : ""}><h3 class="heading">${esc(b.title)}</h3><p class="text">${esc(b.text)}</p></div>`;
  });
  return `<div class="score"><b data-cl-pipe="{${n}} / ${result.top}">{${n}} / ${result.top}</b><span class="text">Your score</span></div>${bands.join("")}`;
}

/** The page after the send, as the page's after-send. */
function afterOf(form: Form): PageAfter {
  const end = form.after?.end;
  if (end?.kind === "redirect") return { kind: "page", url: end.url };
  return { kind: "thanks" };
}
