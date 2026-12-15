// Events from the API (docs/transactional-newsletter-v4-plan.md T10): POST /api/v1/events checks the body here, then
// api_event_add (206) keeps the event on the person's activity and starts each live workflow with an Event trigger
// for its name. Runs anywhere.

export type EventCall = { event: string; email: string; properties: Record<string, unknown>; fields: Record<string, unknown>; addContact: boolean; key: string | null };
export type EventProblem = { status: number; code: string; message: string; field?: string };

export const EVENT_NAME = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,99}$/;
const MAX_JSON = 10_000;

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** The body as sent ({ event, email, properties, fields, add_contact, idempotency_key }), or what's wrong with it. */
export function checkEvent(b: Record<string, unknown>, header: string | null): EventCall | EventProblem {
  const event = typeof b.event === "string" ? b.event.trim() : typeof b.name === "string" ? b.name.trim() : "";
  if (!event) return { status: 400, code: "missing_event", message: "Send the event's name.", field: "event" };
  if (!EVENT_NAME.test(event)) return { status: 400, code: "invalid_event", message: "Event names use letters, numbers, dots, dashes and underscores, up to 100.", field: "event" };
  const email = typeof b.email === "string" ? b.email.trim().toLowerCase() : "";
  if (!email) return { status: 400, code: "missing_email", message: "Send the person's email.", field: "email" };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 254) return { status: 400, code: "invalid_email", message: "Check the email address.", field: "email" };
  const properties = b.properties ?? b.event_properties ?? {};
  if (!isObject(properties) || JSON.stringify(properties).length > MAX_JSON) return { status: 400, code: "invalid_properties", message: "properties must be an object under 10 KB.", field: "properties" };
  const fields = b.fields ?? {};
  if (!isObject(fields) || JSON.stringify(fields).length > MAX_JSON) return { status: 400, code: "invalid_fields", message: "fields must be an object under 10 KB.", field: "fields" };
  if (b.add_contact !== undefined && typeof b.add_contact !== "boolean") return { status: 400, code: "invalid_add_contact", message: "add_contact must be true or false.", field: "add_contact" };
  const rawKey = typeof b.idempotency_key === "string" ? b.idempotency_key : header;
  const key = rawKey?.trim().slice(0, 200) || null;
  return { event, email, properties, fields, addContact: b.add_contact === true, key };
}

/** A database refusal, as the API's answer. */
export function eventRefusal(message: string): EventProblem {
  if (message.includes("person_not_found")) return { status: 404, code: "person_not_found", message: "No one with that email. Send add_contact: true to add them.", field: "email" };
  if (message.includes("bad_event_name")) return { status: 400, code: "invalid_event", message: "Check the event's name.", field: "event" };
  if (message.includes("bad_email")) return { status: 400, code: "invalid_email", message: "Check the email address.", field: "email" };
  if (message.includes("bad_properties")) return { status: 400, code: "invalid_properties", message: "properties must be an object under 10 KB.", field: "properties" };
  if (message.includes("bad_fields")) return { status: 400, code: "invalid_fields", message: "fields must be an object under 10 KB.", field: "fields" };
  return { status: 500, code: "server_error", message: "Couldn't save the event. Try again." };
}
