// A short way to write templates. Keys come from labels; `save` puts the answer in a custom contact field; `when`
// refers to an earlier field by its label or key. tpl() turns a draft into a FormTemplate and checks it.

import { keyFrom } from "../key.ts";
import type { TemplateKind } from "../kinds.ts";
import type { Cond, FieldKind, FormEnd, FormField, FormPage, FormSchema, FormTemplate, Industry, PageBreak, PageJump, RowCol, TemplateKit, UseCase } from "../types.ts";

type Draft = Omit<FormField, "key" | "show"> & { key?: string; save?: string; show?: Cond };
type Opts = Partial<Omit<Draft, "kind" | "label">>;

const f =
  (kind: FieldKind, defaults: Opts = {}) =>
  (label: string, o: Opts = {}): Draft => ({ kind, label, ...defaults, ...o });
const withOptions =
  (kind: FieldKind) =>
  (label: string, options: string[], o: Opts = {}): Draft => ({ kind, label, options, ...o });

// People
export const fullName = (label = "Name", o: Opts = {}): Draft => ({ kind: "name", label, required: true, map: "name", key: "name", ...o });
export const email = (label = "Work email", o: Opts = {}): Draft => ({ kind: "email", label, required: true, map: "email", key: "email", ...o });
export const phone = (label = "Phone", o: Opts = {}): Draft => ({ kind: "phone", label, map: "phone", key: "phone", ...o });
export const company = (label = "Company", o: Opts = {}): Draft => ({ kind: "short_text", label, map: "company", key: "company", ...o });
export const website = (label = "Website", o: Opts = {}): Draft => ({ kind: "url", label, map: "website", key: "website", placeholder: "acme.com", ...o });
export const jobTitle = (label = "Job title", o: Opts = {}): Draft => ({ kind: "short_text", label, map: "title", key: "job_title", ...o });
export const address = (label = "Address", o: Opts = {}): Draft => ({ kind: "address", label, map: "address", key: "address", ...o });
export const country = (label = "Country", o: Opts = {}): Draft => ({ kind: "short_text", label, map: "country", key: "country", ...o });

// Text
export const text = f("short_text");
export const long = f("long_text");
export const num = f("number");
export const money = f("money", { currency: "USD" });
export const url = f("url");
export const email2 = f("email");
export const phone2 = f("phone");

// Choice
export const one = withOptions("single");
export const many = withOptions("multi");
export const drop = withOptions("dropdown");
export const rank = withOptions("ranking");
export const yesno = f("yes_no");
export const agree = f("agree", { required: true });
export const matrix = (label: string, rows: string[], cols: string[], o: Opts = {}): Draft => ({ kind: "matrix", label, rows, options: cols, ...o });

// Scale
export const stars = f("rating", { max: 5 });
export const nps = f("nps");
export const scale = (label: string, minLabel: string, maxLabel: string, o: Opts = {}): Draft => ({ kind: "scale", label, min: 1, max: 5, minLabel, maxLabel, ...o });

// Date
export const date = f("date");
export const time = f("time");
export const range = f("date_range");

// Files and layout
export const file = f("file", { maxFiles: 1 });
export const files = f("file", { maxFiles: 5 });
export const sign = f("signature", { required: true });
export const statement = f("statement");
export const hidden = f("hidden");

// The parts the twelve kinds are made of (docs/diverse-forms-plan.md Part 3)
/** Products and their prices: `products("Your order", { "Sourdough loaf": 8, "Baguette": 4 })`. */
export const products = (label: string, items: Record<string, number>, o: Opts = {}): Draft => ({ kind: "products", label, options: Object.keys(items), prices: Object.values(items), currency: "USD", ...o });
/** A table with a box in every cell. */
export const table = (label: string, rows: string[], cols: string[], o: Opts = {}): Draft => ({ kind: "table", label, rows, options: cols, ...o });
/** Rows people add: `rows("Expenses", ["What for", "Date:date", "Paid with:choice:Card;Cash"], "Add an expense")`. */
export const rows = (label: string, cols: string[], add: string, o: Opts = {}): Draft => ({
  kind: "rows",
  label,
  cols: cols.map((c) => {
    const [name, type, options] = c.split(":") as [string, RowCol["type"]?, string?];
    return { label: name, ...(type ? { type } : {}), ...(options ? { options: options.split(";") } : {}) };
  }),
  add,
  max: 10,
  ...o,
});
export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"];
export const WEEK = [...DAYS, "Sat", "Sun"];
/** The times that work, picked on a grid of days and times. */
export const times = (label: string, days: string[] = DAYS, hours: string[] = DAYPART, o: Opts = {}): Draft => ({ kind: "times", label, rows: days, options: hours, ...o });
export const smileys = f("smileys");
export const thumbs = f("thumbs");
/** A slider: `slider("Team size", 1, 200)`, with a `unit` ("hours") or `format: "money"`. */
export const slider = (label: string, min: number, max: number, o: Opts = {}): Draft => ({ kind: "slider", label, min, max, ...o });
/** A lowest and a highest number on one line. */
export const between = (label: string, min: number, max: number, o: Opts = {}): Draft => ({ kind: "range", label, min, max, ...o });
/** Points to spread over the options (100 unless `total` says so). */
export const points = (label: string, options: string[], o: Opts = {}): Draft => ({ kind: "points", label, options, total: 100, ...o });
/** Amounts to pick, or any other amount. */
export const amount = (label: string, prices: number[], o: Opts = {}): Draft => ({ kind: "amount", label, prices, currency: "USD", ...o });
/** An agreement: its title, then its clauses, numbered. */
export const terms = (label: string, lines: string[], o: Opts = {}): Draft => ({ kind: "terms", label, lines, ...o });

/** What's paid, from a calculation's key. */
export const pay = (label: string, from: string): Draft => ({ kind: "payment", label, from, currency: "USD" });

// The parts of a health form (docs/healthcare-forms-plan.md, Part 3): the same questions, asked the same careful way.
/** A photo or a PDF of something in hand: an insurance card, a vaccine record. */
export const photo = f("file", { maxFiles: 1, photo: true });
/** A yes or no, then a row for each medication with its dose and how often. */
export const medications = (ask = "Do you take any medications, vitamins or supplements?", list = "Medications you take"): Draft[] => [
  yesno(ask, { required: true, key: "takes_medications" }),
  rows(list, ["Name", "Dose", "How often:choice:Once a day;Twice a day;Weekly;As needed;Other"], "Add a medication", { required: true, max: 20, key: "medications", show: { key: "takes_medications", op: "is", value: true } }),
];
/** A yes or no, then a row for each allergy with what happens and how bad it gets. */
export const allergies = (ask = "Any allergies to medications, foods or latex?", list = "Allergies and reactions"): Draft[] => [
  yesno(ask, { required: true, key: "has_allergies" }),
  rows(list, ["Allergic to", "What happens", "How bad:choice:Mild;Moderate;Severe"], "Add an allergy", { required: true, max: 20, key: "allergies", show: { key: "has_allergies", op: "is", value: true } }),
];
/** The insurer, the numbers on the card, whose policy it is, and the card itself. `show` when it waits for an answer. */
export const insurance = (show?: Cond): Draft[] => {
  const holder: Cond = { key: "policy_holder", op: "any", value: ["My spouse or partner", "My parent", "Someone else"] };
  const on = show ? { show } : {};
  return [
    text("Insurance company", { required: true, key: "insurer", ...on }),
    text("Member ID", { required: true, half: true, key: "member_id", ...on }),
    text("Group number", { half: true, key: "group_number", ...on }),
    one("Policy holder", ["Me", "My spouse or partner", "My parent", "Someone else"], { required: true, key: "policy_holder", ...on }),
    text("Policy holder's name", { required: true, key: "holder_name", show: holder }),
    date("Policy holder's date of birth", { required: true, key: "holder_born", show: holder }),
    photo("Front of your insurance card", { key: "card_front", ...on }),
    photo("Back of your insurance card", { key: "card_back", ...on }),
  ];
};
/** Who signs (the patient, or someone with the authority to), then the signature and its day. */
export const signing = (): Draft[] => [
  one("Who is signing?", ["The patient", "A parent or guardian", "A legal representative"], { required: true, key: "who_signs" }),
  text("Signer's full name", { required: true, half: true, key: "signer_name", show: { key: "who_signs", op: "any", value: ["A parent or guardian", "A legal representative"] } }),
  text("Authority to sign for the patient", { required: true, half: true, key: "signer_authority", placeholder: "Mother, health care proxy", show: { key: "who_signs", op: "any", value: ["A parent or guardian", "A legal representative"] } }),
  sign("Signature"),
  date("Date signed", { required: true, key: "signed_on" }),
];

/** Show a field only when an earlier one (by label or key) matches. */
export const when = (ref: string, op: Cond["op"], value?: Cond["value"]): Cond => ({ key: ref, op, value });

// Option lists used across industries.
export const TEAM_SIZE = ["Just me", "2–10", "11–50", "51–200", "201–1,000", "1,000+"];
export const TIMELINE = ["As soon as possible", "Within a month", "In 1–3 months", "In 3–6 months", "Just researching"];
export const BUDGET = ["Under $5,000", "$5,000–$15,000", "$15,000–$50,000", "$50,000–$100,000", "Over $100,000"];
export const HEARD = ["Search engine", "AI assistant", "Social media", "A friend or colleague", "Event", "Podcast or video", "Other"];
export const CONTACT_PREF = ["Email", "Phone", "Text message"];
export const DAYPART = ["Morning", "Afternoon", "Evening"];
export const DEPARTMENT = ["Operations", "Sales", "Marketing", "Finance", "HR", "IT", "Customer support", "Other"];
export const AGREE5 = ["Strongly disagree", "Disagree", "Neutral", "Agree", "Strongly agree"];

/**
 * A page path (docs/multipage-forms-plan.md): when an answer on this page or one before it (by label or key)
 * matches, go to the page with this title (or place, 0-based), or "end" to send the form there.
 */
export type Path = { when: Cond; to: string | number };
/** Go to `to` when `ref` matches: `go("Any claims?", "is", false, "Coverage")`. */
export const go = (ref: string, op: Cond["op"], value: Cond["value"], to: string | number): Path => ({ when: { key: ref, op, value }, to });

type PageDef = { title?: string; fields: Draft[]; skip?: Path; jumps?: Path[] };

type Def = {
  intro?: string;
  fields?: Draft[];
  pages?: (Draft[] | PageDef)[];
  /**
   * Named pages, each a name then its questions: `parts: [["Your order", products(…)], ["Your details", fullName()]]`.
   * The template comes on one page unless `comes` is "multi"; its other version uses the same names (../pages.ts).
   */
  parts?: [name: string, ...questions: Draft[]][];
  comes?: "one" | "multi";
  /** A first screen with a title, a line and a Start button. */
  cover?: FormSchema["cover"];
  /** "Save and finish later". */
  resume?: boolean;
  /** A PDF copy of the answers after the send. */
  copy?: boolean;
  submit?: string;
  end: FormEnd | [string, string];
  featured?: boolean;
  phi?: boolean;
  internal?: boolean;
  simple?: boolean;
  version?: number;
  /** Menus (../taxonomy.ts): categories and teams as space-separated ids, sub-industries, other industries. */
  cats?: string;
  teams?: string;
  subs?: string;
  also?: Industry[];
  mode?: "screens";
  /** Fill in the sentence: the form's words, with questions by label or key: "Hi, I'm {Name} from {Company}." */
  say?: string[];
  kind?: TemplateKind;
  kit?: TemplateKit;
  seasons?: number[];
  added?: string;
};

export function tpl(id: string, industry: Industry, name: string, tags: UseCase[], blurb: string, d: Def): FormTemplate {
  const taken = new Set<string>();
  const done: FormField[] = [];
  const split = d.comes === "multi" ? d.parts?.map(([title, ...fields]) => ({ title, fields })) : d.parts && [d.parts.flatMap(([, ...fields]) => fields)];
  const raw: (Draft[] | PageDef)[] = split ?? d.pages ?? [d.fields ?? []];
  const pages: FormPage[] = raw.map((p) => {
    const list = Array.isArray(p) ? p : p.fields;
    const fields = list.map((x) => {
      const { save, show, key, ...rest } = x;
      let k = key && !taken.has(key) ? key : keyFrom(x.label, taken);
      if (key && k === key) taken.add(k);
      if (!/^[a-z]/.test(k)) k = keyFrom(`f ${k}`, taken);
      const out: FormField = { key: k, ...rest };
      if (save) out.map = `f.${save}`;
      if (show) {
        const ref = done.find((y) => y.key === show.key) ?? done.find((y) => y.label === show.key);
        if (!ref) throw new Error(`${id}: "${x.label}" shows on "${show.key}", which isn't before it`);
        out.show = { ...show, key: ref.key };
      }
      done.push(out);
      return out;
    });
    return Array.isArray(p) ? { fields } : { title: p.title, fields };
  });
  // Page paths: answers by label or key from this page or one before; pages by title or place; "end" sends.
  raw.forEach((p, i) => {
    if (Array.isArray(p) || (!p.skip && !p.jumps?.length)) return;
    const upTo = pages.slice(0, i + 1).flatMap((x) => x.fields);
    const path = (x: Path, what: string): PageJump => {
      const ref = upTo.find((y) => y.key === x.when.key) ?? upTo.find((y) => y.label === x.when.key);
      if (!ref) throw new Error(`${id}: page ${i + 1}'s ${what} is on "${x.when.key}", which isn't on it or before it`);
      const to = x.to === "end" ? pages.length : typeof x.to === "number" ? x.to : pages.findIndex((y) => y.title === x.to);
      if (to < 0) throw new Error(`${id}: page ${i + 1}'s ${what} goes to "${x.to}", which isn't a page title`);
      return { when: { ...x.when, key: ref.key }, to };
    };
    if (p.skip) pages[i]!.skip = path(p.skip, "skip");
    if (p.jumps?.length) pages[i]!.jumps = p.jumps.map((j) => path(j, "path"));
  });
  // A sentence names its questions by label or key; saved by key.
  const say = d.say?.map((line) =>
    line.replace(/\{([^}]+)\}/g, (_, ref: string) => {
      const f = done.find((y) => y.key === ref) ?? done.find((y) => y.label === ref);
      if (!f) throw new Error(`${id}: a sentence names "${ref}", which isn't a question on it`);
      return `{${f.key}}`;
    }),
  );
  // One page: where each named part starts, for the multi-page version.
  let at = 0;
  const breaks = d.parts?.map(([title, ...list], i): PageBreak => {
    const first = done.slice(at, (at += list.length)).find((x) => x.kind !== "statement" && x.kind !== "hidden");
    if (!first) throw new Error(`${id}: "${title}" asks nothing`);
    return i ? [title, first.key] : [title];
  });
  const end: FormEnd = Array.isArray(d.end) ? { title: d.end[0], text: d.end[1] } : d.end;
  return {
    id,
    version: d.version ?? 1,
    industry,
    tags,
    name,
    blurb,
    ...(d.featured ? { featured: true } : {}),
    ...(d.phi ? { phi: true } : {}),
    ...(d.internal ? { internal: true } : {}),
    ...(d.simple ? { simple: true } : {}),
    ...(d.cats ? { categories: d.cats.split(/\s+/).filter(Boolean) } : {}),
    ...(d.teams ? { teams: d.teams.split(/\s+/).filter(Boolean) } : {}),
    ...(d.subs ? { subs: d.subs.split(/\s+/).filter(Boolean) } : {}),
    ...(d.also?.length ? { also: d.also } : {}),
    ...(d.kit ? { kit: d.kit } : {}),
    ...(d.seasons?.length ? { seasons: d.seasons } : {}),
    ...(d.added ? { added: d.added } : {}),
    ...(d.kind ? { kind: d.kind } : {}),
    ...(breaks && d.comes !== "multi" ? { breaks } : {}),
    schema: {
      v: 1,
      title: name,
      ...(d.intro ? { intro: d.intro } : {}),
      pages,
      submit: d.submit ?? "Submit",
      end,
      ...(d.cover ? { cover: d.cover } : {}),
      ...(say ? { say } : {}),
      ...(d.mode === "screens" ? { one: true as const } : {}),
      ...(d.resume ? { resume: true as const } : {}),
      ...(d.copy ? { copy: true as const } : {}),
    },
  };
}

/**
 * A simple form (docs/template-wave3-plan.md Part 2): one page, 3 to 6 questions, no welcome screen, logic or payment.
 * `cats` and `teams` are space-separated ids.
 */
export const quick = (
  id: string,
  industry: Industry,
  name: string,
  tags: UseCase[],
  blurb: string,
  cats: string,
  teams: string,
  fields: Draft[],
  submit: string,
  end: FormEnd | [string, string],
  more: Partial<Def> = {},
): FormTemplate => tpl(id, industry, name, tags, blurb, { cats, teams, added: "2026-11-08", simple: true, fields, submit, end, ...more });

/** A template with its pages named beside their questions (wave 5): `fresh("faith.x", "faith", "X", ["order"], "…", "order", "volunteers", [["Your order", products(…)]], "Order", ["Thanks", "…"])`. */
export const fresh = (
  id: string,
  industry: Industry,
  name: string,
  tags: UseCase[],
  blurb: string,
  cats: string,
  teams: string,
  parts: NonNullable<Def["parts"]>,
  submit: string,
  end: FormEnd | [string, string],
  more: Partial<Def> = {},
): FormTemplate => tpl(id, industry, name, tags, blurb, { cats, teams, added: "2026-12-22", parts, submit, end, ...more });

export const THANKS = (when = "within one business day"): [string, string] => ["Thanks, we got it", `We'll get back to you ${when}.`];
