// What a higher plan adds, as the app shows it (docs/pricing.md, Locked features): on a locked screen (PlanPeek), on
// Settings › Billing (PlanShelf) and in the sidebar's card (PlanNudge). FEATURES in plans.ts says which plan each is on.
// Routing is left out: it has no screen in the app since Scheduling was removed, so there's nothing to show.

import type { DrawingKind } from "../components/app/drawings.ts";
import type { Hue } from "./nav.ts";
import { allows, FEATURES, PAID, planFor, type Feature, type PlanId } from "./plans.ts";

export type Peek = {
  feature: Exclude<Feature, "routing">;
  title: string;
  line: string;
  /** A few words for the sidebar's card. */
  short: string;
  drawing: DrawingKind;
  /** The hue of the part of the app it belongs to. */
  hue: Hue;
};

/** In the order they're shown inside a plan. */
export const PEEKS: Peek[] = [
  { feature: "integrations", title: "Your tools, connected", line: "Send each lead to HubSpot, Slack, Google Sheets and the other tools you use.", short: "Integrations", drawing: "hub", hue: "indigo" },
  { feature: "form_payments", title: "Payments on forms", line: "Get paid in the same form people fill in, through your own Stripe.", short: "payments", drawing: "vault", hue: "sage" },
  { feature: "signatures", title: "Signatures", line: "People sign right in the form, on a phone or a computer.", short: "signatures", drawing: "write", hue: "sage" },
  { feature: "no_badge", title: "Forms without our badge", line: "Your forms show your brand, with no Claritia badge under them.", short: "no badge", drawing: "forms", hue: "sage" },
  { feature: "tracking_domain", title: "Your own tracking domain", line: "Links in your emails open on your address, so readers see a name they know.", short: "Tracking domain", drawing: "patch", hue: "amber" },
  { feature: "inbox_health", title: "Inbox health", line: "Bounces and spam complaints for each inbox, so you can spot a problem early.", short: "inbox health", drawing: "dashboards", hue: "amber" },
  { feature: "partial", title: "Left partway", line: "See the question where each person stopped, so you know what to fix.", short: "partial answers", drawing: "stops", hue: "sage" },
  { feature: "link_domain", title: "Your own domain", line: "Your forms and pages live on your address.", short: "your own domain", drawing: "domains", hue: "sage" },
  { feature: "salesforce", title: "Salesforce", line: "People go in and out of Salesforce on their own, and stay up to date on both sides.", short: "Salesforce", drawing: "settle", hue: "indigo" },
];

export const peekOf = (f: Feature): Peek | null => PEEKS.find((p) => p.feature === f) ?? null;

export type PeekGroup = { plan: PlanId; peeks: Peek[] };

/** What the plan doesn't have yet, by the plan that adds it, nearest first. Empty on Scale. */
export function lockedPeeks(plan: string | null | undefined): PeekGroup[] {
  return PAID.map((id) => ({ plan: id, peeks: PEEKS.filter((p) => FEATURES[p.feature] === id && !allows(plan, p.feature)) })).filter((g) => g.peeks.length);
}

/** "Integrations, payments, signatures and no badge": what the next plan adds, in one line. */
export function peekWords(peeks: Peek[]): string {
  const words = peeks.map((p) => p.short);
  const line = words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
  return line.charAt(0).toUpperCase() + line.slice(1);
}

export const peekPlan = (p: Peek) => planFor(p.feature);
