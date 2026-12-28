// Replies to transactional emails (docs/transactional-build.md, "Replies"). A send with `replies` has the Reply-To
// r-<send id>@REPLY_DOMAIN. Amazon SES receives that domain's mail and posts each email to SES_REPLY_TOPIC_ARN, whose
// SNS messages come to /api/email/replies. The send's id is random and only its reader has it, so it's what says which
// send this answers. Who a reply is from is only what the email says, so SES's own checks go along with it.

import PostalMime, { type Email } from "postal-mime";
import { isUuid } from "../uuid.ts";
import type { SnsMessage } from "./sns.ts";

type Verdict = { status?: string };
type Received = {
  notificationType?: string;
  receipt?: { recipients?: string[]; spamVerdict?: Verdict; virusVerdict?: Verdict; spfVerdict?: Verdict; dkimVerdict?: Verdict; dmarcVerdict?: Verdict };
  content?: string;
};

export type Reply = {
  from: string | null;
  from_name: string | null;
  subject: string;
  text: string;
  html: string | null;
  message_id: string | null;
  /** An out-of-office note or another automatic answer. */
  auto: boolean;
  spam: boolean;
  /** SES's DMARC check passed, so the From address is real. */
  verified: boolean;
  attachments: { filename: string | null; type: string; size: number }[];
};

const TEXT_MAX = 100_000;
const HTML_MAX = 200_000;
const LINE_MAX = 500;

/** The send a reply address belongs to: "r-<uuid>@reply.acme.com". */
export function sendOf(address: string, domain: string): string | null {
  const [local, host, more] = address.trim().toLowerCase().split("@");
  if (more !== undefined || host !== domain.toLowerCase() || !local?.startsWith("r-")) return null;
  const id = local.slice(2);
  return isUuid(id) ? id : null;
}

const headerOf = (e: Email, name: string) => e.headers.find((h) => h.key === name)?.value.trim().toLowerCase() ?? "";

/** The sends an SES notification answers, and the reply. Null when it isn't a reply, or it carries a virus. */
export async function parseReply(m: Pick<SnsMessage, "Message">, domain: string): Promise<{ sends: string[]; reply: Reply } | null> {
  let r: Received;
  try {
    r = JSON.parse(m.Message) as Received;
  } catch {
    return null;
  }
  if (r.notificationType !== "Received" || typeof r.content !== "string" || r.receipt?.virusVerdict?.status === "FAIL") return null;
  const sends = [...new Set((r.receipt?.recipients ?? []).flatMap((a) => sendOf(a, domain) ?? []))];
  if (!sends.length) return null;
  // The rule's encoding is UTF-8 or Base64, and the notification doesn't say which: an email has colons, base64 never does.
  const e = await PostalMime.parse(r.content.includes(":") ? r.content : Buffer.from(r.content, "base64"));
  const auto = headerOf(e, "auto-submitted");
  return {
    sends,
    reply: {
      from: e.from?.address?.toLowerCase() || null,
      from_name: e.from?.name?.slice(0, LINE_MAX) || null,
      subject: (e.subject ?? "").slice(0, LINE_MAX),
      text: (e.text ?? "").slice(0, TEXT_MAX),
      html: e.html?.slice(0, HTML_MAX) ?? null,
      message_id: e.messageId?.slice(0, LINE_MAX) ?? null,
      auto: (!!auto && auto !== "no") || ["bulk", "junk", "auto_reply"].includes(headerOf(e, "precedence")),
      spam: r.receipt?.spamVerdict?.status === "FAIL",
      verified: r.receipt?.dmarcVerdict?.status === "PASS",
      attachments: e.attachments.map((a) => ({ filename: a.filename, type: a.mimeType, size: typeof a.content === "string" ? a.content.length : a.content.byteLength })),
    },
  };
}
