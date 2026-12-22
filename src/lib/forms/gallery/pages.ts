// One page or multi-page (docs/form-templates.md, Pages): every template has both versions, with the same questions,
// keys and show-if rules. One page puts every question on one screen: page titles become headings, and a page skip
// hides that page's questions when its answer holds, so the same people see the same questions. Multi-page cuts a
// one-page form at the breaks written for it, each page with its name (pageNames.ts). Browser and server.

import { PAGE_NAMES } from "./pageNames.ts";
import type { Cond, FormField, FormPage, FormTemplate, PageBreak, PageJump } from "./types.ts";

export type PagesMode = "one" | "multi";
export const isPagesMode = (x: unknown): x is PagesMode => x === "one" || x === "multi";

/** How a template comes: on one page, or in pages (one question at a time counts as pages). */
export const pagesOf = (t: FormTemplate): PagesMode => (t.schema.pages.length > 1 || t.schema.one ? "multi" : "one");

/** The template as `mode` asks, or as it comes. */
export function withPages(t: FormTemplate, mode: PagesMode | null | undefined): FormTemplate {
  if (!mode || mode === pagesOf(t)) return t;
  return mode === "one" ? onePage(t) : multiPage(t);
}

const isQuestion = (f: FormField) => f.kind !== "statement" && f.kind !== "hidden";

/** Whether a question shows before anything is answered (as the form reads it: no answer counts as 0). */
const atStart = (f: FormField): boolean => !f.show || f.show.op === "not" || f.show.op === "empty" || (f.show.op === "gte" && 0 >= Number(f.show.value)) || (f.show.op === "lte" && 0 <= Number(f.show.value));

/**
 * How many pages the form opens with: its pages, or a screen a question when it asks one at a time (a full name is two,
 * first and last). A question that waits for an answer joins the count when it shows.
 */
export const pageCount = (t: FormTemplate): number =>
  t.schema.one ? t.schema.pages.flatMap((p) => p.fields).reduce((n, f) => n + (!isQuestion(f) || f.kind === "calc" || f.kind === "payment" || !atStart(f) ? 0 : f.kind === "name" && f.map === "name" ? 2 : 1), 0) : t.schema.pages.length;

/** A form that asks one question at a time, as pages of one question each, for a page that can't split it itself. */
export function pageEach(t: FormTemplate): FormTemplate {
  if (!t.schema.one) return t;
  const pages: FormPage[] = [];
  let held: FormField[] = [];
  for (const f of t.schema.pages.flatMap((p) => p.fields)) {
    if (isQuestion(f) && f.kind !== "calc" && f.kind !== "payment") {
      pages.push({ fields: [...held, f] });
      held = [];
    } else held.push(f);
  }
  pages[pages.length - 1]?.fields.push(...held);
  const schema = { ...t.schema, pages };
  delete schema.one;
  return { ...t, schema };
}

/** Every page on one screen. */
function onePage(t: FormTemplate): FormTemplate {
  const s = t.schema;
  const pages = s.pages;
  // The answers that skip each page: a page's skip and paths jump past the pages between it and where they land.
  const skippedBy = pages.map(() => [] as Cond[]);
  pages.forEach((p, i) => {
    const past = (j: PageJump) => {
      for (let k = i + 1; k < Math.min(j.to, pages.length); k++) skippedBy[k]!.push(j.when);
    };
    for (const j of p.jumps ?? []) past(j);
    if (p.skip) past(p.skip);
  });
  const keys = new Set(pages.flatMap((p) => p.fields.map((f) => f.key)));
  const free = (base: string) => {
    let k = base;
    for (let n = 2; keys.has(k); n++) k = `${base}_${n}`;
    keys.add(k);
    return k;
  };
  const fields: FormField[] = [];
  pages.forEach((p, i) => {
    const hide = skippedBy[i]!;
    const extra = (f: FormField): FormField => (hide.length && f.map !== "email" ? { ...f, hide: [...(f.hide ?? []), ...hide] } : f);
    // A page's title stays as a heading over its questions, except over the first questions of the form.
    if (p.title && fields.some(isQuestion)) fields.push(extra({ key: free(`part_${i + 1}`), kind: "statement", title: true, label: p.title }));
    fields.push(...p.fields.map(extra));
  });
  const schema = { ...s, pages: [{ fields }] };
  delete schema.one;
  return { ...t, schema };
}

/** A one-page template's page names and where each starts: its own, or the ones written for it in pageNames.ts. */
export const pageBreaks = (t: FormTemplate): PageBreak[] | undefined => t.breaks ?? PAGE_NAMES[t.id];

/** A one-page form cut at its written breaks. A heading or a hidden value goes with the question after it. */
function multiPage(t: FormTemplate): FormTemplate {
  const names = pageBreaks(t);
  if (!names) return t;
  const starts = new Map(names.slice(1).map(([title, from]) => [from!, title]));
  const pages: FormPage[] = [{ title: names[0]![0], fields: [] }];
  let held: FormField[] = [];
  for (const f of t.schema.pages[0]!.fields) {
    if (!isQuestion(f)) {
      held.push(f);
      continue;
    }
    const title = starts.get(f.key);
    if (title) pages.push({ title, fields: [] });
    pages[pages.length - 1]!.fields.push(...held, f);
    held = [];
  }
  pages[pages.length - 1]!.fields.push(...held);
  return { ...t, schema: { ...t.schema, pages } };
}
