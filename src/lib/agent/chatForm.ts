// A form in Tia's chat (docs/tia-data-plan.md Part 4). A tool answers with one in place of a result; it's kept with the
// chat (agent_chats.pending.form), drawn by ChatForm.tsx, and its answers are checked here against the kept form, never
// one the browser sends. Pure, so the server, the app and the tests share it.

import { customValue, optionsOf, type CustomField, type Option } from "../records/fields.ts";

export const FORM_KINDS = ["text", "long_text", "email", "phone", "url", "number", "date", "select", "multi_select", "checkbox"] as const;
export type FormKind = (typeof FORM_KINDS)[number];
export type FormValue = string | string[];
export type FormValues = Record<string, FormValue>;
export type FormField = { key: string; label: string; type: FormKind; required?: boolean; options?: Option[]; value?: FormValue };
/** `ok`: the button's word. */
export type FormSpec = { title: string; ok: string; fields: FormField[] };

export const MAX_FIELDS = 12;
const MAX_OPTIONS = 50;
const LABEL = 80;
const TEXT = 500;
const LONG = 4000;
/** What a chat never asks for: a login, a card or an ID number. */
const SECRET = /pass\s?(?:word|code|phrase)|\b(?:cvv|cvc|ssn)\b|(?:card|passport|social security|driver'?s licen[cs]e|bank account) (?:number|no\b)|security code|(?:api|secret|private) key|\biban\b/i;

const KINDS: ReadonlySet<unknown> = new Set(FORM_KINDS);
const line = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max).trim() : "");
const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : typeof v === "string" && v ? [v] : []);
/** "Start date" is start_date. */
const keyOf = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40) || "field";

/** One answer in its field's type, as text; undefined when it can't be read. Blank is "". */
function answer(f: Pick<FormField, "type" | "options">, raw: unknown): FormValue | undefined {
  if (f.type === "multi_select") {
    const all = optionsOf(f);
    const picked = list(raw).map((v) => all.find((o) => o.value === v || o.label.toLowerCase() === v.trim().toLowerCase())?.value);
    return picked.includes(undefined) ? undefined : ([...new Set(picked)] as string[]);
  }
  const s = raw === null || raw === undefined ? "" : String(raw).trim();
  if (!s) return "";
  if (f.type === "text") return s.slice(0, TEXT);
  if (f.type === "long_text") return s.slice(0, LONG);
  const v = customValue({ type: f.type, options: f.options ?? [] }, s);
  if (v === undefined) return undefined;
  return f.type === "checkbox" ? (v ? "yes" : "no") : String(v);
}

const WRONG: Partial<Record<FormKind, string>> = { number: "Enter a number", date: "Enter a date, such as 2027-03-31", email: "Enter a valid email", url: "Enter a link, such as acme.com", select: "Select one of the choices", multi_select: "Select from the choices", checkbox: "Select yes or no" };
const blank = (v: FormValue) => (Array.isArray(v) ? !v.length : !v);

/** The form Tia asked for, checked, or what's wrong with it in words she can act on. */
export function readForm(args: Record<string, unknown>): { form: FormSpec } | { error: string } {
  const title = line(args.title, LABEL);
  if (!title) return { error: "Give the form a title." };
  const given = (Array.isArray(args.fields) ? args.fields : []).filter((f): f is Record<string, unknown> => !!f && typeof f === "object");
  if (!given.length) return { error: "Give the form at least one field." };
  if (given.length > MAX_FIELDS) return { error: `Ask for ${MAX_FIELDS} things at most. Leave out what you can find or guess.` };
  const fields: FormField[] = [];
  for (const g of given) {
    const label = line(g.label, LABEL);
    if (!label) return { error: "Every field needs a label." };
    if (SECRET.test(label)) return { error: `A chat can't ask for "${label}". Say where in the app to enter it.` };
    const type = (KINDS.has(g.type) ? g.type : "text") as FormKind;
    const options = (Array.isArray(g.options) ? g.options : []).map((o) => line(o, LABEL)).filter(Boolean);
    const pick = type === "select" || type === "multi_select";
    if (pick && (options.length < 2 || options.length > MAX_OPTIONS)) return { error: `${label}: give 2 to ${MAX_OPTIONS} options.` };
    let key = keyOf(label);
    while (fields.some((f) => f.key === key)) key += "_2";
    const field: FormField = { key, label, type, ...(g.required === true ? { required: true } : {}), ...(pick ? { options: [...new Set(options)].map((o) => ({ value: o, label: o })) } : {}) };
    const value = answer(field, g.value);
    fields.push({ ...field, ...(value !== undefined && !blank(value) ? { value } : {}) });
  }
  return { form: { title, ok: "Continue", fields } };
}

/** What the person filled in, checked against the kept form. */
export function readAnswers(form: FormSpec, raw: unknown): { values: FormValues } | { error: string } {
  const given = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const values: FormValues = {};
  for (const f of form.fields) {
    const v = answer(f, given[f.key]);
    if (v === undefined) return { error: `${f.label}: ${WRONG[f.type] ?? "Check this value"}.` };
    if (f.required && blank(v)) return { error: `Enter ${f.label.toLowerCase()}.` };
    values[f.key] = v;
  }
  return { values };
}

/** The answers as the person's message to Tia. What they left blank is said too, so she doesn't guess it. */
export function answersText(form: FormSpec, values: FormValues): string {
  const said = form.fields.flatMap((f) => {
    const v = values[f.key] ?? "";
    if (blank(v)) return [];
    const words = f.options ? list(v).map((x) => f.options!.find((o) => o.value === x)?.label ?? x) : f.type === "checkbox" ? [v === "yes" ? "Yes" : "No"] : list(v);
    return [`${f.label}: ${words.join(", ")}`];
  });
  const left = form.fields.filter((f) => blank(values[f.key] ?? "")).map((f) => f.label);
  return [form.title, ...said, ...(left.length ? [`Left blank: ${left.join(", ")}`] : [])].join("\n");
}

const KIND_OF: Partial<Record<CustomField["type"], FormKind>> = { long_text: "long_text", number: "number", currency: "number", percent: "number", rating: "number", date: "date", select: "select", multi_select: "multi_select", checkbox: "checkbox", url: "url", email: "email", phone: "phone", text: "text", datetime: "text" };
/** One of the team's own fields in a form; null for a kind a form can't hold (a teammate, a linked record). */
export function customField(f: CustomField, key: string, value: unknown): FormField | null {
  const type = KIND_OF[f.type];
  if (!type) return null;
  const pick = type === "select" || type === "multi_select";
  const v = value === null || value === undefined ? "" : Array.isArray(value) ? value.map(String) : type === "checkbox" ? (value === true || value === "true" ? "yes" : "no") : String(value);
  return { key, label: f.label, type, ...(f.required ? { required: true } : {}), ...(pick ? { options: optionsOf(f) } : {}), ...(blank(v) ? {} : { value: v }) };
}
