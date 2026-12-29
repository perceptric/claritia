// What every email sender shares (docs/enrich-workflows-reports.md Part 0): the outgoing shape, the From header and
// the error that sorts a provider's answer into sent, not now, failed or unknown.

export type Outgoing = {
  from: string;
  to: string;
  replyTo?: string | null;
  subject: string;
  html: string;
  text: string;
  headers: { name: string; value: string }[];
  tags: Record<string, string>;
  /** A transactional send's copies and files (199, docs/transactional-newsletter-v4-plan.md T13). */
  cc?: string[];
  bcc?: string[];
  /** content is base64. */
  attachments?: { filename: string; content: string; type?: string | null }[];
  /** "ses": the sending domain has moved to Amazon SES (docs/ses-plan.md). Unset: the domain list decides. */
  via?: "ses";
  /** A campaign or workflow email: it leaves a part of the shared send speed free for everything else. */
  bulk?: boolean;
};

/** How long mail waits before the key is tried again. */
const DENIED_S = 300;

/**
 * A provider's no. later: the provider refused it for now (rate limit) and sent nothing, so it goes back in line
 * without using a try. retry: a server error on a call that's safe to repeat (same idempotency key). unknown: no
 * clear answer, so the email may have gone out and must not be sent again. denied: it refused the server's own key and
 * sent nothing, so every email waits for a working one (later). Anything else failed for good.
 */
export class SendError extends Error {
  status: number;
  code: string;
  later: boolean;
  retry: boolean;
  unknown: boolean;
  /** The provider said the request itself was bad (a bad address in a batch); worth sending one by one. */
  invalid: boolean;
  denied?: "Resend" | "SES";
  retryAfterS: number;
  constructor(message: string, o: { status?: number; code?: string; later?: boolean; retry?: boolean; unknown?: boolean; invalid?: boolean; denied?: "Resend" | "SES"; retryAfterS?: number } = {}) {
    super(message);
    this.status = o.status ?? 0;
    this.code = o.code ?? "";
    this.later = o.later ?? !!o.denied;
    this.retry = o.retry ?? false;
    this.unknown = o.unknown ?? false;
    this.invalid = o.invalid ?? false;
    this.denied = o.denied;
    this.retryAfterS = o.retryAfterS ?? (o.denied ? DENIED_S : 60);
  }
}

export type Outcome = "ok" | "later" | "retry" | "unknown" | "failed";

/** How a thrown error is recorded. */
export function outcomeOf(e: unknown): Outcome {
  const se = e instanceof SendError ? e : null;
  return se?.unknown ? "unknown" : se?.later ? "later" : se?.retry ? "retry" : "failed";
}

/** A From header: the name quoted, or MIME-encoded when it isn't plain ASCII (RFC 2047). */
export function fromHeader(name: string | null | undefined, email: string): string {
  const n = (name ?? "").replace(/[\r\n]+/g, " ").trim();
  if (!n) return email;
  if (/^[\x20-\x7e]*$/.test(n)) return `"${n.replace(/(["\\])/g, "\\$1")}" <${email}>`;
  return `=?UTF-8?B?${Buffer.from(n, "utf8").toString("base64")}?= <${email}>`;
}

/**
 * What the send job needs from a provider (src/lib/email/senders.ts routes between Resend and SES). `keyed`: a repeat of
 * the same key can't make a second email (Resend: yes; SES: no). `batchable`: this one may share a batch call.
 */
export type Sender = {
  send(m: Outgoing, key: string): Promise<string>;
  batch?(items: { out: Outgoing; key: string }[]): Promise<string[]>;
  keyed?(m: Outgoing): boolean;
  batchable?(m: Outgoing): boolean;
};

/** The domain of an address or a From header ("Name <a@b.co>"), lowercased, or "". */
export function domainOf(from: string): string {
  const addr = /<([^>]+)>\s*$/.exec(from)?.[1] ?? from;
  const at = addr.lastIndexOf("@");
  return at < 0 ? "" : addr.slice(at + 1).trim().toLowerCase();
}
