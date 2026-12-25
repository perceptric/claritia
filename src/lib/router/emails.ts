// The router's emails (docs/router.md 3.8 and Part 17): a new lead to its rep, a lead with no owner to the owners,
// and the response-time nudge. Every value from a person is escaped. Server only.

import type { MailParts } from "../forms/notify.ts";
import { bigNumber, first, iconTile, personCard, row, systemMail, table } from "../mail/kit.ts";

const FOOT = "You're receiving this email because Routing on Claritia gives you leads.";
const gap = `<div style="height:12px;font-size:0;line-height:0">&nbsp;</div>`;

export type RoutedView = { lead: string; company: string | null; from: string | null; why: string; link: string; unassigned?: boolean };

/** To a rep when the router gives them a lead, or to the owners when no one could take it (docs/router.md 3.8). */
export function leadRoutedEmail(v: RoutedView): MailParts {
  const facts = [
    { icon: "list", name: "Came from", line: v.from ?? "" },
    { icon: "target", name: v.unassigned ? "Why it's waiting" : "Why it's yours", line: v.why },
  ].filter((x) => x.line);
  return systemMail({
    subject: v.unassigned ? `Lead awaiting assignment: ${v.lead}` : `New lead: ${v.lead}${v.company ? `, ${v.company}` : ""}`,
    preheader: v.why,
    kicker: v.unassigned ? "Waiting for an owner" : "Your new lead",
    title: v.unassigned ? `${v.lead} needs an owner` : `${v.lead} is yours`,
    sub: v.unassigned ? "They wrote to you and nobody has them yet. Pick the right person, and they'll hear from a human soon." : "They're thinking about you right now. A short, personal note in the next few minutes goes a long way.",
    panel: v.unassigned ? "butter" : "mint",
    visual: personCard({ name: v.lead, line: v.company ?? "" }),
    body: table(facts.map((f) => row({ tile: iconTile(f.icon), name: f.name, line: f.line })).join("")),
    button: { label: v.unassigned ? "Assign this lead" : "Open lead", url: v.link },
    text: [v.company ? `Company: ${v.company}` : "", ...facts.map((f) => `${f.name}: ${f.line}`)].filter(Boolean),
    foot: v.unassigned ? "You're receiving this email because you own this workspace on Claritia." : FOOT,
  });
}

/** A response-time nudge to the rep, or the note that the time ran out (docs/router.md Part 17). `share` is the time used, 0 to 1. */
export function slaEmail(v: { lead: string; company: string | null; left: string | null; share?: number; link: string }): MailParts {
  const name = v.lead.includes("@") ? v.lead : first(v.lead);
  return systemMail({
    subject: v.left ? `${v.lead} is waiting: ${v.left} remaining` : `${v.lead} exceeded the response time`,
    preheader: v.left ? "Open the lead and contact them." : "Contact them now.",
    kicker: v.left ? "Time to reply" : "Past the response time",
    title: v.left ? `There's still time to be the first to answer ${name}` : `${name} is still hoping to hear from you`,
    sub: v.left ? "Two honest sentences are enough: that you read what they wrote, and when you can talk." : "The response time has passed, and a late reply is still far better than none. Say sorry once, then help.",
    panel: "butter",
    visual: personCard({ name: v.lead, line: v.company ?? "" }) + (v.left ? gap + bigNumber({ value: v.left, label: "Remaining to respond", share: v.share, tone: "butter" }) : ""),
    body: "",
    button: { label: v.left ? "Write to them" : "Open lead", url: v.link },
    text: v.company ? [`Company: ${v.company}`] : [],
    foot: FOOT,
  });
}
