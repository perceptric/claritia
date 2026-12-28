import "server-only";
import { safeFetch } from "../safeFetch.ts";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readEmailDoc } from "../design/email/doc.ts";
import { htmlToText } from "../design/email/html.ts";
import { neededData } from "../workflows/merge.ts";
import { isUuid } from "../uuid.ts";
import { buildForSend } from "./server.ts";
import { UserError } from "../errors.ts";
import { hostIsPrivate } from "../privateNet.ts";
import type { ApiErrorType, FieldError, RateAnswer } from "../api/errors.ts";
import { base64Bytes, LIMITS, parseSend, type TxAttachmentIn, type TxSendInput } from "./txInput.ts";

export { cleanData } from "./txInput.ts";

// Transactional sends (docs/transactional-build.md; the first plan: docs/transactional-newsletter-v4-plan.md T1 to T13),
// shared by POST /api/v1/emails/send, send-batch, and Test and Send again in the app. The email is found by its
// ID (slug) or id; built from its saved draft when it changed since the last build; refused before anything is queued
// when a {{field}} it needs is missing; then transactional_send_v2 (232) checks the sender, queues one message per idempotency
// key, counts the month and the day, and keeps the attachments until the send. The rate count is api_rate_take (199), shared by every server.

const BAD = 400;
const FORBIDDEN = 403;
const NOT_FOUND = 404;
const CONFLICT = 409;
const TOO_MANY = 429;
const SERVER = 500;
const HTTP_OK_MIN = 200;

export type TxResult = { id: string; status: string; repeat: boolean; test?: boolean; rate?: RateAnswer };
export class TxError extends UserError {
  readonly status: number;
  readonly retryAfterS?: number;
  readonly code: string;
  readonly type: ApiErrorType;
  readonly errors?: FieldError[];
  readonly rate?: RateAnswer;
  constructor(message: string, status = BAD, retryAfterS?: number, o: { code?: string; type?: ApiErrorType; errors?: FieldError[]; rate?: RateAnswer } = {}) {
    super(message);
    this.status = status;
    this.retryAfterS = retryAfterS;
    this.code = o.code ?? CODE_BY_STATUS[status] ?? "invalid_request";
    this.type = o.type ?? TYPE_BY_STATUS[status] ?? "invalid_request_error";
    this.errors = o.errors;
    this.rate = o.rate;
  }
}

const TYPE_BY_STATUS: Record<number, ApiErrorType> = {
  [BAD]: "validation_error",
  [FORBIDDEN]: "permission_error",
  [NOT_FOUND]: "not_found_error",
  [CONFLICT]: "conflict_error",
  [TOO_MANY]: "rate_limit_error",
  [SERVER]: "api_error",
};
const CODE_BY_STATUS: Record<number, string> = {
  [BAD]: "invalid_request",
  [FORBIDDEN]: "permission_denied",
  [NOT_FOUND]: "email_not_found",
  [CONFLICT]: "conflict",
  [TOO_MANY]: "rate_limited",
  [SERVER]: "internal_error",
};

/** How a send is made: by which key (for its burst count), a test key, a test from the app, and the rate check. */
export type TxOpts = {
  keyId?: string | null;
  testKey?: boolean;
  testSend?: boolean;
  /** false when the caller already took the rate for this send (send-batch takes it once for all). */
  rate?: boolean;
  /** The one domain the key may send from (253). */
  keyDomain?: string | null;
  fetchFile?: typeof fetch;
};

/** Take `n` sends from the workspace's rate (and one call from the key's). A refusal is a TOO_MANY TxError. */
export async function takeRate(db: SupabaseClient, ws: string, keyId: string | null | undefined, n = 1): Promise<RateAnswer | undefined> {
  const { data, error } = await db.rpc("api_rate_take", { p_ws: ws, p_key: keyId && isUuid(keyId) ? keyId : null, p_n: n });
  if (error) throw new TxError("Couldn't check the rate limit. Try again.", SERVER);
  const r = data as RateAnswer | null;
  if (r && r.ok === false) {
    const msg = r.too_big ? `That's more than your plan sends in a minute (${r.limit}). Send fewer at once.` : "Too many sends. Try again shortly.";
    throw new TxError(msg, TOO_MANY, r.retry_after, { code: "rate_limited", rate: r });
  }
  return r && typeof r.ok === "boolean" ? r : undefined;
}

type Row = { id: string; subject: string; doc: unknown; html: string; text: string; links: string[]; preheader: string | null; draft_rev: number; built_rev: number | null };
type File = { filename: string; type: string | null; content: string };

/** How long a send's data is kept (transactional_daily in 232). */
export const KEPT_DAYS = 30;
const FETCH_MS = 10_000;
const MAX_REDIRECTS = 0;
const HTTP_OK_MAX = 299;

/** Read a file from an https address once: a public host, 10 s, no redirects, and no more than `room` bytes. */
async function fetchFile(a: TxAttachmentIn, room: number, f: typeof fetch, i: number): Promise<File> {
  const field = `attachments[${i}].url`;
  const url = new URL(a.url!);
  if (await hostIsPrivate(url.hostname)) throw new TxError("That file address isn't reachable.", BAD, undefined, { errors: [{ field, message: "Use a public https address." }] });
  let res: Response;
  try {
    res = await f(url, { redirect: MAX_REDIRECTS ? "follow" : "manual", signal: AbortSignal.timeout(FETCH_MS) });
  } catch {
    throw new TxError("Couldn't fetch an attachment.", BAD, undefined, { code: "attachment_fetch_failed", errors: [{ field, message: "No response within 10 seconds." }] });
  }
  if (res.status < HTTP_OK_MIN || res.status > HTTP_OK_MAX) throw new TxError("Couldn't fetch an attachment.", BAD, undefined, { code: "attachment_fetch_failed", errors: [{ field, message: `Answered ${res.status}.` }] });
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length > room) throw new TxError("Attachments can be up to 10 MB in all.", BAD, undefined, { code: "attachments_too_large", errors: [{ field, message: "Too large." }] });
  return { filename: a.filename, type: a.type ?? res.headers.get("content-type")?.split(";")[0]?.trim() ?? null, content: bytes.toString("base64") };
}

/** The files to keep until the send, and what stays on the send after (names and sizes). */
export async function readFiles(list: TxAttachmentIn[] | undefined, f: typeof fetch): Promise<{ files: File[]; meta: { filename: string; size: number; type: string | null }[] }> {
  // One file at a time, so a URL is fetched only while there's room left for it.
  const files = await (list ?? []).reduce<Promise<File[]>>(async (prev, a, i) => {
    const done = await prev;
    const used = done.reduce((n, x) => n + base64Bytes(x.content), 0);
    const file = a.content ? { filename: a.filename, type: a.type ?? null, content: a.content } : await fetchFile(a, LIMITS.attachmentBytes - used, f, i);
    if (used + base64Bytes(file.content) > LIMITS.attachmentBytes)
      throw new TxError("Attachments can be up to 10 MB in all.", BAD, undefined, { code: "attachments_too_large", errors: [{ field: `attachments[${i}]`, message: "Too large." }] });
    return [...done, file];
  }, Promise.resolve([]));
  return { files, meta: files.map((x) => ({ filename: x.filename, size: base64Bytes(x.content), type: x.type })) };
}

// What our database functions raise, by name. IN_PROGRESS matches "idempotency_in_progress"; QUOTA matches
// "transactional_quota_exceeded"; UNKNOWN_FIELD matches "unknown_field:plan" (taking "plan") and rejects "unknown field";
// KNOWN matches "Check the to address" and rejects "check the address".
// https://regex101.com/?regex=unknown_field%3A(%5B%5E%5Cs%5D%2B)&testString=unknown_field%3Aplan
const IN_PROGRESS = /idempotency_in_progress/;
const QUOTA = /transactional_quota_exceeded/;
const ENDED = /transactional_plan_ended/;
const PAUSED = /transactional_paused/;
const NO_SENDER = /no_sender/;
const TEST_ONLY = /test_domain_only/;
// DAILY matches "daily_limit_exceeded:1000" (taking "1000"); NOT_READY matches "domain_not_verified:acme.com".
// https://regex101.com/?regex=daily_limit_exceeded%3A(%5Cd%2B)&testString=daily_limit_exceeded%3A1000
const KEY_DOMAIN = /key_domain:([^\s]+)/;
const DAILY = /daily_limit_exceeded:(\d+)/;
const NOT_READY = /domain_not_verified:([^\s]+)/;
const UNKNOWN_FIELD = /unknown_field:([^\s]+)/;
const FULL = /Up to 200 transactional emails/;
const BAD_ID = /email_id_invalid/;
const KNOWN = /Check the to address|data must be an object|Email not found|scheduled_at can be up to 7 days ahead/;

const DAY_S = 86_400;
/** Seconds until midnight UTC, when the daily limit opens again. */
const untilMidnight = (now = Date.now()) => Math.max(1, DAY_S - (Math.floor(now / 1000) % DAY_S));

/** A database refusal as the answer the caller reads. */
export function fromDb(message: string): TxError {
  const refuse = (text: string, code: string) => new TxError(text, FORBIDDEN, undefined, { code });
  const notReady = NOT_READY.exec(message);
  if (notReady) return refuse(`${notReady[1]} isn't ready to send. Check its DNS records in Emails › Domains.`, "domain_not_verified");
  const only = KEY_DOMAIN.exec(message);
  if (only) return refuse(`This key only sends from ${only[1]}.`, "key_domain");
  if (TEST_ONLY.test(message)) return refuse("The test sender only reaches people in your workspace. Add your own domain in Emails › Domains to send to anyone.", "test_domain_only");
  if (NO_SENDER.test(message)) return refuse("This email has no From address yet. Choose one in Settings › Sender.", "no_sender");
  if (PAUSED.test(message)) return refuse("Transactional emails are paused because too many bounced or were marked as spam. The workspace owner can start them again in Emails › Workflows › Logs.", "transactional_paused");
  if (ENDED.test(message)) return refuse("Your trial has ended. Choose a plan to send again.", "transactional_plan_ended");
  const daily = DAILY.exec(message);
  if (daily) return new TxError(`You've reached today's limit of ${Number(daily[1]).toLocaleString("en-US")} transactional emails. It resets at midnight UTC.`, TOO_MANY, untilMidnight(), { code: "daily_limit_exceeded" });
  if (IN_PROGRESS.test(message)) return new TxError("A send with this idempotency key is still being processed. Try again in a moment.", CONFLICT, 1, { code: "idempotency_in_progress" });
  if (QUOTA.test(message)) return new TxError("You've reached this month's transactional email limit. Change your plan to send more.", TOO_MANY, undefined, { code: "transactional_quota_exceeded" });
  const field = UNKNOWN_FIELD.exec(message);
  if (field) return new TxError(`Unknown field: ${field[1]}.`, BAD, undefined, { code: "unknown_field", errors: [{ field: `fields.${field[1]}`, message: "Create this field in Audiences first." }] });
  if (FULL.test(message)) return new TxError("This workspace has 200 transactional emails. Archive one, or send with the ID of one it has.", CONFLICT, undefined, { code: "too_many_emails" });
  if (BAD_ID.test(message)) return new TxError("Use lowercase letters, digits and dashes for the email's ID.", BAD, undefined, { code: "invalid_fields", errors: [{ field: "email", message: "Lowercase letters, digits and dashes, up to 50." }] });
  const known = KNOWN.exec(message);
  if (known) return new TxError(`${known[0]}.`, known[0] === "Email not found" ? NOT_FOUND : BAD);
  return new TxError("Couldn't queue the email. Try again.", SERVER);
}

/** Find the email and build it from its draft when it changed. */
async function readEmail(db: SupabaseClient, ws: string, ref: string) {
  const q = db.from("emails").select("id, subject, doc, html, text, links, preheader, draft_rev, built_rev").eq("workspace_id", ws).eq("kind", "transactional").neq("status", "archived");
  const { data: found, error } = isUuid(ref) ? await q.eq("id", ref).maybeSingle() : await q.eq("slug", ref.toLowerCase()).maybeSingle();
  if (error) throw new TxError("The email couldn't be loaded. Try again.", SERVER);
  const row = found as Row | null;
  if (!row) throw new TxError(`Email ${ref} not found.`, NOT_FOUND, undefined, { code: "email_not_found" });
  let built = { html: row.html, text: row.text, links: row.links, preheader: row.preheader ?? "" };
  let build: object | null = null;
  if (row.built_rev !== row.draft_rev || !row.html) {
    const made = await buildForSend(db, ws, readEmailDoc(row.doc ?? {}, { allowHtml: true }), { subject: row.subject });
    if ("error" in made) throw new TxError(made.error);
    built = made;
    build = { rev: row.draft_rev, ...made };
  }
  return { row, built, build };
}

/** A designed email, built, with every field it needs in the data. */
async function designed(db: SupabaseClient, ws: string, input: TxSendInput, rate: RateAnswer | undefined): Promise<{ id: string; build: object | null }> {
  const { row, built, build } = await readEmail(db, ws, input.email);
  const missing = neededData(input.subject ?? row.subject, input.preheader ?? built.preheader, built.html, built.text).filter((k) => !input.data[k]);
  if (missing.length)
    throw new TxError(`Missing data: ${missing.join(", ")}.`, BAD, undefined, { code: "missing_data", errors: missing.map((k) => ({ field: `data.${k}`, message: "Required by the email." })), rate });
  return { id: row.id, build };
}

/** The email a finished one goes under in Logs, with its From address. An ID the workspace doesn't have yet is made. */
async function ownEmail(db: SupabaseClient, ws: string, ref: string): Promise<string> {
  const { data, error } = await db.rpc("transactional_own", { p_ws: ws, p_ref: ref });
  if (error) throw fromDb(error.message);
  return data as string;
}

/** One checked send (txInput.ts parseSend). */
export async function sendParsed(db: SupabaseClient, ws: string, input: TxSendInput, o: TxOpts = {}): Promise<TxResult> {
  const replyDomain = input.replies ? (process.env.REPLY_DOMAIN?.trim().toLowerCase() ?? "") : undefined;
  if (replyDomain === "") throw new TxError("Replies aren't set up on this server.", BAD, undefined, { code: "replies_not_configured", errors: [{ field: "replies", message: "Leave this out." }] });
  const rate = o.rate === false ? undefined : await takeRate(db, ws, o.keyId);
  const { id, build } = input.html ? { id: await ownEmail(db, ws, input.email), build: null } : await designed(db, ws, input, rate);
  const { files, meta } = await readFiles(input.attachments, o.fetchFile ?? safeFetch);
  const opts = {
    subject: input.subject,
    preheader: input.preheader,
    from: input.from,
    from_name: input.fromName,
    key_domain: o.keyDomain ?? undefined,
    retry_unclear: input.retryUnclear || undefined,
    optional: input.optional || undefined,
    reply_domain: replyDomain,
    body: input.html ? { html: input.html, text: input.text ?? htmlToText(input.html) } : undefined,
    fields: input.fields,
    add_contact: input.addContact ?? false,
    reply_to: input.replyTo,
    cc: input.cc,
    bcc: input.bcc,
    headers: input.headers,
    tags: input.tags,
    send_at: input.sendAt,
    attachments_meta: meta.length ? meta : undefined,
    test: o.testSend ?? false,
    test_key: o.testKey ?? false,
  };
  const { data: r, error } = await db.rpc("transactional_send_v2", {
    p_ws: ws,
    p_email: id,
    p_to: input.to,
    p_data: input.data,
    p_key: input.key,
    p_build: build,
    p_opts: opts,
    p_files: files.length ? files : null,
  });
  if (error) throw fromDb(error.message);
  return { ...(r as TxResult), rate };
}

/** A send from loose input (the MCP tool and older callers): checked, then sent. */
export async function sendTransactional(db: SupabaseClient, ws: string, input: { email: unknown; to: unknown; data: unknown; key: unknown } & Record<string, unknown>, o: TxOpts = {}): Promise<TxResult> {
  const { key, ...rest } = input;
  const parsed = parseSend({ ...rest, idempotency_key: typeof key === "string" ? key : undefined });
  if ("errors" in parsed) {
    const first = parsed.errors[0]!;
    throw new TxError(first.message, BAD, undefined, { code: "validation_error", errors: parsed.errors });
  }
  return sendParsed(db, ws, parsed.input, o);
}

/** Up to 5 test sends of an email from the app (T6): not counted, marked test, sent again each time. */
export async function sendTests(db: SupabaseClient, ws: string, email: string, to: string[], data: Record<string, string>): Promise<TxResult[]> {
  // One after another, so the email is built once (the first send saves the build).
  return to.slice(0, LIMITS.copies).reduce<Promise<TxResult[]>>(
    async (prev, addr) => [...(await prev), await sendParsed(db, ws, { email, to: addr, data, key: `test:${crypto.randomUUID()}` }, { testSend: true, rate: false })],
    Promise.resolve([]),
  );
}

type AgainExtra = Pick<TxSendInput, "subject" | "preheader" | "from" | "optional" | "headers" | "tags" | "cc" | "bcc"> & { hidden?: boolean; finished?: boolean; attachments?: unknown[] };
/** What a send again goes without: its files are deleted once the first one goes, and copies aren't sent twice. */
export type LeftOut = "copies" | "attachments";
/**
 * A send again, to the same address with the same data, as a new send. Refused once its data is hidden or deleted. An
 * optional email stays optional, so someone who has unsubscribed since doesn't get it.
 */
export async function sendAgain(db: SupabaseClient, ws: string, id: string): Promise<TxResult & { left: LeftOut[] }> {
  const { data, error } = await db.from("email_messages").select("to_email, vars, tx_extra, email_id, created_at, from_name, reply_to").eq("workspace_id", ws).eq("id", id).eq("tx", true).maybeSingle();
  if (error) throw new TxError("The send couldn't be loaded. Try again.", SERVER);
  const m = data as { to_email: string; vars: Record<string, string> | null; tx_extra: AgainExtra | null; email_id: string; created_at: string; from_name: string | null; reply_to: string | null } | null;
  if (!m) throw new TxError("Send not found.", NOT_FOUND, undefined, { code: "send_not_found" });
  if (m.tx_extra?.hidden) throw new TxError("This send's data is hidden, so it can't be resent. Send it from your app.", CONFLICT, undefined, { code: "data_hidden" });
  if (m.tx_extra?.finished) throw new TxError("This email's content was deleted once it was sent. Send it from your app.", CONFLICT, undefined, { code: "data_deleted" });
  if (Date.now() - Date.parse(m.created_at) > KEPT_DAYS * DAY_S * 1000) throw new TxError("This send's data was deleted after 30 days. Send it from your app.", CONFLICT, undefined, { code: "data_deleted" });
  const { subject, preheader, from, optional, headers, tags, cc, bcc, attachments } = m.tx_extra ?? {};
  // Replies to the first one have that send's own address (tx_reply); this one gets its own.
  const replies = m.reply_to?.startsWith(`r-${id}@`);
  const r = await sendParsed(db, ws, {
    email: m.email_id,
    to: m.to_email,
    data: m.vars ?? {},
    key: `again:${id}:${Date.now()}`,
    subject,
    preheader,
    from,
    fromName: m.from_name ?? undefined,
    optional,
    headers,
    tags,
    ...(replies ? { replies } : { replyTo: m.reply_to ?? undefined }),
  });
  return { ...r, left: [...(cc?.length || bcc?.length ? ["copies" as const] : []), ...(attachments?.length ? ["attachments" as const] : [])] };
}

/** The API's name for a send's state (T3). */
export function apiStatus(m: { status: string; skip_reason: string | null; first_open_at: string | null; first_click_at: string | null; bot_open?: boolean | null; delivered_at: string | null; test?: boolean }, now = Date.now()): string {
  if (m.status === "skipped") {
    if (m.skip_reason === "canceled") return "canceled";
    if (m.skip_reason === "suppressed" || m.skip_reason === "erased") return "suppressed";
    return "failed";
  }
  if (m.status === "rejected") return "failed";
  if (m.status === "delivered" && m.delivered_at && Date.parse(m.delivered_at) > now) return "sent";
  if (m.status === "delivered" || m.status === "sent") {
    if (m.first_click_at) return "clicked";
    if (m.first_open_at && !m.bot_open) return "opened";
  }
  return m.status;
}

const SHORT = 100;
/** What a hidden value reads as (tx_masked in 232 keeps the same). */
const HIDDEN = "••••••";
const SEND_COLUMNS =
  "id, to_email, status, skip_reason, error, created_at, send_after, sent_at, delivered_at, first_open_at, first_click_at, bot_open, bounced, complained_at, provider_id, test, vars, tx_extra, emails!inner(slug, kind, subject)";
type SendRow = {
  id: string;
  to_email: string;
  status: string;
  skip_reason: string | null;
  error: string | null;
  created_at: string;
  send_after: string | null;
  sent_at: string | null;
  delivered_at: string | null;
  first_open_at: string | null;
  first_click_at: string | null;
  bot_open: boolean | null;
  bounced: string | null;
  complained_at: string | null;
  provider_id: string | null;
  test: boolean;
  vars: Record<string, unknown> | null;
  tx_extra: Record<string, unknown> | null;
  emails: { slug: string | null; subject: string | null };
};

/** A send as the API shows it. With `events`: its data too (values over 100 characters shortened, hidden ones masked). */
function sendView(m: SendRow, events?: { kind: string; at: string }[]) {
  const pending = m.status === "delivered" && m.delivered_at && Date.parse(m.delivered_at) > Date.now();
  const extra = m.tx_extra ?? {};
  const hidden = extra.hidden === true;
  return {
    id: m.id,
    email: m.emails.slug,
    to: m.to_email,
    status: apiStatus(m),
    test: m.test,
    subject: (hidden ? undefined : (extra.subject as string | undefined)) ?? m.emails.subject,
    reason: m.skip_reason ?? m.error ?? null,
    created_at: m.created_at,
    scheduled_at: (extra.scheduled_at as string | undefined) ?? null,
    sent_at: m.sent_at,
    delivered_at: pending ? null : m.delivered_at,
    opened_at: m.bot_open ? null : m.first_open_at,
    clicked_at: m.first_click_at,
    bounced: m.bounced,
    complained_at: m.complained_at,
    provider_message_id: m.provider_id,
    tags: (extra.tags as unknown[] | undefined) ?? [],
    ...(events
      ? {
          data: Object.fromEntries(Object.entries(m.vars ?? {}).map(([k, v]) => [k, hidden ? HIDDEN : String(v).length > SHORT ? `${String(v).slice(0, SHORT)}…` : v])),
          attachments: (extra.attachments as unknown[] | undefined) ?? [],
          events,
        }
      : {}),
  };
}

/** One send's state, for GET /api/v1/emails/<id> and /api/v1/emails/sends/<id>. */
export async function txStatus(db: SupabaseClient, ws: string, id: string) {
  if (!isUuid(id)) return null;
  const { data } = await db.from("email_messages").select(SEND_COLUMNS).eq("workspace_id", ws).eq("id", id).eq("tx", true).maybeSingle();
  if (!data) return null;
  const m = data as unknown as SendRow;
  const { data: ev } = await db.from("email_events").select("kind, at, copy:data->copy").eq("workspace_id", ws).eq("message_id", id).order("at").limit(SHORT);
  const now = Date.now();
  const events = [
    { kind: "queued", at: m.created_at },
    ...(m.sent_at ? [{ kind: "sent", at: m.sent_at }] : []),
    // `copy`: what became of a cc or bcc, not of the email itself.
    ...((ev ?? []) as { kind: string; at: string; copy?: unknown }[]).map((e) => ({ kind: e.kind, at: e.at, ...(e.copy === true ? { copy: true } : {}) })),
    ...(m.status === "skipped" ? [{ kind: m.skip_reason === "canceled" ? "canceled" : "suppressed", at: m.created_at }] : []),
    ...(m.test && m.delivered_at && !(ev ?? []).length && Date.parse(m.delivered_at) <= now ? [{ kind: "delivered", at: m.delivered_at }] : []),
  ];
  return sendView(m, events);
}

/** Sends, newest first: GET /api/v1/emails/sends. The cursor is the last send's time and id. */
export async function txList(db: SupabaseClient, ws: string, f: { email?: string; to?: string; status?: string; since?: string; limit: number; cursor?: string }) {
  let q = db.from("email_messages").select(SEND_COLUMNS).eq("workspace_id", ws).eq("tx", true);
  if (f.email) q = isUuid(f.email) ? q.eq("email_id", f.email) : q.eq("emails.slug", f.email.toLowerCase());
  if (f.to) q = q.eq("to_email", f.to.toLowerCase());
  if (f.since) q = q.gte("created_at", f.since);
  const statusFilter: Record<string, (x: typeof q) => typeof q> = {
    queued: (x) => x.eq("status", "queued"),
    sending: (x) => x.eq("status", "sending"),
    sent: (x) => x.in("status", ["sent", "delivered"]),
    delivered: (x) => x.eq("status", "delivered"),
    opened: (x) => x.not("first_open_at", "is", null),
    clicked: (x) => x.not("first_click_at", "is", null),
    suppressed: (x) => x.eq("status", "skipped").in("skip_reason", ["suppressed", "erased"]),
    canceled: (x) => x.eq("status", "skipped").eq("skip_reason", "canceled"),
    bounced: (x) => x.eq("status", "bounced"),
    complained: (x) => x.eq("status", "complained"),
    // As apiStatus names them: a send skipped for any reason of its own, such as a domain that isn't ready, is failed too.
    failed: (x) => x.or("status.in.(failed,rejected),and(status.eq.skipped,or(skip_reason.is.null,skip_reason.not.in.(canceled,suppressed,erased)))"),
  };
  if (f.status && statusFilter[f.status]) q = statusFilter[f.status]!(q);
  const cur = f.cursor ? readCursor(f.cursor) : null;
  if (cur) q = q.or(`created_at.lt.${cur.at},and(created_at.eq.${cur.at},id.lt.${cur.id})`);
  const { data, error } = await q.order("created_at", { ascending: false }).order("id", { ascending: false }).limit(f.limit + 1);
  if (error) throw new TxError("Couldn't read sends. Try again.", SERVER);
  const rows = (data ?? []) as unknown as SendRow[];
  const page = rows.slice(0, f.limit);
  const last = page[page.length - 1];
  return { data: page.map((m) => sendView(m)), next_cursor: rows.length > f.limit && last ? makeCursor(last.created_at, last.id) : null };
}

const makeCursor = (at: string, id: string) => Buffer.from(JSON.stringify([at, id])).toString("base64url");
function readCursor(c: string): { at: string; id: string } | null {
  try {
    const [at, id] = JSON.parse(Buffer.from(c, "base64url").toString()) as [string, string];
    return typeof at === "string" && !Number.isNaN(Date.parse(at)) && isUuid(id) ? { at: new Date(at).toISOString(), id } : null;
  } catch {
    return null;
  }
}

/** Cancel a scheduled send that hasn't gone yet. */
export async function txCancel(db: SupabaseClient, ws: string, id: string): Promise<boolean> {
  if (!isUuid(id)) return false;
  const { data, error } = await db.rpc("transactional_cancel", { p_ws: ws, p_id: id });
  if (error) throw new TxError("Couldn't cancel. Try again.", SERVER);
  return data === true;
}
