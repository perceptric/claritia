// Transactional emails over SMTP (docs/transactional-build.md, "SMTP"), for tools that only speak SMTP: sign-in
// services such as Supabase Auth, WordPress, older apps. It takes a message, turns it into the same send
// POST /api/v1/emails/send-batch takes, and answers with what the API said. It keeps nothing: a message is accepted
// only once the API has queued it. Every limit, block list and log is the API's.
//   username  the email's ID in Logs, such as sign-in (made on the first send)
//   password  an API key with emails:send. Without one nothing is taken, so this is never an open relay.
// It speaks plain SMTP inside the server's Docker network: Traefik ends TLS on port 465 (README, SMTP). Never publish
// this port itself, since passwords would cross the internet unencrypted.

import { createHash, randomUUID } from "node:crypto";
import PostalMime from "postal-mime";
import { SMTPServer } from "smtp-server";

const MAX_BYTES = 14 * 1024 * 1024; // 10 MB of files as base64, with room for the words
const MAX_RECIPIENTS = 50;
const MAX_CLIENTS = 200;
const IDLE_MS = 60_000;
const SLUG_MAX = 50;
const HEADERS_MAX = 10;
const HEADER_MAX = 996;
const FILENAME_MAX = 200;
const NAME_MAX = 100;
const SUBJECT_MAX = 255;
/** Waits between tries at the API, short enough that a sign-in service is still listening (many give up at 10 to 30 s). */
const RETRY_MS = [500, 2000];
// The headers a message keeps; txInput.ts has the same list, and the API checks each one.
const KEPT = new Set(["list-unsubscribe", "list-unsubscribe-post", "list-id", "list-help", "in-reply-to", "references", "auto-submitted", "precedence", "feedback-id", "importance", "priority"]);

/** An SMTP refusal: 4xx is "try again later", 5xx is "no". */
const refuse = (code, message) => Object.assign(new Error(message.replace(/[\r\n]+/g, " ").slice(0, 400)), { responseCode: code });
/** The email's ID from the username: "Sign In" is "sign-in". */
export const emailId = (user) =>
  String(user ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, SLUG_MAX)
    .replace(/-+$/, "") || "smtp";
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The API's sends for one message: one a recipient, each addressed to that person alone. */
export async function sendsOf(raw, { user, from, to }) {
  const m = await PostalMime.parse(raw, { attachmentEncoding: "base64" });
  const sender = (m.from?.address || from || "").toLowerCase();
  if (!sender) throw refuse(554, "The message has no From address.");
  if (!m.subject?.trim()) throw refuse(554, "The message has no Subject.");
  if (!m.html?.trim() && !m.text?.trim()) throw refuse(554, "The message is empty.");
  if (m.html && m.attachments.some((a) => a.contentId && m.html.includes(`cid:${a.contentId.replace(/^<|>$/g, "")}`))) throw refuse(554, "Pictures inside the message aren't supported. Link to them with https addresses.");
  const kept = m.headers.filter((h) => (KEPT.has(h.key) || h.key.startsWith("x-")) && h.key.length + h.value.length <= HEADER_MAX && /^[\x20-\x7e]+$/.test(h.value));
  // The standard ones first, so a client's own X- headers never push out an unsubscribe link.
  const headers = Object.fromEntries([...kept.filter((h) => KEPT.has(h.key)), ...kept.filter((h) => !KEPT.has(h.key))].slice(0, HEADERS_MAX).map((h) => [h.key, h.value]));
  const replyTo = m.replyTo?.find((a) => a.address)?.address;
  // The same message again (the client never saw our answer) has the same id and words, so the API sends it once.
  const key = m.messageId ? createHash("sha256").update(m.messageId).update("\n").update(raw).digest("hex") : randomUUID();
  return [...new Set(to.map((a) => a.toLowerCase()))].map((address) => ({
    email: emailId(user),
    to: address,
    from: sender,
    ...(m.from?.name ? { from_name: m.from.name.replace(/[\x00-\x1f\x7f]+/g, " ").trim().slice(0, NAME_MAX) } : {}),
    subject: m.subject.trim().slice(0, SUBJECT_MAX),
    html: m.html?.trim() ? m.html : `<div style="white-space:pre-wrap">${esc(m.text)}</div>`,
    ...(m.text?.trim() ? { text: m.text } : {}),
    ...(replyTo ? { reply_to: replyTo } : {}),
    ...(Object.keys(headers).length ? { headers } : {}),
    ...(m.attachments.length
      ? { attachments: m.attachments.map((a, i) => ({ filename: (a.filename || `file-${i + 1}`).replace(/[\\/\x00-\x1f\x7f]+/g, "-").slice(0, FILENAME_MAX), content: a.content, content_type: a.mimeType })) }
      : {}),
    // Once SMTP says 250 the client forgets the message, so one the mail service never confirmed is tried again.
    retry_unclear: true,
    idempotency_key: `smtp:${createHash("sha256").update(`${key}\n${address}`).digest("hex")}`,
  }));
}

/** An API refusal as SMTP's. Rate limits, a repeat still being made and our own trouble pass; the rest won't. */
const passes = (status, type) => status === 429 || status === 409 || status >= 500 || type === "rate_limit_error";

/**
 * @param {{ checkKey: (key: string) => Promise<"ok" | "no" | "expired" | "scope">,
 *   post: (key: string, sends: object[]) => Promise<{ status: number, body: any }>,
 *   log?: (...a: unknown[]) => void, waits?: number[], name?: string }} deps
 */
export function createSmtp(deps) {
  const log = deps.log ?? (() => {});
  const waits = deps.waits ?? RETRY_MS;

  async function hand(key, sends, tries = 0) {
    let r;
    try {
      r = await deps.post(key, sends);
    } catch (e) {
      r = { status: 503, body: { error: { message: "Claritia can't be reached. Try again." } }, why: e?.message };
    }
    // Safe to repeat: every send carries its idempotency key.
    if (r.status >= 500 && tries < waits.length) {
      await new Promise((go) => setTimeout(go, waits[tries]));
      return hand(key, sends, tries + 1);
    }
    if (r.status >= 300) {
      if (r.status >= 500) log("smtp: the API answered", r.status, r.why ?? "");
      const e = r.body?.error ?? {};
      throw refuse(passes(r.status, e.type) ? 451 : 554, e.message ?? "The message was refused.");
    }
    const bad = (r.body?.data ?? []).filter((x) => x.error);
    if (bad.length) {
      const some = bad.length < sends.length ? `${bad.length} of ${sends.length} recipients refused (${bad.map((x) => x.to).join(", ")}): ` : "";
      // Trying again is safe for the ones that went: their keys answer with the first send.
      throw refuse(bad.some((x) => passes(0, x.error.type) || x.error.code === "idempotency_in_progress") ? 451 : 554, some + bad[0].error.message);
    }
    return r.body?.data ?? [];
  }

  const server = new SMTPServer({
    name: deps.name ?? "smtp.tryclaritia.com",
    banner: "Claritia",
    logger: false,
    authMethods: ["PLAIN", "LOGIN"],
    allowInsecureAuth: true, // TLS ended at Traefik
    disabledCommands: ["STARTTLS"],
    disableReverseLookup: true,
    size: MAX_BYTES,
    maxRecipients: MAX_RECIPIENTS,
    maxClients: MAX_CLIENTS,
    socketTimeout: IDLE_MS,
    closeTimeout: 5_000,
    onAuth(auth, _session, done) {
      const key = String(auth.password ?? "").trim();
      deps.checkKey(key).then(
        (r) => {
          if (r === "ok") return done(null, { user: { id: String(auth.username ?? ""), key } });
          done(refuse(535, r === "expired" ? "This API key has expired. Create a new one in Settings." : r === "scope" ? "This API key can't send emails. It needs the emails:send scope." : "Use a Claritia API key as the password."));
        },
        (e) => {
          log("smtp: couldn't check a key", e?.message);
          done(refuse(454, "Claritia can't check the key right now. Try again."));
        },
      );
    },
    onData(stream, session, done) {
      const parts = [];
      stream.on("data", (d) => {
        // Past the limit the rest is read and dropped, so the client hears why.
        if (stream.sizeExceeded) parts.length = 0;
        else parts.push(d);
      });
      stream.on("error", done);
      stream.on("end", async () => {
        try {
          if (stream.sizeExceeded) throw refuse(552, "The message is over 14 MB.");
          const { id, key } = session.user;
          const sends = await sendsOf(Buffer.concat(parts), { user: id, from: session.envelope.mailFrom?.address, to: session.envelope.rcptTo.map((a) => a.address) });
          const data = await hand(key, sends);
          done(null, `Queued as ${data.map((x) => x.id).join(", ").slice(0, 300)}`);
        } catch (e) {
          if (!e?.responseCode) log("smtp: couldn't read a message", e?.message);
          done(e?.responseCode ? e : refuse(554, "The message couldn't be read."));
        }
      });
    },
  });
  // A client that drops its connection is no reason to stop.
  server.on("error", (e) => log("smtp:", e?.message));
  return server;
}
