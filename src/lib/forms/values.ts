// Checking a visitor's answers against the form (docs/form-builder.md Part 6). The browser runs this to show errors
// as people type; the server runs it again on every submit and trusts nothing the browser sent. Answers to fields
// that rules hid are dropped. Runs in the browser and on the server.

import { FREE_TOP } from "../email/freeTop.ts";
import { clip } from "../text.ts";
import { COUNTRY_CODES } from "./countries.ts";
import { ADDRESS_PARTS, allFields, FILE_ANSWER, isChoice, isContent, nextStep, numberOf, optionsFor, visibility, withCalcs, type Choice, type Field, type FieldKey, type Form, type RunCtx } from "./schema.ts";

export type Answers = Record<string, unknown>;
/** One clean answer: a value, a list, or for an address, a grid, a date range or group rows, words by part. */
export type Value = string | number | boolean | string[] | Record<string, string> | Record<string, string>[];
export type Checked = {
  /** Clean answers by field key, ready to save on the submission. */
  values: Partial<Record<FieldKey, Value>>;
  /** Errors by field id. */
  errors: Record<string, string>;
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Whether it's a day that exists: "2026-02-31" isn't. */
function realDay(v: string): boolean {
  const t = DATE.test(v) && v >= "1000" ? Date.parse(v) : NaN;
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v;
}
// Characters nobody sees: spaces, zero-width marks and text-direction marks.
const UNSEEN = /[\s\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
const unseen = (s: string) => !s.replace(UNSEEN, "");
// A public host: acme.com, xn--mnchen-3ya.de or an IPv4 address. Not "." or "a..b".
const HOST = /^(([a-z0-9_]([a-z0-9_-]*[a-z0-9_])?\.)+([a-z]{2,63}|xn--[a-z0-9-]+)|\d{1,3}(\.\d{1,3}){3})$/i;
/** An extension after a phone number: "ext 5", "x5" or "#5". */
const EXT = /\s*(ext\.?|extension|x|#)\s*\d{1,6}$/i;
const COUNTRY = new Set(COUNTRY_CODES);
const MAX = 5000;

/** A website someone typed, as a full https address, or null. */
export function cleanWebsite(raw: string): string | null {
  const v = raw.trim();
  if (!v || /\s/.test(v)) return null;
  try {
    const u = new URL(/^[a-z]+:\/\//i.test(v) ? v : `https://${v}`);
    if (!/^https?:$/.test(u.protocol) || u.username || u.password || !HOST.test(u.hostname)) return null;
    return u.href.slice(0, 1000);
  } catch {
    return null;
  }
}

/** An "Other" answer: the visitor's own words after the prefix. */
export const OTHER = "Other: ";
const isOther = (f: Field, v: string) => !!f.other && v.startsWith(OTHER) && v.length > OTHER.length && v.length <= OTHER.length + 200;

function one(f: Field, raw: unknown, opts: Choice[]): { value?: Value; error?: string } {
  const r = base(f, raw, opts);
  // A field's own words for a failed check win over the default ones.
  return r.error && f.valid?.message ? { error: f.valid.message } : r;
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const obj = (raw: unknown): Record<string, unknown> => (raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {});
const words = (v: unknown, n = 200) => (typeof v === "string" ? (unseen(v) ? "" : clip(v.trim(), n)) : typeof v === "number" ? String(v) : "");

/** Whether an answer says nothing: no value, an empty list, or parts and rows with nothing typed in them. */
export const isBlank = (x: unknown): boolean => (x && typeof x === "object" ? Object.values(x).every(isBlank) : x === undefined || x === null || (typeof x === "string" && unseen(x)));

/** The answers that are more than one value. Missing parts make no value, so "required" catches them. */
function structured(f: Field, raw: unknown, opts: Choice[]): { value?: Value; error?: string } | null {
  const c = f.valid ?? {};
  switch (f.type) {
    case "ranking": {
      if (!Array.isArray(raw) || !raw.length) return {};
      const list = raw.map(String);
      const want = opts.map((o) => o.value);
      return list.length === want.length && new Set(list).size === list.length && list.every((x) => want.includes(x)) ? { value: list } : { error: "Rank every option." };
    }
    case "address": {
      const o = obj(raw);
      const v: Record<string, string> = {};
      for (const k of ADDRESS_PARTS) if (words(o[k])) v[k] = words(o[k]);
      if (!Object.keys(v).length) return {};
      return v.line1 && v.city && v.country ? { value: v } : { error: "Fill in the street, city and country." };
    }
    case "grid": {
      const o = obj(raw);
      const rows = f.grid?.rows ?? [];
      const cols = new Set((f.grid?.cols ?? []).map((x) => x.value));
      const v: Record<string, string> = {};
      for (const r of rows) {
        const a = words(o[r.value]);
        if (!a) continue;
        if (!cols.has(a)) return { error: "Select from the columns." };
        v[r.value] = a;
      }
      if (!Object.keys(v).length) return {};
      return Object.keys(v).length === rows.length ? { value: v } : { error: "Answer every row." };
    }
    case "time": {
      const t = words(raw, 5);
      return !t ? {} : TIME.test(t) ? { value: t } : { error: "Enter a time." };
    }
    case "daterange": {
      const o = obj(raw);
      const from = words(o.from, 10);
      const to = words(o.to, 10);
      if (!from && !to) return {};
      if (!realDay(from) || !realDay(to)) return { error: "Select both dates." };
      if (to < from) return { error: "The end date must be after the start date." };
      if (c.earliest && from < c.earliest) return { error: `Select ${c.earliest} or later.` };
      if (c.latest && to > c.latest) return { error: `Select ${c.latest} or earlier.` };
      return { value: { from, to } };
    }
    case "group": {
      const g = f.group;
      if (!g || !Array.isArray(raw)) return {};
      const rows: Record<string, string>[] = [];
      for (const r of raw.slice(0, g.max + 1)) {
        const o = obj(r);
        // A row left blank isn't a row.
        if (isBlank(o)) continue;
        const row: Record<string, string> = {};
        for (const sf of g.fields) {
          const x = base(sf, o[sf.id], sf.options ?? []);
          if (x.error) return { error: `${sf.label}: ${x.error}` };
          if (x.value !== undefined && x.value !== "") row[sf.id] = String(x.value);
          else if (sf.required) return { error: `Fill in ${sf.label.toLowerCase()} on every row.` };
        }
        if (Object.keys(row).length) rows.push(row);
      }
      if (rows.length > g.max) return { error: `Up to ${g.max} rows.` };
      if (!rows.length) return {};
      if (g.min && rows.length < g.min) return { error: `Add at least ${g.min}.` };
      return { value: rows };
    }
    case "signature": {
      const t = words(raw, 200);
      return !t ? {} : FILE_ANSWER.test(t) ? { value: t } : { error: "Sign again." };
    }
    case "sum": {
      // Points spread over the options: whole numbers, none below zero, adding up to the total.
      const o = obj(raw);
      const v: Record<string, string> = {};
      let n = 0;
      for (const x of opts) {
        const t = words(o[x.value], 12);
        if (!t) continue;
        const k = Number(t);
        if (!Number.isInteger(k) || k < 0) return { error: "Use whole numbers." };
        if (k) v[x.value] = String(k);
        n += k;
      }
      if (!n) return {};
      const total = f.total ?? 100;
      return n === total ? { value: v } : { error: `The points add up to ${total} (now ${n}).` };
    }
    case "range": {
      const o = obj(raw);
      const from = Number(words(o.from, 20)), to = Number(words(o.to, 20));
      if (words(o.from) === "" && words(o.to) === "") return {};
      if (!Number.isFinite(from) || !Number.isFinite(to)) return { error: "Select a minimum and a maximum." };
      if (to < from) return { error: "The maximum must be greater than the minimum." };
      if ((c.min !== undefined && from < c.min) || (c.max !== undefined && to > c.max)) return { error: `Stay between ${c.min} and ${c.max}.` };
      return { value: { from: String(from), to: String(to) } };
    }
    case "table": {
      // Each cell by row and column: "Row: Column".
      const o = obj(raw);
      const v: Record<string, string> = {};
      for (const r of f.grid?.rows ?? []) for (const col of f.grid?.cols ?? []) {
        const t = words(o[`${r.value}: ${col.value}`], 500);
        if (t) v[`${r.value}: ${col.value}`] = t;
      }
      return Object.keys(v).length ? { value: v } : {};
    }
    case "slots": {
      // The times that work on each row (a day), many per row.
      const o = obj(raw);
      const cols = new Set((f.grid?.cols ?? []).map((x) => x.value));
      const v: Record<string, string> = {};
      for (const r of f.grid?.rows ?? []) {
        const picked = (Array.isArray(o[r.value]) ? (o[r.value] as unknown[]) : String(o[r.value] ?? "").split("|")).map((x) => String(x).trim()).filter(Boolean);
        if (picked.some((x) => !cols.has(x))) return { error: "Select from the times shown." };
        if (picked.length) v[r.value] = [...new Set(picked)].join("|");
      }
      return Object.keys(v).length ? { value: v } : {};
    }
    case "products": {
      const o = obj(raw);
      const v: Record<string, string> = {};
      for (const x of opts) {
        const t = words(o[x.value], 6);
        if (!t || t === "0") continue;
        const k = Number(t);
        if (!Number.isInteger(k) || k < 0 || k > 999) return { error: "Enter a quantity, up to 999." };
        v[x.value] = String(k);
      }
      return Object.keys(v).length ? { value: v } : {};
    }
  }
  return null;
}

function base(f: Field, raw: unknown, opts: Choice[]): { value?: Value; error?: string } {
  const c = f.valid ?? {};
  const st = structured(f, raw, opts);
  if (st) return st;
  if (f.type === "checkbox") return { value: raw === true || raw === "true" || raw === "on" };
  if (f.type === "multi") {
    const list = (Array.isArray(raw) ? raw : raw === undefined || raw === null || raw === "" ? [] : [raw]).map(String);
    const ok = new Set(opts.map((o) => o.value));
    if (list.some((v) => !ok.has(v) && !isOther(f, v))) return { error: "Select from the list." };
    const all = [...new Set(list)];
    // "None of these" with another pick: the other pick is what they have.
    const none = new Set(opts.filter((o) => o.none).map((o) => o.value));
    const value = all.some((v) => !none.has(v)) ? all.filter((v) => !none.has(v)) : all.slice(0, none.size ? 1 : undefined);
    if (value.length && c.min !== undefined && value.length < c.min) return { error: `Select at least ${c.min}.` };
    if (c.max !== undefined && value.length > c.max) return { error: `Select up to ${c.max}.` };
    // A pick that needs another (a module that only works with another one) needs that one picked too.
    for (const o of opts) {
      const miss = value.includes(o.value) ? o.needs?.find((n) => !value.includes(n)) : undefined;
      if (miss !== undefined) return { error: `${o.label} needs ${opts.find((x) => x.value === miss)?.label ?? miss}.` };
    }
    return { value };
  }
  const v = typeof raw === "string" ? (unseen(raw) ? "" : clip(raw.trim(), MAX)) : typeof raw === "number" ? String(raw) : "";
  if (!v) return {};
  const chars = (out: string) => {
    if (c.min !== undefined && out.length < c.min) return { error: `Use at least ${c.min} characters.` };
    if (c.max !== undefined && out.length > c.max) return { error: `Use up to ${c.max} characters.` };
    return { value: out };
  };
  switch (f.type) {
    case "email": {
      if (!EMAIL.test(v) || v.length > 320) return { error: "Enter a valid email." };
      const domain = v.split("@")[1]!.toLowerCase();
      if (c.domains?.length && !c.domains.some((d) => domain === d || domain.endsWith(`.${d}`))) return { error: "Use an email at an allowed company domain." };
      // A work email field refuses common free mail right away, on its own page (the server checks the full list).
      if (f.check === "work_email" && FREE_TOP.has(domain)) return { error: "Use your work email." };
      return { value: v };
    }
    case "phone": {
      const number = v.replace(EXT, "");
      const digits = number.replace(/\D/g, "");
      return digits.length >= 6 && digits.length <= 16 && /^\(?\+?[\d\s().-]+$/.test(number) ? { value: v.slice(0, 50) } : { error: "Enter a valid phone number." };
    }
    case "number":
    case "rating": {
      const n = numberOf(v);
      if (n === null) return { error: "Enter a number." };
      if (f.type === "rating") {
        const scale = f.rating?.scale ?? 5;
        const low = f.rating?.zero ? 0 : 1;
        return Number.isInteger(n) && n >= low && n <= scale ? { value: n } : { error: `Select ${low} to ${scale}.` };
      }
      if (c.min !== undefined && n < c.min) return { error: `Enter ${c.min} or more.` };
      if (c.max !== undefined && n > c.max) return { error: `Enter ${c.max} or less.` };
      if (c.step && Math.abs(n / c.step - Math.round(n / c.step)) > 1e-9) return { error: `Use steps of ${c.step}.` };
      return { value: n };
    }
    case "date": {
      if (f.ui === "birth") {
        // A real day, in the past where they are (some places are a day ahead), and within a lifetime.
        const t = Date.parse(v);
        if (!realDay(v)) return { error: "Enter the full date, with a four-digit year." };
        if (t > Date.now() + 14 * 36e5) return { error: "Enter a date in the past." };
        if (Number(v.slice(0, 4)) < new Date().getUTCFullYear() - 120) return { error: "Check the year." };
      }
      if (!realDay(v)) return { error: "Enter a date." };
      if (c.earliest && v < c.earliest) return { error: `Select ${c.earliest} or later.` };
      if (c.latest && v > c.latest) return { error: `Select ${c.latest} or earlier.` };
      const day = new Date(`${v}T00:00:00Z`).getUTCDay();
      if (c.weekdays && (day === 0 || day === 6)) return { error: "Select a weekday." };
      return { value: v };
    }
    case "file":
      // The upload route checked the file; this is its token, attached to the submission when it's saved.
      return FILE_ANSWER.test(v) ? { value: v } : { error: "Upload the file again." };
    case "url": {
      const u = cleanWebsite(v);
      if (u && c.https && !u.startsWith("https://")) return { error: "Use a link that starts with https://." };
      return u ? chars(u) : { error: "Enter a website like acme.com." };
    }
    case "choice":
    case "dropdown":
      return opts.some((o) => o.value === v) || isOther(f, v) ? { value: v } : { error: "Select from the list." };
    case "country":
      return COUNTRY.has(v.toUpperCase()) ? { value: v.toUpperCase() } : { error: "Select a country." };
    case "textarea":
      return chars(v);
    default:
      return chars(clip(v, 1000));
  }
}

/**
 * Check answers keyed by field id. `hidden` holds the values hidden fields picked up on the page (by field id).
 * Only fields on the given steps are checked; pass every step for a whole submit.
 */
/**
 * Check answers. `known`: field ids the form hid because enrichment already knows them (fill before submit); they
 * count as not shown, so they're neither required nor kept.
 */
export function checkAnswers(form: Form, answers: Answers, opts: { hidden?: Record<string, string>; steps?: number[]; known?: Set<string> } & RunCtx = {}): Checked {
  const ctx: RunCtx = { today: opts.today, regions: opts.regions };
  // Calcs are worked out here from the answers; whatever the browser sent for one is never read.
  const all = withCalcs(form, answers, ctx);
  const { shown, required } = visibility(form, answers, ctx);
  const onSteps = new Set((opts.steps ? opts.steps.map((i) => form.steps[i]).filter(Boolean) : form.steps).flatMap((s) => s.fields.map((f) => f.id)));
  // Steps a skip jumped over count as not shown: nothing on them is required or kept.
  const path = stepPath(form, answers, ctx);
  const skipped = new Set(form.steps.filter((_, i) => !path.includes(i)).flatMap((s) => s.fields.map((f) => f.id)));
  const out: Checked = { values: {}, errors: {} };
  for (const f of allFields(form)) {
    if (isContent(f.type)) continue;
    if (f.type === "hidden") {
      const hv = opts.hidden?.[f.id];
      if (typeof hv === "string" && hv.trim()) out.values[f.key] = clip(hv.trim(), 500);
      continue;
    }
    if (!shown.has(f.id) || skipped.has(f.id) || opts.known?.has(f.id)) continue;
    if (f.type === "calc") {
      if (typeof all[f.id] === "number") out.values[f.key] = all[f.id] as number;
      continue;
    }
    const r = one(f, answers[f.id], optionsFor(f, answers, ctx));
    if (onSteps.has(f.id)) {
      if (r.error) out.errors[f.id] = r.error;
      else if (required.has(f.id) && (r.value === undefined || r.value === false || (Array.isArray(r.value) && !r.value.length)))
        out.errors[f.id] = f.valid?.requiredMessage ?? (f.type === "checkbox" ? "Select this checkbox to continue." : isChoice(f.type) || f.type === "country" || f.type === "rating" ? "Select one." : "This field is required.");
    }
    if (r.value !== undefined && !r.error && !(Array.isArray(r.value) && !r.value.length)) out.values[f.key] = r.value;
  }
  return out;
}

/** The contact fields in a set of clean answers (before the server cleans the email, phone and website). */
export function contactParts(values: Checked["values"]) {
  const s = (k: FieldKey) => (typeof values[k] === "string" ? (values[k] as string) : undefined);
  let first = s("first_name");
  let last = s("last_name");
  const full = s("name");
  if (full && !first && !last) {
    const parts = full.split(/\s+/);
    first = parts[0];
    last = parts.length > 1 ? parts.slice(1).join(" ") : undefined;
  }
  const fields: Record<string, string | number | boolean | string[]> = {};
  for (const [k, v] of Object.entries(values)) if (k.startsWith("f.") && v !== undefined) fields[k.slice(2)] = v as string;
  return {
    email: s("email"),
    first_name: first?.slice(0, 100),
    last_name: last?.slice(0, 100),
    title: s("title")?.slice(0, 200),
    phone: s("phone"),
    company_name: s("company")?.slice(0, 200),
    website: s("website"),
    country: s("country"),
    region: s("region")?.slice(0, 100),
    fields,
  };
}

/** The steps a visitor goes through given the answers, following each step's skip. */
export function stepPath(form: Form, answers: Answers, ctx: RunCtx = {}): number[] {
  const path: number[] = [];
  for (let i = 0; i < form.steps.length && path.length <= form.steps.length; i = nextStep(form, i, answers, ctx)) path.push(i);
  return path;
}
