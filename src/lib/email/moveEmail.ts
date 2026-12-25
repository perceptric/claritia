// The email to a workspace's owners when their sending domain moves to Amazon SES (docs/ses-plan.md Step 4): the
// records to add, then reminders at 7 and 14 days with only the records still missing.

import type { MailParts } from "../forms/notify.ts";
import { bigNumber, label, recordList, systemMail } from "../mail/kit.ts";
import type { DnsRecord } from "./domains.ts";

export function moveEmail(o: { domain: string; records: DnsRecord[]; step: 0 | 1 | 2; base: string }): MailParts {
  // The first email lists every record; a reminder only those still missing (DMARC only when it's missing too).
  const list = o.records.filter((r) => (o.step === 0 ? r.key !== "dmarc" || r.status !== "verified" : r.status !== "verified"));
  const left = list.length;
  const what = `${left} DNS ${left === 1 ? "record" : "records"}`;
  const done = o.records.length - o.records.filter((r) => r.status !== "verified").length;
  return systemMail({
    subject: o.step === 0 ? `Add ${what} for ${o.domain}` : `Reminder: ${what} left for ${o.domain}`,
    preheader: "Copy, paste, done. Your emails keep going out the whole time.",
    kicker: o.domain,
    title: o.step === 0 ? "A stronger home for your emails" : left === 1 ? "One record to go" : `${left} records to go`,
    sub:
      o.step === 0
        ? `Claritia is migrating email sending to a new provider. Add these records where ${o.domain}'s DNS is managed. Your emails continue to send as they do now, and sending switches automatically once the records are verified.`
        : `These records for ${o.domain} haven't been added yet. Your emails continue to send as they do now, and sending switches once the records are verified.`,
    panel: "sky",
    visual: bigNumber({ value: `${done} of ${o.records.length}`, label: "Records in place", share: o.records.length ? done / o.records.length : 0 }),
    body: label("Records to add") + recordList(list),
    button: { label: "Open Domains", url: `${o.base}/emails/domains` },
    text: list.map((r) => `${r.type}  ${r.name}\n      ${r.value}`),
    foot: `You're receiving this email because you own the workspace that sends from ${o.domain}.`,
  });
}
