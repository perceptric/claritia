// Raw email messages for sends over SMTP or a raw API: the headers, the text and HTML parts, encoded words for names
// and subjects. Used by the worker's alerts, team emails, exports and texts. Server only.

import { fromHeader } from "./provider.ts";

export type MailParts = { subject: string; html: string; text: string };

// MIME ------------------------------------------------------------------------------------------------------------

const oneLine = (s: string) => s.replace(/[\r\n\t]+/g, " ").replace(/\s{2,}/g, " ").trim();
const ADDRESS = /^[^\s@<>()",;:\\[\]]+@[^\s@<>()",;:\\[\]]+\.[^\s@<>()",;:\\[\]]+$/;
export const validAddress = (s: string) => ADDRESS.test(s) && s.length <= 254;

/** A header value as RFC 2047 encoded words when it isn't plain ASCII, split so no word passes 75 characters. */
export function encodeHeader(value: string): string {
  const v = oneLine(value);
  if (/^[\x20-\x7e]*$/.test(v)) return v;
  const words: string[] = [];
  let cur = "";
  for (const ch of v) {
    if (Buffer.byteLength(cur + ch, "utf8") > 45) {
      words.push(cur);
      cur = "";
    }
    cur += ch;
  }
  if (cur) words.push(cur);
  return words.map((w) => `=?UTF-8?B?${Buffer.from(w, "utf8").toString("base64")}?=`).join("\r\n ");
}

const b64 = (s: string) => (Buffer.from(s, "utf8").toString("base64").match(/.{1,76}/g) ?? [""]).join("\r\n");

export type MimeInput = {
  from: { name?: string | null; email: string };
  to: string;
  replyTo?: string | null;
  subject: string;
  html: string;
  text: string;
  date?: Date;
  /** Makes the part boundaries; random when not given. */
  boundary?: string;
  /** More headers (List-Unsubscribe on a workflow email sent from someone's own mailbox). */
  extra?: { name: string; value: string }[];
};

/** The whole message, ready for a raw send over SMTP. Refuses addresses that could break the headers. */
export function mime(m: MimeInput): string {
  if (!validAddress(m.to)) throw new Error(`Not an email address: ${m.to}`);
  if (!validAddress(m.from.email)) throw new Error(`Not an email address: ${m.from.email}`);
  if (m.replyTo && !validAddress(m.replyTo)) throw new Error(`Not an email address: ${m.replyTo}`);
  const tag = m.boundary ?? Math.random().toString(36).slice(2, 12);
  const alt = `alt_${tag}`;
  const headers = [
    `From: ${fromHeader(m.from.name ? oneLine(m.from.name) : null, m.from.email)}`,
    `To: ${m.to}`,
    ...(m.replyTo ? [`Reply-To: ${m.replyTo}`] : []),
    `Subject: ${encodeHeader(m.subject)}`,
    `Date: ${(m.date ?? new Date()).toUTCString()}`,
    "MIME-Version: 1.0",
    ...(m.extra ?? []).filter((h) => /^[A-Za-z][A-Za-z0-9-]{1,60}$/.test(h.name) && !/[\r\n]/.test(h.value)).map((h) => `${h.name}: ${h.value}`),
  ];
  const part = (type: string, body: string) => [`Content-Type: ${type}`, "Content-Transfer-Encoding: base64", "", b64(body)].join("\r\n");
  const alternative = [
    `--${alt}`,
    part("text/plain; charset=UTF-8", m.text),
    `--${alt}`,
    part("text/html; charset=UTF-8", m.html),
    `--${alt}--`,
  ].join("\r\n");
  return [...headers, `Content-Type: multipart/alternative; boundary="${alt}"`, "", alternative, ""].join("\r\n");
}
