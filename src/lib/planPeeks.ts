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
  { feature: "integrations", title: "Integrations", line: "Sync leads to HubSpot, Slack, Google Sheets and other tools.", short: "Integrations", drawing: "hub", hue: "indigo" },
  { feature: "form_payments", title: "Payments on forms", line: "Collect payments in your forms through your Stripe account.", short: "payments", drawing: "vault", hue: "sage" },
  { feature: "signatures", title: "Signatures", line: "Collect electronic signatures in the form on any device.", short: "signatures", drawing: "write", hue: "sage" },
  { feature: "no_badge", title: "Forms without our badge", line: "Publish forms with your branding and no Claritia badge.", short: "no badge", drawing: "forms", hue: "sage" },
  { feature: "tracking_domain", title: "Custom tracking domain", line: "Use your own domain for links in your emails.", short: "Tracking domain", drawing: "patch", hue: "amber" },
  { feature: "inbox_health", title: "Deliverability", line: "Monitor bounces and spam complaints by mailbox provider.", short: "Deliverability", drawing: "dashboards", hue: "amber" },
  { feature: "partial", title: "Partial submissions", line: "Identify the question where each respondent stopped.", short: "Partial submissions", drawing: "stops", hue: "sage" },
  { feature: "link_domain", title: "Custom domain", line: "Host your forms and pages on your own domain.", short: "Custom domain", drawing: "domains", hue: "sage" },
  { feature: "salesforce", title: "Salesforce", line: "Keep contacts synced with Salesforce in both directions.", short: "Salesforce", drawing: "settle", hue: "indigo" },
];

export const peekOf = (f: Feature): Peek | null => PEEKS.find((p) => p.feature === f) ?? null;

export type PeekGroup = { plan: PlanId; peeks: Peek[] };

/** What the plan doesn't have yet, by the plan that adds it, nearest first. Empty on Scale. `open`: false once a trial has ended. */
export function lockedPeeks(plan: string | null | undefined, open = true): PeekGroup[] {
  return PAID.map((id) => ({ plan: id, peeks: PEEKS.filter((p) => FEATURES[p.feature] === id && !allows(plan, p.feature, open)) })).filter((g) => g.peeks.length);
}

/** "Integrations, payments, signatures and no badge": what the next plan adds, in one line. */
export function peekWords(peeks: Peek[]): string {
  const words = peeks.map((p) => p.short);
  const line = words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
  return line.charAt(0).toUpperCase() + line.slice(1);
}

export const peekPlan = (p: Peek) => planFor(p.feature);
