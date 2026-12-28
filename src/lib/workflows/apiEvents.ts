// Events from the API (docs/transactional-newsletter-v4-plan.md T10): POST /api/v1/events checks the body here, then
// api_event_add (206) keeps the event on the person's activity and starts each live workflow with an Event trigger
// for its name. Runs anywhere.

import type { FieldError } from "../api/errors.ts";
import { extrasOf, fromNameOf, type TxExtras } from "../emails/txInput.ts";

export type EventCall = { event: string; email: string; properties: Record<string, unknown>; fields: Record<string, unknown>; addContact: boolean; /** The person agreed to emails, and how (248). */ consent: Consent | null; key: string | null; /** For a transactional workflow's first email (233). */ extras: TxExtras & { optional?: boolean; fromName?: string } };
/** `opt_in`: they asked for emails. `soft_opt_in`: a customer who was told and could say no. */
export type Consent = "opt_in" | "soft_opt_in";
export type EventProblem = { status: number; code: string; message: string; field?: string; errors?: FieldError[]; retryAfterS?: number };

export const EVENT_NAME = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,99}$/;
const MAX_JSON = 10_000;

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** The body as sent ({ event, email, properties, fields, add_contact, idempotency_key }), or what's wrong with it. */
export function checkEvent(b: Record<string, unknown>, header: string | null): EventCall | EventProblem {
  const event = typeof b.event === "string" ? b.event.trim() : typeof b.name === "string" ? b.name.trim() : "";
  if (!event) return { status: 400, code: "missing_event", message: "The event name is required.", field: "event" };
  if (!EVENT_NAME.test(event)) return { status: 400, code: "invalid_event", message: "Event names use letters, numbers, dots, dashes and underscores, up to 100.", field: "event" };
  const email = typeof b.email === "string" ? b.email.trim().toLowerCase() : "";
  if (!email) return { status: 400, code: "missing_email", message: "The contact's email is required.", field: "email" };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 254) return { status: 400, code: "invalid_email", message: "Check the email address.", field: "email" };
  const properties = b.properties ?? b.event_properties ?? {};
  if (!isObject(properties) || JSON.stringify(properties).length > MAX_JSON) return { status: 400, code: "invalid_properties", message: "properties must be an object under 10 KB.", field: "properties" };
  const fields = b.fields ?? {};
  if (!isObject(fields) || JSON.stringify(fields).length > MAX_JSON) return { status: 400, code: "invalid_fields", message: "fields must be an object under 10 KB.", field: "fields" };
  if (b.add_contact !== undefined && typeof b.add_contact !== "boolean") return { status: 400, code: "invalid_add_contact", message: "add_contact must be true or false.", field: "add_contact" };
  const consent = b.consent ?? null;
  if (consent !== null && consent !== "opt_in" && consent !== "soft_opt_in") return { status: 400, code: "invalid_consent", message: "consent must be opt_in or soft_opt_in.", field: "consent" };
  const rawKey = typeof b.idempotency_key === "string" ? b.idempotency_key : header;
  const key = rawKey?.trim().slice(0, 200) || null;
  const errors: FieldError[] = [];
  // `optional`: a tip people can do without (255), so a complaint about it never stops a code.
  if (b.optional !== undefined && b.optional !== null && typeof b.optional !== "boolean") errors.push({ field: "optional", message: "Must be true or false." });
  const extras = { ...extrasOf(b, errors), optional: b.optional === true || undefined, fromName: fromNameOf(b.from_name, errors) };
  if (errors.length) return { status: 400, code: "validation_error", message: errors[0]!.message, errors };
  return { event, email, properties, fields, addContact: b.add_contact === true, consent, key, extras };
}

// "missing_data:code,name" as api_event_send (233) raises it, and "rate_limited:2" (seconds).
const MISSING = /missing_data:([A-Za-z0-9_,]+)/;
const LIMITED = /rate_limited:(\d+)/;

/** A database refusal, as the API's answer. Null: one of the sender's own (fromDb in emails/transactional.ts), or unknown. */
export function eventRefusal(message: string): EventProblem | null {
  const gone = MISSING.exec(message)?.[1]?.split(",");
  if (gone) return { status: 400, code: "missing_data", message: `Missing data: ${gone.join(", ")}.`, errors: gone.map((k) => ({ field: `properties.${k}`, message: "Required by the email." })) };
  const wait = LIMITED.exec(message);
  if (wait) return { status: 429, code: "rate_limited", message: "Too many requests. Try again shortly.", retryAfterS: Math.max(1, Number(wait[1])) };
  if (message.includes("workflow_paused")) return { status: 409, code: "workflow_paused", message: "The workflow for this event is paused. Resume it in Workflows.", field: "event" };
  if (message.includes("transactional_only")) return { status: 400, code: "transactional_only", message: "Files, copies, headers, tags and scheduled_at need a live transactional workflow for this event." };
  if (message.includes("email_first")) return { status: 400, code: "email_first", message: "Attachments, copies, headers and tags require a workflow whose first step is a transactional email." };
  if (message.includes("person_not_found")) return { status: 404, code: "person_not_found", message: "No contact has this email. Send add_contact: true to create one.", field: "email" };
  if (message.includes("bad_event_name")) return { status: 400, code: "invalid_event", message: "Check the event name.", field: "event" };
  if (message.includes("bad_email")) return { status: 400, code: "invalid_email", message: "Check the email address.", field: "email" };
  if (message.includes("bad_properties")) return { status: 400, code: "invalid_properties", message: "properties must be an object under 10 KB.", field: "properties" };
  if (message.includes("bad_fields")) return { status: 400, code: "invalid_fields", message: "fields must be an object under 10 KB.", field: "fields" };
  return null;
}
