// Transactional workflows (docs/transactional-workflows.md): which emails of a workflow are transactional, and the
// details the app has to send with the event. The editor, the checks, Publish and the worker all ask here, so what the
// editor shows is what sends. Runs anywhere.

import { emailText } from "../design/email/compile.ts";
import { dataKey, dataTokens } from "./merge.ts";
import type { Body, EmailBody, Step } from "./types.ts";

type EmailStep = Extract<Step, { kind: "email" }>;

/** Whether the workflow is transactional: only one an API event starts can be. */
export const isTx = (b: Pick<Body, "trigger" | "tx">): boolean => b.trigger.kind === "event" && !!b.tx;

/**
 * The emails that go as transactional. An email before any wait answers what the person just did, so it is one unless
 * it's switched off; one after a wait is a follow-up and keeps the marketing rules unless it's switched on.
 */
export function txEmails(b: Pick<Body, "trigger" | "tx" | "steps">): Set<string> {
  const out = new Set<string>();
  if (!isTx(b)) return out;
  const visit = (steps: Step[], waited: boolean): boolean => {
    let w = waited;
    for (const s of steps) {
      if (s.kind === "email" && (s.tx ?? !w)) out.add(s.id);
      if (s.kind === "wait") w = true;
      if (s.kind === "wait_until") {
        visit(s.yes, true);
        visit(s.no, true);
        w = true;
      }
      if (s.kind === "branch") w = [visit(s.yes, w), visit(s.no, w)].some(Boolean) || w;
      if (s.kind === "split") w = [visit(s.a, w), visit(s.b, w)].some(Boolean) || w;
    }
    return w;
  };
  visit(b.steps, false);
  return out;
}

/** Every text of an email a value can go into. */
export const emailWords = (e: EmailBody): string[] => [e.subject, e.preheader, ...(e.doc ? [e.doc.settings.preheader, emailText(e.doc), JSON.stringify(e.doc.sections)] : [...e.paragraphs, e.cta_label, e.cta_url])];

const BUILT_IN = new Set(["unsubscribe_url", "company_address", "preferences_url"]);
const PERSON = new Set(["first_name", "last_name", "company", "title"]);

/** A detail the emails use: what the app calls it, and whether a call without it is refused. */
export type Detail = { key: string; required: boolean };

/** The details the workflow's emails use, the required ones first, each once. */
export function detailsOf(b: Pick<Body, "trigger" | "tx" | "steps">): Detail[] {
  const tx = txEmails(b);
  const by = new Map<string, boolean>();
  const read = (steps: Step[]) => {
    for (const s of steps) {
      if (s.kind === "email")
        for (const t of emailWords(s.email).flatMap((x) => dataTokens(x))) {
          if (BUILT_IN.has(t.key)) continue;
          // A marketing email reads the person's own fields from Audiences; only event.* comes from the call.
          if (!tx.has(s.id) && !t.key.startsWith("event.")) continue;
          const k = dataKey(t.key);
          by.set(k, (by.get(k) ?? false) || (tx.has(s.id) && t.fallback === undefined));
        }
      if (s.kind === "branch" || s.kind === "wait_until") [s.yes, s.no].forEach(read);
      if (s.kind === "split") [s.a, s.b].forEach(read);
    }
  };
  read(b.steps);
  return [...by].map(([key, required]) => ({ key, required })).sort((x, y) => Number(y.required) - Number(x.required));
}

const SAMPLES: Record<string, string> = { first_name: "Ana", last_name: "Silva", company: "Acme", title: "Founder" };
/** A made-up value for a detail: a test send or the example call. */
export function sampleOf(key: string): string {
  if (SAMPLES[key]) return SAMPLES[key];
  if (/code|otp|pin/i.test(key)) return "482913";
  if (/minutes|hours|days|left/i.test(key)) return "10";
  if (/url|link/i.test(key)) return "https://example.com";
  if (/date|day|time|expires/i.test(key)) return "Friday, March 6";
  if (/amount|total|price/i.test(key)) return "$49.00";
  if (/email/i.test(key)) return "ana@example.com";
  if (/number|count|_id$|^id$|order/i.test(key)) return "1042";
  if (/name/i.test(key)) return "Ana Silva";
  return key.replace(/_/g, " ");
}

/** A {{…}} no email can fill, like {{order.id}}: it would go out as typed. */
export function brokenFields(texts: string[]): string[] {
  const out = new Set<string>();
  for (const t of texts) {
    const good = new Set(dataTokens(t).map((x) => x.start));
    for (const m of t.matchAll(/\{\{[^{}\n]{0,120}\}\}/g)) if (!good.has(m.index!)) out.add(m[0]);
  }
  return [...out];
}

/** The call that starts the workflow, as the app sends it. */
export function exampleCall(b: Pick<Body, "trigger" | "tx" | "steps">): { event: string; email: string; properties?: Record<string, string> } {
  const name = b.trigger.kind === "event" ? b.trigger.name : "";
  const d = detailsOf(b).filter((x) => x.required || !PERSON.has(x.key));
  return { event: name || "event_name", email: "ana@example.com", ...(d.length ? { properties: Object.fromEntries(d.map((x) => [x.key, sampleOf(x.key)])) } : {}) };
}

export type { EmailStep };
