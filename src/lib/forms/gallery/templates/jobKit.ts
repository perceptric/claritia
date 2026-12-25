// Wave 6 (docs/specific-forms.md): 444 forms each made for one very specific job, twelve an industry. A short way to
// write them, on top of build.ts:
// - A label's ending says how it's asked: "*" is required, "~" sits two to a row ("Arrival date*~").
// - Its id comes from its name, and what it's for (its tags) from its first category.
// - Three parts or more come as pages; one or two come on one page.
// - `bands` are a quiz's results: [lowest score, title, text].
import { categoryFamily } from "../taxonomy.ts";
import type { FormTemplate, Industry, UseCase } from "../types.ts";
import { company, email, fullName, one, phone, products, tpl } from "./build.ts";
import { calc } from "./calcKit.ts";

export * from "./build.ts";
export { calc } from "./calcKit.ts";
/** A worked-out sum of money in whole dollars: a yearly cost reads better, and fits its box, without its cents. */
export const sum = (label: string, key: string, formula: string): Draft => ({ ...calc(label, key, formula), whole: true });

type Draft = ReturnType<typeof fullName>;
type Part = [name: string, ...fields: (Draft | Draft[])[]];
type More = Omit<Partial<Parameters<typeof tpl>[5]>, "end" | "parts" | "submit" | "cats" | "teams"> & { bands?: [number, string, string][]; tags?: UseCase[]; theme?: string };

export const WAVE6 = "2026-12-24";
export const WAVE7 = "2026-12-25";

const TAGS: Record<string, UseCase[]> = { leads: ["request"], booking: ["booking"], money: ["order"], apply: ["application"], events: ["registration"], feedback: ["feedback"], quizzes: ["survey"], intake: ["intake"], operations: ["request"], legal: ["request"] };

const marked = (f: Draft): Draft => {
  const m = /[*~]+$/.exec(f.label);
  if (!m) return f;
  return { ...f, label: f.label.slice(0, m.index), ...(m[0].includes("*") ? { required: true } : {}), ...(m[0].includes("~") ? { half: true } : {}) };
};

/** Choices with what each one scores or costs: `pick("Lawn size*", { "Small": 45, "Large": 90 }, "size")`. */
export const pick = (label: string, choices: Record<string, number>, key?: string, o: Parameters<typeof one>[2] = {}): Draft =>
  one(label, Object.keys(choices), { points: Object.values(choices), ...(key ? { key } : {}), ...o });

/** Items with their prices, then what they come to. */
export const order = (label: string, items: Record<string, number>, total = "Order total", key = "items"): Draft[] => [products(label, items, { key }), calc(total, `${key}_total`, `ifempty({${key}}, 0)`)];

/** Who to answer, asked last. */
export const me = (): Draft[] => [fullName(), email("Email")];
/** The same, for a job someone phones about. */
export const call = (): Draft[] => [fullName(), phone("Phone*~"), email("Email~")];
export const callOnly = (): Draft[] => [fullName(), phone("Phone*")];
export const office = (): Draft[] => [fullName(), company("Company*"), email()];

type Make = (name: string, blurb: string, intro: string, cats: string, teams: string, parts: Part[], submit: string, end: [string, string], more?: More) => FormTemplate;

/**
 * Templates for one job each, in one industry: `const j = jobs("legal")`, then `j("Slip and fall claim", …)`. With
 * `styles`, the templates wear those in turn, so two side by side never look the same.
 */
export const jobs = (industry: Industry, added = WAVE6, styles?: readonly string[]): Make => {
  let at = 0;
  return (name, blurb, intro, cats, teams, parts, submit, end, more = {}) => {
    const { bands, tags, theme = styles?.[at++ % styles.length], ...rest } = more;
    const fields = parts.map(([title, ...list]) => [title, ...list.flat().map(marked)] as [string, ...Draft[]]);
    const asked = fields.flatMap(([, ...list]) => list as Draft[]);
    const family = categoryFamily(cats.split(" ")[0]!) ?? "operations";
    const lead = family === "leads" && !rest.internal && !rest.phi && asked.some((f) => f.key === "email" && f.required);
    const slug = name.toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const t = tpl(`${industry}.${slug}`, industry, name, tags ?? (bands ? ["quiz"] : [...(lead ? (["lead"] as UseCase[]) : []), ...(TAGS[family] ?? ["request"])]), blurb, {
      cats,
      teams,
      intro,
      added,
      parts: fields,
      submit,
      end: { title: end[0], text: end[1], ...(bands ? { score: bands.map(([min, title, text]) => ({ min, title, text })) } : {}) },
      ...(parts.length > 2 ? { comes: "multi" as const } : {}),
      ...rest,
    });
    return { ...t, job: true, ...(theme ? { theme } : {}) };
  };
};
