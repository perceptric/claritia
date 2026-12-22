// The email to a workspace's owners when something about its sending needs them (docs/transactional-build.md): a
// domain's records went missing, a domain was turned off, transactional emails paused, or the month's transactional
// emails are nearly or all used. Sent by the sending_note job (worker-intel/jobs/sendingNote.ts).

import { esc, page, type MailParts } from "../forms/notify.ts";
import type { DnsRecord } from "./domains.ts";

export type SendingAbout = "domain_failing" | "domain_off" | "tx_paused" | "tx_limit";

/** What sending_note_info answers (231, 232). */
export type SendingInfo = {
  workspace: string;
  owners: string[];
  domain?: string | null;
  /** When a failing domain is turned off, as an ISO time. */
  until?: string | null;
  records?: DnsRecord[] | null;
  reason?: string | null;
  sends?: number | null;
  cap?: number | null;
};

const FULL = 100;
const n = (x: number | null | undefined) => (x ?? 0).toLocaleString("en-US");
const day = (iso: string) => `${new Date(iso).toLocaleString("en-US", { weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "UTC" })} UTC`;

type Words = { subject: string; line: string; button: string; path: string; records?: DnsRecord[] };

function words(about: SendingAbout, i: SendingInfo, share: number): Words {
  const missing = (i.records ?? []).filter((r) => r.status !== "verified");
  const domain = i.domain ?? "your domain";
  switch (about) {
    case "domain_failing":
      return {
        subject: `${domain}: DNS records are missing`,
        line: `Some DNS records for ${domain} can't be found any more. Your emails still go out. Put the records back${i.until ? ` by ${day(i.until)}` : " within 72 hours"} so sending doesn't stop.`,
        button: "See the records",
        path: "/emails/domains",
        records: missing,
      };
    case "domain_off":
      return {
        subject: `${domain} stopped sending`,
        line: `The DNS records for ${domain} are still missing, so emails from it have stopped. Add the records below and sending starts again on its own.`,
        button: "See the records",
        path: "/emails/domains",
        records: missing,
      };
    case "tx_paused":
      return {
        subject: "Transactional emails are paused",
        line: `${i.reason || "Too many of your transactional emails bounced or were marked as spam"}. New ones are refused until you start them again, and the ones already waiting are kept. Your campaigns and workflows aren't affected.`,
        button: "See what happened",
        path: "/emails/transactional/logs",
      };
    case "tx_limit":
      return share >= FULL
        ? {
            subject: "Your transactional emails for this month are used up",
            line: `${i.workspace} has sent ${n(i.sends)} transactional emails this month, all that its plan includes. New ones are refused until the 1st, or until you change your plan.`,
            button: "See plans",
            path: "/settings/billing",
          }
        : {
            subject: `${share}% of your transactional emails are used`,
            line: `${i.workspace} has sent ${n(i.sends)} of the ${n(i.cap)} transactional emails its plan includes each month. At ${n(i.cap)}, new ones are refused until the 1st.`,
            button: "See plans",
            path: "/settings/billing",
          };
  }
}

export function sendingEmail(about: SendingAbout, i: SendingInfo, o: { base: string; share?: number }): MailParts {
  const w = words(about, i, o.share ?? FULL);
  const link = `${o.base.replace(/\/$/, "")}${w.path}`;
  const cell = "padding:8px 10px 8px 0;border-bottom:1px solid #e7e7e9;font:12px/1.5 ui-monospace,Menlo,monospace;word-break:break-all;vertical-align:top";
  const table = w.records?.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;border-top:1px solid #e7e7e9">${w.records.map((r) => `<tr><td style="${cell}">${esc(r.type)}</td><td style="${cell}">${esc(r.name)}</td><td style="${cell}">${esc(r.value)}</td></tr>`).join("")}</table>`
    : "";
  const html = page(
    `<p style="margin:0 0 6px;font-size:18px;font-weight:600">${esc(w.subject)}</p>` +
      `<p style="margin:0 0 18px">${esc(w.line)}</p>${table}` +
      `<p style="margin:0"><a href="${esc(link)}" style="display:inline-block;background:#0a0a0a;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:6px;font-weight:600">${esc(w.button)}</a></p>`,
    w.line,
  );
  const text = [w.line, "", ...(w.records ?? []).map((r) => `${r.type}  ${r.name}\n      ${r.value}`), ...(w.records?.length ? [""] : []), `${w.button}: ${link}`].join("\n");
  return { subject: w.subject, html, text };
}
