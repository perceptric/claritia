// The final email for one message: tracked links, the parts meant for this person (conditions from the email
// builder), merge values, the preheader, the footer a marketing email can't drop, and the one-click unsubscribe
// headers Gmail and Yahoo require of bulk senders (RFC 8058).

import { fromHeader, type Outgoing } from "./provider.ts";
import { fillData, fillMerge } from "../workflows/merge.ts";
import { makeToken, rewriteLinks } from "./track.ts";
import { applyConditions } from "../design/email/compile.ts";
import { fillValues } from "../emails/snippets.ts";

/** What send_claim hands the worker for each message (supabase/migrations/039_email.sql). */
export type Claimed = {
  id: string;
  to: string;
  contact_id: string | null;
  email_id: string;
  kind: "broadcast" | "journey" | "one_to_one" | "test" | "transactional";
  marketing: boolean;
  subject: string;
  preheader: string | null;
  html: string;
  text: string;
  links: string[];
  from_name: string | null;
  from_email: string;
  reply_to: string | null;
  address: string | null;
  topic: string | null;
  mail_from: string | null;
  /** Which provider sends this domain's mail now (145_ses_domains.sql); Resend when the database doesn't say. */
  provider?: "resend" | "ses";
  per_second: number;
  /** Tries so far, this one included (067_resend.sql). */
  attempts?: number;
  /** Merge values for {{first_name|there}} and the rest (069_workflows.sql). */
  vars?: Record<string, string | null> | null;
  /** A transactional send's own copies, X- headers, tags and files (199_transactional_v2.sql). */
  cc?: string[] | null;
  bcc?: string[] | null;
  headers?: Record<string, string> | null;
  tags?: { name: string; value: string }[] | null;
  attachments?: { filename: string; type: string | null; content: string }[] | null;
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const oneLine = (s: string) => s.replace(/[\r\n]+/g, " ").trim();

export const READER_LIKE = 0;
export const READER_COMMENT = 1;
/** The share token's link number for a Recommendations block's Join (the /j route); 0 is the post's Share. */
export const SHARE_JOIN = 2;
// A Recommendations block's Join link (newsletterBlocks.ts): "{{join.0a1b…}}" with 32 hex digits matches; "{{join.x}}" doesn't.
// https://regex101.com/?regex=%5C%7B%5C%7Bjoin%5C.(%5B0-9a-f%5D%7B32%7D)%5C%7D%5C%7D&testString=%7B%7Bjoin.0123456789abcdef0123456789abcdef%7D%7D
const JOIN_TAG = /\{\{join\.([0-9a-f]{32})\}\}/g;
// A Referral block's link: "{{referral_link}}" matches; "{{referral_count}}" doesn't.
// https://regex101.com/?regex=%5C%7B%5C%7Breferral_link%5C%7D%5C%7D&testString=%7B%7Breferral_link%7D%7D
const REFERRAL_TAG = /\{\{referral_link\}\}/g;
/** A poll answer's reader link: this plus the answer's number (0 to 4). */
export const READER_POLL = 8;
// A Poll block's answer address, the block in group 1 and the answer in group 2: "{{poll_url:ab12cd34:1}}" matches;
// "{{poll_url}}" doesn't. https://regex101.com/?regex=%5C%7B%5C%7Bpoll_url%3A(%5Ba-z0-9%5D%7B1%2C24%7D)%3A(%5B0-4%5D)%5C%7D%5C%7D&testString=%7B%7Bpoll_url%3Aab12cd34%3A1%7D%7D
const POLL_URL = /\{\{poll_url:([a-z0-9]{1,24}):([0-4])\}\}/g;

export const linkBase = (env: NodeJS.ProcessEnv = process.env) => env.APP_URL?.trim().replace(/\/+$/, "") || "https://app.tryclaritia.com";

export function renderMessage(m: Claimed, o: { base: string; secret?: string }): Outgoing {
  const unsubToken = makeToken({ kind: "unsub", message: m.id, link: 0 }, o.secret);
  const unsub = `${o.base}/u/${unsubToken}`;
  // Merge values: as typed in the subject and text, escaped in the html.
  const vars = m.vars ?? {};
  const htmlVars = Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, v ? esc(v) : v]));
  // Links take their place first, as stored (emails.links), so a part left out for this person or a merge value can
  // never move a click onto another link.
  let html = rewriteLinks(m.html, (i) => `${o.base}/c/${makeToken({ kind: "click", message: m.id, link: i }, o.secret)}`);
  let text = m.text;
  html = applyConditions(html, vars);
  text = applyConditions(text, vars);
  // Values from inline snippets (src/lib/emails/snippets.ts): this reader's, or the snippet's fallback.
  html = fillValues(html, vars, true);
  text = fillValues(text, vars, false);
  // An email built with blocks carries its own footer: its unsubscribe link and the sender's address go in here. If
  // this person's copy has none (a condition left it out), the fixed footer below is added as for any email.
  const ownFooter = html.includes("{{unsubscribe_url}}");
  const address = oneLine(m.address ?? "");
  html = html.replace(/\{\{unsubscribe_url\}\}/g, unsub).replace(/\{\{company_address\}\}/g, esc(address));
  // A newsletter issue's "Manage what you get" line (184): the same signed token opens the reader's preference page.
  html = html.replace(/\{\{preferences_url\}\}/g, `${o.base}/p/${unsubToken}`);
  text = text.replace(/\{\{unsubscribe_url\}\}/g, unsub).replace(/\{\{company_address\}\}/g, address);
  // A post's Like, Comment and Share line (docs/newsletter-v3-plan.md): the like and comment links sign the reader in
  // to the post's page, the share link carries their referral code.
  // A Poll block's answers (docs/v4-kb.md): each opens /r with this reader's signed token and records the answer.
  html = html.replace(POLL_URL, (_, block: string, answer: string) => `${o.base}/r/${makeToken({ kind: "reader", message: m.id, link: READER_POLL + Number(answer) }, o.secret)}?b=${block}`);
  text = text.replace(POLL_URL, (_, block: string, answer: string) => `${o.base}/r/${makeToken({ kind: "reader", message: m.id, link: READER_POLL + Number(answer) }, o.secret)}?b=${block}`);
  if (html.includes("{{like_url}}") || html.includes("{{share_url}}")) {
    const reader = (link: number) => `${o.base}/r/${makeToken({ kind: "reader", message: m.id, link }, o.secret)}`;
    html = html
      .replace(/\{\{like_url\}\}/g, reader(READER_LIKE))
      .replace(/\{\{comment_url\}\}/g, reader(READER_COMMENT))
      .replace(/\{\{share_url\}\}/g, `${o.base}/s/${makeToken({ kind: "share", message: m.id, link: 0 }, o.secret)}`);
  }
  // A newsletter's own blocks (newsletterBlocks.ts): the reader's referral link (its path from 204's email_messages
  // trigger), and each recommended newsletter's Join, signed with this message so the /j page knows who joins.
  const referral = `${o.base}${typeof vars.referral_path === "string" && vars.referral_path.startsWith("/n/") ? vars.referral_path : ""}`;
  html = html.replace(REFERRAL_TAG, esc(referral));
  text = text.replace(REFERRAL_TAG, referral);
  if (html.includes("{{join.") || text.includes("{{join.")) {
    const join = `${o.base}/j/${makeToken({ kind: "share", message: m.id, link: SHARE_JOIN }, o.secret)}`;
    html = html.replace(JOIN_TAG, (_, hex: string) => `${join}/${hex}`);
    text = text.replace(JOIN_TAG, (_, hex: string) => `${join}/${hex}`);
  }
  // A transactional email's {{fields}} are the API call's data; every other email's are the contact's merge fields.
  const fill = m.kind === "transactional" ? fillData : fillMerge;
  html = fill(html, htmlVars);
  text = fill(text, vars);
  m = { ...m, subject: fill(m.subject, vars), preheader: m.preheader ? fill(m.preheader, vars) : m.preheader };

  if (m.preheader?.trim()) {
    const pre = `<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(oneLine(m.preheader))}</div>`;
    html = /<body[^>]*>/i.test(html) ? html.replace(/<body[^>]*>/i, (b) => `${b}${pre}`) : `${pre}${html}`;
  }

  const headers: Outgoing["headers"] = [];
  if (m.marketing && ownFooter) headers.push({ name: "List-Unsubscribe", value: `<${unsub}>` }, { name: "List-Unsubscribe-Post", value: "List-Unsubscribe=One-Click" });
  else if (m.marketing) {
    const who = [m.from_name, m.address].map((x) => oneLine(x ?? "")).filter(Boolean);
    const footer =
      `<div style="margin:32px 0 0;padding:16px 0 0;border-top:1px solid #e5e7eb;font:12px/1.6 -apple-system,Segoe UI,Arial,sans-serif;color:#6b7280;text-align:center">` +
      (who.length ? `${esc(who.join(" · "))}<br>` : "") +
      `<a href="${unsub}" style="color:#6b7280;text-decoration:underline">Unsubscribe</a></div>`;
    html = /<\/body>/i.test(html) ? html.replace(/<\/body>/i, `${footer}</body>`) : `${html}${footer}`;
    text = `${text.trimEnd()}\n\n--\n${who.length ? `${who.join(" · ")}\n` : ""}Unsubscribe: ${unsub}\n`;
    headers.push({ name: "List-Unsubscribe", value: `<${unsub}>` }, { name: "List-Unsubscribe-Post", value: "List-Unsubscribe=One-Click" });
  }

  // Opens (152): a 1-pixel image at the very end of a marketing email, signed like the links. Tests have none.
  if (m.marketing && m.kind !== "test") {
    const pixel = `<img src="${o.base}/o/${makeToken({ kind: "open", message: m.id, link: 0 }, o.secret)}" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0;margin:0;padding:0;overflow:hidden">`;
    html = /<\/body>/i.test(html) ? html.replace(/<\/body>(?![\s\S]*<\/body>)/i, `${pixel}</body>`) : `${html}${pixel}`;
  }

  // A transactional send's own X- headers and tags (T13); ours keep their names.
  for (const [name, value] of Object.entries(m.headers ?? {})) if (/^X-/i.test(name)) headers.push({ name, value: oneLine(String(value)) });
  const own = Object.fromEntries((m.tags ?? []).map((t) => [t.name, t.value]));
  return {
    from: fromHeader(m.from_name, m.from_email),
    to: m.to,
    replyTo: m.reply_to,
    subject: oneLine(m.subject),
    html,
    text,
    headers,
    tags: { ...own, message: m.id, email: m.email_id },
    ...(m.cc?.length ? { cc: m.cc } : {}),
    ...(m.bcc?.length ? { bcc: m.bcc } : {}),
    ...(m.attachments?.length ? { attachments: m.attachments } : {}),
    ...(m.provider === "ses" ? { via: "ses" as const } : {}),
  };
}
