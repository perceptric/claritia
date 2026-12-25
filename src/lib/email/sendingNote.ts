// The email to a workspace's owners when something about its sending needs them (docs/transactional-build.md): a
// domain's records went missing, a domain was turned off, transactional emails paused, or the month's transactional
// emails are nearly or all used. Sent by the sending_note job (worker-intel/jobs/sendingNote.ts).

import type { MailParts } from "../forms/notify.ts";
import { bigNumber, checks, label, recordList, steps, systemMail, type Panel } from "../mail/kit.ts";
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

type Words = { subject: string; kicker: string; title: string; line: string; panel: Panel; visual: string; next?: { title: string; line: string }[]; button: string; path: string; records?: DnsRecord[] };

/** Every record of the domain by name, found or missing, so what's left to fix is plain to see. */
const recordChecks = (i: SendingInfo) => checks((i.records ?? []).map((r) => ({ text: `${r.type} ${r.name}`, ok: r.status === "verified", mono: true })));

function words(about: SendingAbout, i: SendingInfo, share: number): Words {
  const missing = (i.records ?? []).filter((r) => r.status !== "verified");
  const domain = i.domain ?? "your domain";
  const count = missing.length === 1 ? "One record" : `${n(missing.length)} records`;
  switch (about) {
    case "domain_failing":
      return {
        subject: `${domain}: DNS records are missing`,
        kicker: "Still sending",
        title: missing.length ? `${count} to put back` : "Your DNS needs a quick look",
        line: `Your emails are still going out. Some DNS records for ${domain} are no longer detected, so put them back${i.until ? ` by ${day(i.until)}` : " within 72 hours"} and nobody will notice a thing.`,
        panel: "butter",
        visual: recordChecks(i),
        button: "Open Domains",
        path: "/emails/domains",
        records: missing,
      };
    case "domain_off":
      return {
        subject: `${domain} stopped sending`,
        kicker: "Sending stopped",
        title: missing.length ? `${count} to get sending again` : "Your domain stopped sending",
        line: `The DNS records for ${domain} are still missing, so sending from this domain has stopped. Add the records below and sending resumes automatically.`,
        panel: "butter",
        visual: recordChecks(i),
        button: "Open Domains",
        path: "/emails/domains",
        records: missing,
      };
    case "tx_paused":
      return {
        subject: "Transactional emails are paused",
        kicker: "Paused to protect your sending",
        title: "We paused these before they could hurt your name",
        line: `${i.reason || "Too many of your transactional emails bounced or were marked as spam"}. New emails are rejected until you resume sending, and queued emails are kept. Your campaigns and workflows aren't affected.`,
        panel: "butter",
        visual: checks([
          { text: "Campaigns and workflows are sending", ok: true },
          { text: "Queued emails are kept", ok: true },
          { text: "Transactional emails are paused", ok: false },
        ]),
        next: [
          { title: "Look at what bounced", line: "The log shows each address and the reason" },
          { title: "Remove those addresses in your app", line: "So the next send is a clean one" },
          { title: "Resume sending", line: "Queued emails go out from there" },
        ],
        button: "Open the log",
        path: "/emails/transactional/logs",
      };
    case "tx_limit":
      return share >= FULL
        ? {
            subject: "You've reached this month's transactional email limit",
            kicker: "A full month",
            title: "You've filled this month's plan",
            line: `${i.workspace} has sent ${n(i.sends)} transactional emails this month, the maximum for its plan. New emails are rejected until the 1st, or until you change your plan.`,
            panel: "butter",
            visual: bigNumber({ value: n(i.sends), label: "Transactional emails this month", share: 1, tone: "butter" }),
            button: "View plans",
            path: "/settings/billing",
          }
        : {
            subject: `${share}% of your transactional emails are used`,
            kicker: "Growing fast",
            title: "Your app is keeping busy",
            line: `${i.workspace} has sent ${n(i.sends)} of the ${n(i.cap)} transactional emails its plan includes each month. At ${n(i.cap)}, new emails are rejected until the 1st, so this is a good moment to add room.`,
            panel: "butter",
            visual: bigNumber({ value: n(i.sends), label: `Of ${n(i.cap)} transactional emails this month`, share: share / FULL, tone: "butter" }),
            button: "View plans",
            path: "/settings/billing",
          };
  }
}

export function sendingEmail(about: SendingAbout, i: SendingInfo, o: { base: string; share?: number }): MailParts {
  const w = words(about, i, o.share ?? FULL);
  return systemMail({
    subject: w.subject,
    preheader: w.line,
    kicker: w.kicker,
    title: w.title,
    sub: w.line,
    panel: w.panel,
    visual: w.visual,
    body: w.records?.length ? label("Records to add") + recordList(w.records) : w.next ? steps(w.next) : "",
    button: { label: w.button, url: `${o.base.replace(/\/$/, "")}${w.path}` },
    text: w.records?.length ? w.records.map((r) => `${r.type}  ${r.name}\n      ${r.value}`) : (w.next ?? []).map((s, k) => `${k + 1}. ${s.title}: ${s.line}`),
    foot: `You're receiving this email because you own ${i.workspace} on Claritia.`,
  });
}
