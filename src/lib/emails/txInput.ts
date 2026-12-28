// The body of a transactional send, checked (docs/transactional-build.md T1 and T13). Pure: no database,
// no network, so the unit tests read it directly. Field errors name the field, as the v1 error shape lists them.

import type { FieldError } from "../api/errors.ts";

const LINE_MAX = 255; // subject and preview text, as Audienceful takes them
const FEW = 5; // cc, bcc, attachments and tags each
const MB = 1024 * 1024;
const FILES_MB = 10;
const HEADERS_MAX = 10;
const HEADER_MAX = 996; // SES's limit for a header's name and value together
const TAG_TEXT_MAX = 256; // Resend's limit for a tag's name or value
const SCHEDULE_DAYS = 7;
const BATCH_MAX = 100;
const KEY_MAX = 200;
const DATA_FIELDS_MAX = 50;
const DATA_VALUE_MAX = 2000;
const FILENAME_MAX = 200;
const ADDRESS_MAX = 254;
const NAME_MAX = 100;
const BODY_MAX = 500_000; // Gmail cuts an email off at about 102 KB, so this is plenty

export const LIMITS = {
  subject: LINE_MAX,
  preheader: LINE_MAX,
  copies: FEW,
  attachments: FEW,
  attachmentBytes: FILES_MB * MB,
  headers: HEADERS_MAX,
  header: HEADER_MAX,
  tags: FEW,
  tagText: TAG_TEXT_MAX,
  scheduleDays: SCHEDULE_DAYS,
  batch: BATCH_MAX,
  key: KEY_MAX,
  dataFields: DATA_FIELDS_MAX,
  dataValue: DATA_VALUE_MAX,
  filename: FILENAME_MAX,
  fromName: NAME_MAX,
  body: BODY_MAX,
} as const;
const DAY_MS = 86_400_000;
/** A schedule up to a minute in the past is "now" (clocks differ a little). */
const SKEW_MS = 60_000;

// An address: something@something.something, no spaces. Matches "ana@example.com"; rejects "ana@example" and
// "a b@example.com". https://regex101.com/?regex=%5E%5B%5E%40%5Cs%5D%2B%40%5B%5E%40%5Cs%5D%2B%5C.%5B%5E%40%5Cs%5D%2B%24
const ADDRESS = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
// A data key, as {{fields}} are written: lowercase letters and underscores. Matches "order_id"; rejects "Order".
// https://regex101.com/?regex=%5E%5Ba-z_%5D%7B1%2C40%7D%24
const DATA_KEY = /^[a-z_]{1,40}$/;
// A custom header name: X- then letters, digits and dashes. Matches "X-Order-Id"; rejects "Subject" and "X-a b".
// https://regex101.com/?regex=%5EX-%5BA-Za-z0-9-%5D%7B1%2C60%7D%24&flags=i
const HEADER_NAME = /^X-[A-Za-z0-9-]{1,60}$/i;
/** The standard headers a send can carry, as they're written. The rest (From, Subject, DKIM) are ours or have a field. */
const STANDARD_HEADERS = new Map(
  ["List-Unsubscribe", "List-Unsubscribe-Post", "List-ID", "List-Help", "In-Reply-To", "References", "Auto-Submitted", "Precedence", "Feedback-ID", "Importance", "Priority"].map((h) => [h.toLowerCase(), h]),
);
/** A header's name as it goes out, or null when a send can't set it. */
export const headerName = (k: string): string | null => STANDARD_HEADERS.get(k.toLowerCase()) ?? (HEADER_NAME.test(k) ? k : null);
// Plain ASCII, all that SES takes in a header. Matches "<https://a.co/u>"; rejects "café".
// https://regex101.com/?regex=%5E%5B%5Cx20-%5Cx7e%5D*%24
const ASCII = /^[\x20-\x7e]*$/;
// List-Unsubscribe: web or mail links in angle brackets, with commas between. Matches "<https://a.co/u>, <mailto:u@a.co>";
// rejects "https://a.co/u". https://regex101.com/?regex=%5E%3C%28https%3A%5C%2F%5C%2F%7Cmailto%3A%29%5B%5E%3C%3E%5Cs%5D%2B%3E%28%2C%5Cs*%3C%28https%3A%5C%2F%5C%2F%7Cmailto%3A%29%5B%5E%3C%3E%5Cs%5D%2B%3E%29*%24
const UNSUBSCRIBE = /^<(https:\/\/|mailto:)[^<>\s]+>(,\s*<(https:\/\/|mailto:)[^<>\s]+>)*$/;
const ONE_CLICK = "List-Unsubscribe=One-Click";
// A tag's name or value, as Resend takes them: letters, digits, _ and -. Matches "plan_pro"; rejects "plan pro".
// https://regex101.com/?regex=%5E%5BA-Za-z0-9_-%5D%2B%24
const TAG_TEXT = /^[A-Za-z0-9_-]+$/;
// Base64 file content, line breaks allowed. Matches "aGk=\n"; rejects "not base64!".
// https://regex101.com/?regex=%5E%5BA-Za-z0-9%2B%2F%5Cr%5Cn%5D*%3D%7B0%2C2%7D%5Cs*%24
const BASE64 = /^[A-Za-z0-9+/\r\n]*={0,2}\s*$/;
// A slash of either kind, which a file name must not carry. Matches "a/b.pdf" and "a\\b.pdf"; rejects "receipt.pdf".
// https://regex101.com/?regex=%5B%5C%5C%2F%5D
const SLASH = /[\\/]/;
// Runs of white space, taken out of base64 content. Matches "\r\n" in "aGk=\r\n"; rejects nothing else.
// https://regex101.com/?regex=%5Cs%2B&flags=g
const SPACES = /\s+/g;
// Padding at the end of base64. Matches "==" in "aGk=="; rejects "aGk".
// https://regex101.com/?regex=%3D%2B%24
const PADDING = /=+$/;
// Control characters, which a header value must not carry. Matches "a\r\nBcc: x"; rejects "plain text".
// https://regex101.com/?regex=%5B%5Cx00-%5Cx1f%5Cx7f%5D
const CONTROL = /[\x00-\x1f\x7f]/;

// What a bare address must not carry: a name, a list or quotes. Matches "Ana <a@b.co>" and "a@b.co,c@d.co"; rejects
// "a@b.co". https://regex101.com/?regex=%5B%3C%3E%2C%3B%3A%22%28%29%5D
const FROM_BAD = /[<>,;:"()]/;

export type TxAttachmentIn = { filename: string; content?: string; url?: string; type?: string };
export type TxTag = { name: string; value: string };
export type TxSendInput = {
  email: string;
  to: string;
  data: Record<string, string>;
  key: string | null;
  subject?: string;
  preheader?: string;
  /** Who this one comes from, by name. The address stays the email's own. */
  fromName?: string;
  /** This one's own From address, on one of the workspace's ready domains. */
  from?: string;
  /** Try again when the provider never answers. It may arrive twice. */
  retryUnclear?: boolean;
  /** Tips and digests: a complaint about one never stops a sign-in code. */
  optional?: boolean;
  /** Replies come back as the email.replied webhook. */
  replies?: boolean;
  /** A finished email, sent exactly as given: no design, no {{fields}}, no tracked links. */
  html?: string;
  text?: string;
  fields?: Record<string, unknown>;
  addContact?: boolean;
  replyTo?: string;
  cc?: string[];
  bcc?: string[];
  headers?: Record<string, string>;
  tags?: TxTag[];
  attachments?: TxAttachmentIn[];
  sendAt?: string;
};

/** The call's data as merge values: lowercase keys, short text values. A string is the problem. */
export function cleanData(raw: unknown): Record<string, string> | string {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== "object" || Array.isArray(raw)) return "data must be an object.";
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length > LIMITS.dataFields) return `Send up to ${LIMITS.dataFields} data fields.`;
  const badKey = entries.find(([k]) => !DATA_KEY.test(k));
  if (badKey) return `Data field "${badKey[0]}" must be lowercase letters and underscores.`;
  const badValue = entries.find(([, v]) => v !== null && typeof v === "object");
  if (badValue) return `Data field "${badValue[0]}" must be text or a number.`;
  return Object.fromEntries(entries.filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => [k, String(v).slice(0, LIMITS.dataValue)]));
}

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
export const validAddress = (v: string) => v.length <= ADDRESS_MAX && ADDRESS.test(v);

function addresses(raw: unknown, field: string, errors: FieldError[]): string[] | undefined {
  if (raw === undefined || raw === null) return undefined;
  const list: unknown[] | null = typeof raw === "string" ? [raw] : null;
  if (!list && !Array.isArray(raw)) {
    errors.push({ field, message: "Pass an address or a list of addresses." });
    return undefined;
  }
  const all = list ?? (raw as unknown[]);
  if (all.length > LIMITS.copies) errors.push({ field, message: `Up to ${LIMITS.copies} addresses.` });
  const out: string[] = [];
  all.forEach((a, i) => {
    const v = text(a).toLowerCase();
    if (!validAddress(v)) errors.push({ field: `${field}[${i}]`, message: "Check this address." });
    else if (!out.includes(v)) out.push(v);
  });
  return out.length ? out : undefined;
}

function headersOf(raw: unknown, errors: FieldError[]): Record<string, string> | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== "object" || Array.isArray(raw)) {
    errors.push({ field: "headers", message: "Pass an object of header names and values." });
    return undefined;
  }
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length > LIMITS.headers) errors.push({ field: "headers", message: `Up to ${LIMITS.headers} headers.` });
  const problem = (k: string, v: unknown) => {
    const name = headerName(k);
    if (!name) return "This header can't be set. Custom headers start with X-.";
    if (typeof v !== "string" && typeof v !== "number") return "Must be text.";
    if (CONTROL.test(String(v)) || name.length + String(v).length > LIMITS.header) return `One line, up to ${LIMITS.header} characters with its name.`;
    if (!ASCII.test(String(v))) return "Letters without accents only.";
    if (name === "List-Unsubscribe" && !UNSUBSCRIBE.test(String(v))) return "Pass https or mailto links in angle brackets: <https://example.com/unsubscribe>.";
    if (name === "List-Unsubscribe-Post" && v !== ONE_CLICK) return `Must be ${ONE_CLICK}.`;
    return null;
  };
  const good = entries.filter(([k, v]) => {
    const p = problem(k, v);
    if (p) errors.push({ field: `headers.${k}`, message: p });
    return !p;
  });
  // One of each, whatever its case: two List-Unsubscribe headers make an inbox ignore both.
  const names = good.map(([k]) => headerName(k)!.toLowerCase());
  names.forEach((n, i) => names.indexOf(n) !== i && errors.push({ field: `headers.${good[i]![0]}`, message: "Pass each header once." }));
  const link = good.find(([k]) => headerName(k) === "List-Unsubscribe")?.[1];
  if (names.includes("list-unsubscribe-post") && !String(link ?? "").includes("<https://")) errors.push({ field: "headers.List-Unsubscribe-Post", message: "Needs an https link in List-Unsubscribe." });
  return good.length ? Object.fromEntries(good.map(([k, v]) => [headerName(k)!, String(v)])) : undefined;
}

function tagsOf(raw: unknown, errors: FieldError[]): TxTag[] | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!Array.isArray(raw)) {
    errors.push({ field: "tags", message: "Pass a list of { name, value }." });
    return undefined;
  }
  if (raw.length > LIMITS.tags) errors.push({ field: "tags", message: `Up to ${LIMITS.tags} tags.` });
  const out: TxTag[] = [];
  raw.forEach((t, i) => {
    const name = text((t as { name?: unknown } | null)?.name);
    const value = text((t as { value?: unknown } | null)?.value);
    const ok = (s: string) => s.length > 0 && s.length <= LIMITS.tagText && TAG_TEXT.test(s);
    if (!ok(name) || !ok(value)) errors.push({ field: `tags[${i}]`, message: "Letters, numbers, _ and - only." });
    else out.push({ name, value });
  });
  return out.length ? out : undefined;
}

function attachmentsOf(raw: unknown, errors: FieldError[]): TxAttachmentIn[] | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!Array.isArray(raw)) {
    errors.push({ field: "attachments", message: "Pass a list of { filename, content } or { filename, url }." });
    return undefined;
  }
  if (raw.length > LIMITS.attachments) errors.push({ field: "attachments", message: `Up to ${LIMITS.attachments} files.` });
  const out: TxAttachmentIn[] = [];
  raw.forEach((a, i) => {
    const f = (a ?? {}) as { filename?: unknown; content?: unknown; url?: unknown; content_type?: unknown; type?: unknown };
    const filename = text(f.filename);
    const field = `attachments[${i}]`;
    if (!filename || filename.length > LIMITS.filename || CONTROL.test(filename) || SLASH.test(filename)) {
      errors.push({ field: `${field}.filename`, message: "Name the file (no slashes)." });
      return;
    }
    const type = text(f.content_type ?? f.type) || undefined;
    if (typeof f.content === "string" && f.content) {
      if (!BASE64.test(f.content)) errors.push({ field: `${field}.content`, message: "Must be base64." });
      else out.push({ filename, content: f.content.replace(SPACES, ""), type });
      return;
    }
    if (typeof f.url === "string" && f.url) {
      let u: URL | null = null;
      try {
        u = new URL(f.url);
      } catch {
        u = null;
      }
      if (!u || u.protocol !== "https:") errors.push({ field: `${field}.url`, message: "Must be an https address." });
      else out.push({ filename, url: u.toString(), type });
      return;
    }
    errors.push({ field, message: "Pass content (base64) or url." });
  });
  return out.length ? out : undefined;
}

function sendAtOf(raw: unknown, now: number, errors: FieldError[]): string | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  const t = typeof raw === "string" ? Date.parse(raw) : NaN;
  if (Number.isNaN(t)) {
    errors.push({ field: "scheduled_at", message: "Use an ISO 8601 time." });
    return undefined;
  }
  if (t > now + LIMITS.scheduleDays * DAY_MS) {
    errors.push({ field: "scheduled_at", message: `Up to ${LIMITS.scheduleDays} days ahead.` });
    return undefined;
  }
  return t <= now + SKEW_MS ? undefined : new Date(t).toISOString();
}

export type TxExtras = Pick<TxSendInput, "replyTo" | "cc" | "bcc" | "headers" | "tags" | "attachments" | "sendAt">;
/** What any send can carry besides its data: replies, copies, headers, tags, files and a time. */
export function extrasOf(b: Record<string, unknown>, errors: FieldError[], now = Date.now()): TxExtras {
  const input: TxExtras = {};
  if (b.reply_to !== undefined && b.reply_to !== null) {
    const r = text(b.reply_to).toLowerCase();
    if (!validAddress(r)) errors.push({ field: "reply_to", message: "Check this address." });
    else input.replyTo = r;
  }
  input.cc = addresses(b.cc, "cc", errors);
  input.bcc = addresses(b.bcc, "bcc", errors);
  input.headers = headersOf(b.headers, errors);
  input.tags = tagsOf(b.tags, errors);
  input.attachments = attachmentsOf(b.attachments, errors);
  input.sendAt = sendAtOf(b.scheduled_at ?? b.send_at, now, errors);
  return input;
}

/** A finished email: `html` with its subject, and `text` when the caller has its own. It takes no data. */
function finishedOf(b: Record<string, unknown>, input: TxSendInput, errors: FieldError[]): void {
  (["html", "text"] as const).forEach((f) => {
    const v = b[f];
    if (v === undefined || v === null) return;
    if (typeof v !== "string" || !v.trim()) errors.push({ field: f, message: "Must be text." });
    else if (v.length > LIMITS.body) errors.push({ field: f, message: `Up to ${LIMITS.body.toLocaleString("en-US")} characters.` });
    else input[f] = v;
  });
  if (b.text !== undefined && b.text !== null && (b.html === undefined || b.html === null)) errors.push({ field: "html", message: "Pass html with text." });
  if (!input.html) return;
  if (!input.subject) errors.push({ field: "subject", message: "Required with html." });
  if (Object.keys(input.data).length) errors.push({ field: "data", message: "An email sent with html takes no data." });
}

/** The sender's name for one send, or undefined for the workspace's own. */
export function fromNameOf(v: unknown, errors: FieldError[]): string | undefined {
  if (v === undefined || v === null) return undefined;
  if (typeof v !== "string" || CONTROL.test(v.trim())) errors.push({ field: "from_name", message: "Must be one line of text." });
  else if (v.trim().length > LIMITS.fromName) errors.push({ field: "from_name", message: `Up to ${LIMITS.fromName} characters.` });
  else return v.trim() || undefined;
  return undefined;
}

/**
 * One send's body: `email` (or `draft`), `to`, `data` (or `event_properties`), `idempotency_key` (or the header),
 * `subject`, `preheader`, `from`, `from_name`, `retry_unclear`, `replies`, `optional`, `html` and `text` (a finished email), `fields`, `add_contact`, `reply_to`, `cc`, `bcc`, `headers`, `tags`, `attachments` and
 * `scheduled_at`. Answers the input, or every field error at once.
 */
export function parseSend(body: unknown, o: { headerKey?: string | null; now?: number } = {}): { input: TxSendInput } | { errors: FieldError[] } {
  const errors: FieldError[] = [];
  if (!body || typeof body !== "object" || Array.isArray(body)) return { errors: [{ field: "body", message: "Send a JSON object." }] };
  const b = body as Record<string, unknown>;
  const email = text(b.email ?? b.draft);
  if (!email) errors.push({ field: "email", message: "Pass the transactional email's ID." });
  const to = text(b.to).toLowerCase();
  if (!to) errors.push({ field: "to", message: "Pass the address to send to." });
  else if (!validAddress(to)) errors.push({ field: "to", message: "Check the to address." });
  const data = cleanData(b.data ?? b.event_properties);
  if (typeof data === "string") errors.push({ field: b.data === undefined && b.event_properties !== undefined ? "event_properties" : "data", message: data });
  const rawKey = text(b.idempotency_key) || text(o.headerKey);
  const input: TxSendInput = { email, to, data: typeof data === "string" ? {} : data, key: rawKey ? rawKey.slice(0, LIMITS.key) : null };

  (["subject", "preheader"] as const).forEach((f) => {
    const v = b[f];
    if (v === undefined || v === null) return;
    if (typeof v !== "string") errors.push({ field: f, message: "Must be text." });
    else if (v.length > LIMITS[f]) errors.push({ field: f, message: `Up to ${LIMITS[f]} characters.` });
    else if (v.trim()) input[f] = v.trim();
  });
  input.fromName = fromNameOf(b.from_name, errors);
  if (b.from !== undefined && b.from !== null) {
    const from = text(b.from).toLowerCase();
    if (!validAddress(from) || !ASCII.test(from) || FROM_BAD.test(from)) errors.push({ field: "from", message: "Pass one address. The name goes in from_name." });
    else input.from = from;
  }
  ([["retry_unclear", "retryUnclear"], ["replies", "replies"], ["optional", "optional"]] as const).forEach(([f, k]) => {
    if (b[f] === undefined || b[f] === null) return;
    if (typeof b[f] !== "boolean") errors.push({ field: f, message: "Must be true or false." });
    else input[k] = b[f] as boolean;
  });
  if (input.replies && b.reply_to !== undefined && b.reply_to !== null) errors.push({ field: "reply_to", message: "Leave this out with replies." });
  finishedOf(b, input, errors);
  if (b.fields !== undefined && b.fields !== null) {
    if (typeof b.fields !== "object" || Array.isArray(b.fields)) errors.push({ field: "fields", message: "Pass an object of field names and values." });
    else if (Object.keys(b.fields).length) input.fields = b.fields as Record<string, unknown>;
  }
  if (b.add_contact !== undefined && b.add_contact !== null) {
    if (typeof b.add_contact !== "boolean") errors.push({ field: "add_contact", message: "Must be true or false." });
    else input.addContact = b.add_contact;
  }
  Object.assign(input, extrasOf(b, errors, o.now));
  return errors.length ? { errors } : { input };
}

/** Base64 holds 3 bytes in every 4 characters. */
const B64_BYTES = 3;
const B64_CHARS = 4;
/** The bytes a base64 string holds. */
export const base64Bytes = (s: string) => Math.floor((s.replace(PADDING, "").length * B64_BYTES) / B64_CHARS);
