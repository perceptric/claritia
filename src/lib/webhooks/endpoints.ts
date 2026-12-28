// The team's webhook endpoints (Settings › Webhooks, 206, T4). Server only. Each event writes one send per endpoint
// in the database and queues a webhook_deliver job. A try signs the saved body with the endpoint's secret and POSTs
// it; every retry sends the same bytes and id, so receivers can drop repeats.

import { safeFetch } from "../safeFetch.ts";
import { createHmac, randomBytes } from "node:crypto";
import { hostIsPrivate } from "../privateNet.ts";
import { seal, unseal } from "../seal.ts";
import { WEBHOOK_EVENTS, type WebhookEvent } from "./events.ts";

export { EVENT_LABEL, isEvent, WEBHOOK_EVENTS, type WebhookEvent } from "./events.ts";

const TIMEOUT_MS = 15_000;
const SECRET_BYTES = 32;
const MS_PER_S = 1000;
const URL_MAX = 2000;
const NOTE_MAX = 120;
const HEAD_BYTES = 2048;
const ERROR_MAX = 300;
const ERROR_HEAD = 200;
/** Retries start at 30 seconds and double up to 7 times, moved by up to 15% either way. */
const FIRST_RETRY_S = 30;
const MAX_DOUBLINGS = 7;
const JITTER = 0.15;
/** At most 6 hours from a Retry-After header. */
const MAX_RETRY_AFTER_S = 21_600;
const HTTP_TIMEOUT = 408;
const HTTP_TOO_EARLY = 425;
const HTTP_TOO_MANY = 429;
const HTTP_SERVER_ERROR = 500;
const HTTP_REDIRECT = 300;
const HTTP_CLIENT_ERROR = 400;
/** The last characters of a secret shown as its hint. */
const HINT_CHARS = 4;
const DOUBLE = 2;
const ZERO = "00000000-0000-0000-0000-000000000000";
const SAMPLE_PERSON = { id: ZERO, email: "ada@example.com", first_name: "Ada", last_name: "Park", title: null, phone: null, country: "US", timezone: "America/New_York", source: "api", fields: { plan: "pro" } };

/** The signature header: t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<body>">, as form webhooks sign. */
export const signature = (secret: string, body: string, at: number) => `t=${at},v1=${createHmac("sha256", secret).update(`${at}.${body}`).digest("hex")}`;

/** A new signing secret: whsec_ and 32 random bytes. */
export const newSecret = () => `whsec_${randomBytes(SECRET_BYTES).toString("base64url")}`;

type Checked = { url: string | null; events: WebhookEvent[] | null; description: string | null; active: boolean | null };

/** The address as typed, checked: an https address with no name or password in it. */
function checkUrl(raw: unknown): { url: string } | { error: string } {
  let u: URL;
  try {
    u = new URL(String(raw).trim());
  } catch {
    return { error: "Enter the full address, starting with https://." };
  }
  if (u.protocol !== "https:") return { error: "Webhooks need an https:// address." };
  if (u.username || u.password) return { error: "Remove the username and password from the URL." };
  if (u.href.length > URL_MAX) return { error: "That address is too long." };
  return { url: u.href };
}

/** An endpoint as typed: an https address, at least one event and an optional note. Events no longer offered are dropped. */
export function checkEndpoint(raw: unknown): Checked | { error: string } {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const url = r.url === undefined ? null : checkUrl(r.url);
  if (url && "error" in url) return url;
  let events: WebhookEvent[] | null = null;
  if (r.events !== undefined) {
    if (!Array.isArray(r.events)) return { error: "Select at least one event." };
    events = WEBHOOK_EVENTS.filter((e) => (r.events as unknown[]).includes(e));
    if (!events.length) return { error: "Select at least one event." };
  }
  const description = r.description === undefined ? null : String(r.description ?? "").trim().slice(0, NOTE_MAX);
  const active = typeof r.active === "boolean" ? r.active : null;
  return { url: url?.url ?? null, events, description, active };
}

/** The sealed address and secret, and what's safe to show of them. */
export function sealEndpoint(url: string, secret: string, key?: string) {
  return { sealed: seal(JSON.stringify({ url, secret }), key), host: new URL(url).host, hint: secret.slice(-HINT_CHARS) };
}
export const openEndpoint = (sealed: string, key?: string) => JSON.parse(unseal(sealed, key)) as { url: string; secret: string };

/** A send's body: the events of 206 carry `type` (the same as `event`) and their own data. */
export type Body = { id: string; event: string; type?: string; created_at: string; workspace_id: string; test: boolean; data: Record<string, unknown> };

export type Taken = {
  id: string;
  event: string;
  body: Body;
  frozen: boolean;
  attempts: number;
  active: boolean;
  sealed: string;
  /** From 127: the hook's id, the app that made it ("app" when a person did), and the fill a fill send is for. */
  endpoint_id?: string;
  via?: string;
  submission_id?: string | null;
};

/** How a POST went, with the first 2 KB of the answer (`head`) when there was one. */
export type SendResult =
  | { status: "done"; code: number; head?: string }
  | { status: "retry"; code: number | null; error: string; retryAfterS?: number; head?: string }
  | { status: "failed"; code: number | null; error: string; head?: string };

async function headOf(res: Response): Promise<string> {
  try {
    return (await res.text()).slice(0, HEAD_BYTES);
  } catch {
    return "";
  }
}

/**
 * When a failed try goes again (T4): 30 s, then 1, 2, 4, 8, 16, 32 and 64 minutes, each moved by up to 15% either way
 * so many sends that failed together don't all come back at once. `tries`: the tries made so far (1 after the first).
 */
export function retryDelayS(tries: number, rand: () => number = Math.random): number {
  const base = FIRST_RETRY_S * DOUBLE ** Math.min(Math.max(tries - 1, 0), MAX_DOUBLINGS);
  return Math.round(base * (1 + (rand() * DOUBLE - 1) * JITTER));
}

export type SendDeps = { fetcher?: typeof fetch; resolve?: Parameters<typeof hostIsPrivate>[1]; now?: () => number };

const transient = (status: number) => status === HTTP_TIMEOUT || status === HTTP_TOO_EARLY || status === HTTP_TOO_MANY || status >= HTTP_SERVER_ERROR;

/** A Retry-After header in seconds, capped, or nothing. */
function retryAfter(res: Response): { retryAfterS?: number } {
  const n = Number(res.headers.get("retry-after"));
  return Number.isFinite(n) && n > 0 ? { retryAfterS: Math.min(n, MAX_RETRY_AFTER_S) } : {};
}

/** One POST of a body to an endpoint, signed. Says whether it worked, should be tried again, or can't work. */
export async function sendWebhook(o: { url: string; secret: string; delivery: string; body: Body }, d: SendDeps = {}): Promise<SendResult> {
  let u: URL;
  try {
    u = new URL(o.url);
  } catch {
    return { status: "failed", code: null, error: "Add the webhook address again." };
  }
  if (u.protocol !== "https:" || u.username || u.password) return { status: "failed", code: null, error: "Webhooks need an https:// address." };
  if (await hostIsPrivate(u.hostname, d.resolve)) return { status: "failed", code: null, error: "That address is on a private network." };
  const text = JSON.stringify(o.body);
  const at = Math.floor((d.now ?? Date.now)() / MS_PER_S);
  const sig = signature(o.secret, text, at);
  let res: Response;
  try {
    res = await (d.fetcher ?? safeFetch)(u.href, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "user-agent": "Claritia-Webhooks/1",
        // The names of T4, and the x- names older receivers read. The same values.
        "claritia-event": o.body.type ?? o.body.event,
        "claritia-delivery-id": o.delivery,
        "claritia-signature": sig,
        "x-claritia-event": o.body.event,
        "x-claritia-delivery": o.delivery,
        "x-claritia-signature": sig,
      },
      body: text,
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    const err = e as Error;
    return { status: "retry", code: null, error: err.name === "TimeoutError" ? "No response within 15 seconds." : `Couldn't reach it: ${err.message}`.slice(0, ERROR_MAX) };
  }
  const head = await headOf(res);
  if (res.ok) return { status: "done", code: res.status, head };
  if (res.status >= HTTP_REDIRECT && res.status < HTTP_CLIENT_ERROR) return { status: "failed", code: res.status, error: `It answered ${res.status} (a redirect). Use the final address.`, head };
  if (transient(res.status)) return { status: "retry", code: res.status, error: `It answered ${res.status}.`, head, ...retryAfter(res) };
  return { status: "failed", code: res.status, error: `It answered ${res.status}: ${head.slice(0, ERROR_HEAD)}`.trim(), head };
}

/** A reply as /api/email/replies sends it. */
const SAMPLE_REPLY = { from: "ada@example.com", from_name: "Ada", subject: "Re: Your receipt", text: "Thanks, got it.", html: null, message_id: "<1@example.com>", auto: false, spam: false, verified: true, attachments: [] };

/** An email as webhook_message_data (244) sends it. */
const sampleEmail = (event: string, iso: string) => {
  const replied = event === "email.replied";
  const status = replied ? "delivered" : event.slice("email.".length);
  return {
    id: ZERO, email: "order-receipt", email_id: ZERO, email_name: "Order receipt", transactional: true, to: "ada@example.com", contact_id: null,
    status: status === "suppressed" ? "skipped" : status, skip_reason: status === "suppressed" ? "suppressed" : null, error: null, provider_message_id: null,
    bounce: status === "bounced" ? "hard" : null, created_at: iso, sent_at: iso, delivered_at: status === "delivered" ? iso : null, opened_at: null, clicked_at: null,
    complained_at: status === "complained" ? iso : null, tags: [{ name: "order", value: "1042" }],
    ...(replied ? { reply: SAMPLE_REPLY } : {}),
  };
};

/** A sample body for "Send test", shaped like a real one (as webhook_emit, 206, sends it). */
export function sampleBody(event: WebhookEvent, ws: string, at = new Date()): Body {
  const iso = at.toISOString();
  if (event.startsWith("email.")) return { id: `evt_test_${at.getTime()}`, type: event, event, created_at: iso, workspace_id: ws, test: true, data: sampleEmail(event, iso) };
  const data = { ...SAMPLE_PERSON, created_at: iso, updated_at: iso, ...(event === "person.unsubscribed" ? { unsubscribed_at: iso, source: "link" } : {}) };
  return { id: `evt_test_${at.getTime()}`, type: event, event, created_at: iso, workspace_id: ws, test: true, data };
}
