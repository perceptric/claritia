// A form's questions, and an answer checked on the server (docs/form-fields.md). Runs in the browser and on the
// server; cleaning emails and phones happens after this, in src/lib/forms/submit.ts.

import { customValue, FIELD_KINDS, optionsOf, type CustomField, type FieldKind, type Option } from "../records/fields.ts";

/** One question. `tiles` shows a pick-many field as tool tiles; `sort` names pick-one fields AI fills from the text. */
export type FormField = { key: string; label: string; required?: boolean; tiles?: boolean; sort?: string[] };
export type FormDef = { id: string; name: string; status: "draft" | "live"; fields: FormField[]; button: string; thanks: string; consent: string | null };

/** Contact fields a form can ask for, besides custom ones. */
export const FORM_BUILTINS: { key: string; label: string; kind: FieldKind }[] = [
  { key: "email", label: "Work email", kind: "email" },
  { key: "first_name", label: "First name", kind: "text" },
  { key: "last_name", label: "Last name", kind: "text" },
  { key: "company", label: "Company", kind: "text" },
  { key: "title", label: "Job title", kind: "text" },
  { key: "phone", label: "Phone", kind: "phone" },
  { key: "website", label: "Company website", kind: "text" },
  { key: "country", label: "Country", kind: "text" },
  { key: "region", label: "State or region", kind: "text" },
];

/** Teammates and linked records are for the team, so they never show on a public form. */
export const askable = (f: CustomField) => f.type !== "user" && f.type !== "relation";

export const NEED_MAX = 2000;
export const TILES_SHOWN = 12;
export const MAX_SORT = 3;

/** A question with everything needed to show and check it. */
export type Question = { key: string; label: string; required: boolean; kind: FieldKind; options: Option[]; tiles: boolean; sort: string[] };

/** The questions a form can really ask: ones whose field was deleted or changed since are left out. */
export function questionsOf(fields: FormField[], custom: CustomField[]): Question[] {
  const out: Question[] = [];
  for (const f of fields) {
    const base = { key: f.key, label: f.label, required: f.key === "email" || !!f.required };
    const b = FORM_BUILTINS.find((x) => x.key === f.key);
    if (b) {
      out.push({ ...base, kind: b.kind, options: [], tiles: false, sort: [] });
      continue;
    }
    const c = custom.find((x) => `f.${x.key}` === f.key);
    if (!c || !askable(c) || !FIELD_KINDS.some((k) => k.value === c.type)) continue;
    const sort = c.type === "long_text" ? (f.sort ?? []).filter((k) => custom.some((x) => x.key === k && x.type === "select")).slice(0, MAX_SORT) : [];
    out.push({ ...base, kind: c.type, options: optionsOf(c), tiles: c.type === "multi_select" && !!f.tiles, sort });
  }
  return out;
}

export type Answer = { key: string; label: string; value: string };
export type Checked = { builtins: Record<string, string>; fields: Record<string, string | number | boolean | string[]>; answers: Answer[] };

const WHAT: Partial<Record<FieldKind, string>> = {
  number: "enter a number",
  currency: "enter a number",
  percent: "enter a number",
  date: "enter a date",
  datetime: "enter a date and time",
  url: "enter a web address",
  email: "enter an email",
};

/** Values as the browser sent them, checked against the questions. Unknown keys are ignored. */
export function checkAnswers(questions: Question[], custom: CustomField[], raw: unknown): Checked | { error: string; key: string } {
  const values = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const get = (key: string) => (Object.hasOwn(values, key) ? values[key] : undefined);
  const out: Checked = { builtins: {}, fields: {}, answers: [] };
  for (const q of questions) {
    const bad = (what: string) => ({ error: `${q.label}: ${what}.`, key: q.key });
    const v = get(q.key);

    if (q.kind === "multi_select") {
      const picked = Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string"))] : [];
      const other = q.tiles ? text(get(`${q.key}:other`)).slice(0, 200) : "";
      const none = q.tiles && get(`${q.key}:none`) === "1" && !picked.length && !other;
      if (picked.some((x) => !q.options.some((o) => o.value === x))) return bad("pick from the list");
      if (q.required && !picked.length && !other && !none) return bad("pick at least one");
      if (picked.length) out.fields[q.key.slice(2)] = picked;
      const shown = none ? ["None of these"] : [...picked.map((x) => q.options.find((o) => o.value === x)!.label), ...(other ? [`Other: ${other}`] : [])];
      if (shown.length) out.answers.push({ key: q.key, label: q.label, value: shown.join(", ") });
      continue;
    }

    const s = text(v);
    if (!s) {
      if (q.required) return bad(q.kind === "select" || q.kind === "checkbox" ? "pick one" : "fill this in");
      continue;
    }
    if (q.kind === "long_text" && s.length > NEED_MAX) return bad(`keep it under ${NEED_MAX.toLocaleString("en-US")} characters`);
    if (!q.key.startsWith("f.")) {
      out.builtins[q.key] = s.slice(0, 320);
      out.answers.push({ key: q.key, label: q.label, value: s.slice(0, 320) });
      continue;
    }
    const f = custom.find((x) => `f.${x.key}` === q.key)!;
    const clean = customValue(f, s);
    if (clean === undefined) return bad(WHAT[q.kind] ?? "pick from the list");
    out.fields[f.key] = clean;
    const shown = q.kind === "select" ? (q.options.find((o) => o.value === clean)?.label ?? s) : q.kind === "checkbox" ? (clean ? "Yes" : "No") : String(clean);
    out.answers.push({ key: q.key, label: q.label, value: shown });
  }
  return out;
}

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** The page a form was sent from: its address and campaign tags, and nothing else that was in the link. */
export function pageOf(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 4000) return null;
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    const kept = new URLSearchParams([...u.searchParams].filter(([k]) => /^utm_(source|medium|campaign|term|content)$/.test(k)).map(([k, v]) => [k, v.slice(0, 200)]));
    const qs = kept.toString();
    return `${u.origin}${u.pathname}${qs ? `?${qs}` : ""}`.slice(0, 2000);
  } catch {
    return null;
  }
}

// Ready-made questions ------------------------------------------------------------------------------------------

export const NEED_LABEL = "What do you need help with?";
export const TOOLS_LABEL = "Which tools do you use today?";
/** The pick-many field "Current tools" starts with; the team edits it in Settings › Fields. */
export const STARTER_TOOLS = [
  "HubSpot", "Salesforce", "Pipedrive", "Zoho", "Attio", "Marketo", "Mailchimp", "Klaviyo", "Brevo", "Intercom", "Zendesk", "Slack",
  "Notion", "Airtable", "Zapier", "Google Analytics", "Mixpanel", "Amplitude", "PostHog", "Segment", "Typeform", "Calendly", "Webflow", "WordPress",
];
