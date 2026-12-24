// The twelve kinds of form (docs/diverse-forms-plan.md Part 3): how a template is laid out and answered, apart from
// what it's about. Worked out from the form itself, so a template can never say one kind and be another; `kind` on a
// template settles the few that could be two. src/lib/studio/kinds.ts draws each one. Browser and server.

import type { FieldKind, FormField, FormTemplate } from "./types.ts";

export const TEMPLATE_KINDS = [
  { id: "classic", label: "Classic" },
  { id: "order", label: "Order form" },
  { id: "calculator", label: "Calculator" },
  { id: "sentence", label: "Sentence form" },
  { id: "tap", label: "Large buttons" },
  { id: "ratings", label: "Ratings" },
  { id: "table", label: "Table" },
  { id: "times", label: "Availability grid" },
  { id: "checklist", label: "Checklist" },
  { id: "sign", label: "Agreement and signature" },
  { id: "quiz", label: "Quiz" },
  { id: "sliders", label: "Sliders and ranking" },
] as const;
export type TemplateKind = (typeof TEMPLATE_KINDS)[number]["id"];
export const isTemplateKind = (x: unknown): x is TemplateKind => TEMPLATE_KINDS.some((k) => k.id === x);
export const templateKindLabel = (id: string): string => TEMPLATE_KINDS.find((k) => k.id === id)?.label ?? id;

const RATE = new Set<FieldKind>(["rating", "nps", "scale", "smileys", "thumbs"]);
const TAP = new Set<FieldKind>(["single", "multi", "yes_no"]);
const SLIDE = new Set<FieldKind>(["slider", "range", "points", "ranking"]);
const QUIET = new Set<FieldKind>(["statement", "terms", "hidden", "calc", "payment"]);
/** Who someone is: asked on nearly every form, so it says nothing about the kind. */
const isWho = (f: FormField) => !!f.map && !f.map.startsWith("f.");

/** Two or three short answers a line is marked with, like Pass and Fail, in place of a scale of opinion. */
const isMarks = (f: FormField) => f.kind === "matrix" && (f.options?.length ?? 9) <= 3 && (f.rows?.length ?? 0) >= 3;

const KNOWN = new WeakMap<FormTemplate, TemplateKind>();
/** What kind of form a template is. Worked out once per template: the galleries sort by it. */
export function kindOf(t: FormTemplate): TemplateKind {
  let k = KNOWN.get(t);
  if (!k) KNOWN.set(t, (k = work(t)));
  return k;
}

function work(t: FormTemplate): TemplateKind {
  if (t.kind) return t.kind;
  const s = t.schema;
  const all = s.pages.flatMap((p) => p.fields);
  const has = (...k: FieldKind[]) => all.some((f) => k.includes(f.kind));
  const asked = all.filter((f) => !QUIET.has(f.kind) && !isWho(f));
  const share = (set: Set<FieldKind>) => asked.filter((f) => set.has(f.kind)).length / Math.max(1, asked.length);
  if (s.say?.length) return "sentence";
  if (has("products")) return "order";
  if (has("times")) return "times";
  if (has("table", "rows")) return "table";
  if (has("terms")) return "sign";
  if (all.some(isMarks)) return "checklist";
  if (s.end.score?.length) return "quiz";
  if (all.some((f) => f.kind === "calc" && f.visible !== false)) return "calculator";
  if (share(SLIDE) >= 0.3) return "sliders";
  if (share(RATE) + (has("matrix") ? 0.3 : 0) >= 0.4) return "ratings";
  if (s.one || (asked.length >= 2 && share(TAP) >= 0.75)) return "tap";
  return "classic";
}
