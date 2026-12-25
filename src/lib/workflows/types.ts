// A workflow (docs/enrich-workflows-reports.md Part 2): a trigger, then a column of steps. Branch, Split and Wait
// until hold two paths, which hold more steps, three levels deep at most. The editor, the checks, Try a contact and
// the worker all read this one shape.

import type { Cond } from "../router/types.ts";
import type { EmailDoc } from "../design/email/doc.ts";
import { DEFAULT_NOTIFY, THANKS, type Reply } from "../forms/notify.ts";

/**
 * What starts a workflow: a form, routing, a click on its email, joining a list, or an App event from a connected
 * store, payment, sign-in or website tool (186, src/lib/sources/apps.ts). The meeting triggers went with Scheduling: a
 * saved workflow that starts on one never runs, and the lists leave it out (OLD_TRIGGERS).
 */
export type TriggerKind = "form" | "routed" | "clicked" | "list" | "product" | "event";
/** Triggers of removed parts (Scheduling): a workflow saved with one is hidden and never runs. */
export const OLD_TRIGGERS = ["meeting", "not_booked"];

/** The App events a connected tool sends (app_intake, 186). workflow_scan matches them by data.name. */
export const APP_EVENTS = [
  { id: "shopify.customer", label: "New Shopify customer" },
  { id: "shopify.order", label: "Shopify order" },
  { id: "shopify.checkout_abandoned", label: "Abandoned checkout" },
  { id: "stripe.customer", label: "New Stripe customer" },
  { id: "stripe.payment", label: "Stripe payment" },
  { id: "signup", label: "New signup" },
  { id: "website.form", label: "Website form submitted" },
] as const;
export type AppEvent = (typeof APP_EVENTS)[number]["id"];

export type Trigger =
  | { kind: "form"; forms: string[] }
  | { kind: "routed"; result: "routed" | "unassigned" | "any" }
  | { kind: "clicked"; emails: string[] }
  /** Someone joins one of these lists, or any list when empty (153). */
  | { kind: "list"; lists: string[] }
  /** One of these App events; at least one. */
  | { kind: "product"; events: AppEvent[] }
  /** An event sent to POST /api/v1/events with this name (T10, 206), when every test on its properties passes. */
  | { kind: "event"; name: string; where?: Cond[] };

/**
 * One email in a workflow: the step form's words (src/lib/nurture/email.ts), approved before it can go. With `doc`
 * it was built with blocks (docs/design-system.md Part 4), and the words are kept only as they were.
 */
export type EmailBody = { subject: string; preheader: string; paragraphs: string[]; cta_label: string; cta_url: string; doc?: EmailDoc };

export type WaitEvent = "email.clicked" | "form.submitted";

export type Step =
  | { id: string; kind: "email"; email: EmailBody; from: "team" | "owner"; approved: boolean; ai?: boolean; notes?: string[]; /** Transactional or not, when it isn't the default (tx.ts). */ tx?: boolean }
  /**
   * Only in a form's own workflow (234), sent like the form's emails always were (src/lib/forms/notify.ts): the thank-you
   * to the person who sent the form, and the answers to the team.
   */
  | ({ id: string; kind: "reply" } & Omit<Reply, "on">)
  | { id: string; kind: "team"; to: string[]; subject: string; answers: boolean }
  /**
   * `date` (YYYY-MM-DD, "" until it's picked): the wait is over `days` before that date, not `days` after the step before,
   * and someone who gets here too late for it stops here (dateMissed in times.ts). With `late: "skip"` they miss only
   * the next step when it's an email, the one worded for that day, and go on (afterMissed in tree.ts).
   */
  | { id: string; kind: "wait"; days: number; hours: number; weekday?: number[]; at?: string; date?: string; late?: "skip" }
  | { id: string; kind: "wait_until"; event: WaitEvent; days: number; yes: Step[]; no: Step[] }
  | { id: string; kind: "branch"; match: "all" | "any"; conds: Cond[]; yes: Step[]; no: Step[] }
  | { id: string; kind: "split"; percent: number; a: Step[]; b: Step[] }
  | { id: string; kind: "route" }
  | { id: string; kind: "slack"; to: string; text: string }
  | { id: string; kind: "webhook"; url: string }
  /** A text to the contact's mobile, with their text consent (src/lib/texts). fallback: the email that goes instead when the text can't. */
  | { id: string; kind: "sms"; text: string; fallback?: { subject: string } }
  /** A WhatsApp message on an approved template (its Content SID), its variables in order, through the team's own Twilio. */
  | { id: string; kind: "whatsapp"; template: string; vars: string[] }
  /** A post in a Teams or Discord channel (src/lib/sources/chat.ts): the connection, Teams' channel, and the words. */
  | { id: string; kind: "chat"; source: string; target?: { id: string; name: string }; text: string }
  /** An event for the contact in Segment, PostHog, Mixpanel or Amplitude (src/lib/sources/analytics.ts). */
  | { id: string; kind: "event"; source: string; name: string }
  | { id: string; kind: "exit" };

export type StepKind = Step["kind"];


/** What can end a workflow for a contact before its last step: a time booked on the team's own calendar, a payment. */
export const STOP_SIGNALS = ["booked", "paid"] as const;
export type StopSignal = (typeof STOP_SIGNALS)[number];

export type Entry = { mode: "once" | "repeat"; gapDays: number };

/**
 * `goals`: exit conditions of the days of Scheduling, always empty; a saved one is dropped when the body is read
 * (cleanBody). `stopOn` is what ends a workflow now (docs/b2b-workflows.md).
 */
export type Body = { trigger: Trigger; steps: Step[]; goals: never[]; entry: Entry; only?: { match: "all" | "any"; conds: Cond[] }; /** What ends it for a contact before its last step (238, 243): a time booked on the team's own calendar, or a payment. Empty for a complete workflow that nothing ends early. */ stopOn?: StopSignal[]; /** A transactional workflow (233, tx.ts), on an event trigger only. hide: each send's details are hidden once it has gone. */ tx?: { hide: boolean } };

/** The steps a person can add, in the order the picker shows them, grouped. */
export const STEP_KINDS: { kind: StepKind; label: string; group: "Email" | "Time" | "Logic" | "Lead" | "Outside" | "End"; /** Only in a form's own workflow. */ form?: true }[] = [
  { kind: "reply", label: "Confirmation email", group: "Email", form: true },
  { kind: "team", label: "Team notification", group: "Email", form: true },
  { kind: "email", label: "Send email", group: "Email" },
  { kind: "wait", label: "Delay", group: "Time" },
  { kind: "wait_until", label: "Wait for event", group: "Time" },
  { kind: "branch", label: "If/else branch", group: "Logic" },
  { kind: "split", label: "A/B split", group: "Logic" },
  { kind: "route", label: "Route lead", group: "Lead" },
  { kind: "slack", label: "Slack message", group: "Outside" },
  { kind: "sms", label: "Text message", group: "Outside" },
  { kind: "whatsapp", label: "WhatsApp", group: "Outside" },
  { kind: "chat", label: "Teams or Discord", group: "Outside" },
  { kind: "event", label: "Analytics event", group: "Outside" },
  { kind: "webhook", label: "Webhook", group: "Outside" },
  { kind: "exit", label: "End", group: "End" },
];

export const TRIGGERS: { kind: TriggerKind; label: string }[] = [
  { kind: "form", label: "Form submitted" },
  { kind: "routed", label: "Lead routed" },
  { kind: "clicked", label: "Link clicked" },
  { kind: "list", label: "Added to list" },
  { kind: "product", label: "App event" },
  { kind: "event", label: "API event" },
];

export const LIMITS = { steps: 50, depth: 3, workflows: 100, runsPerContact: 20 };

export const emptyEmail = (): EmailBody => ({ subject: "", preheader: "", paragraphs: [""], cta_label: "", cta_url: "" });

/** One line about each kind: under it in the add menu and under its title in the panel. */
export const STEP_LINE: Record<StepKind, string> = {
  reply: "To the respondent",
  team: "Submission data, sent to selected recipients",
  email: "Send an email",
  wait: "Pause for a set time or until a date",
  wait_until: "Wait for a click or form submission",
  branch: "Branch based on a condition",
  split: "Split contacts between two paths",
  route: "Assign the lead to a team member",
  slack: "Post to Slack",
  webhook: "Send data to another app",
  sms: "Send an SMS, with consent",
  whatsapp: "Send a WhatsApp template",
  chat: "Post to Teams or Discord",
  event: "Send an event to analytics",
  exit: "End the automation here",
};

export const emptyBody = (): Body => ({ trigger: { kind: "form", forms: [] }, steps: [], goals: [], entry: { mode: "once", gapDays: 30 } });

export function newStepId(): string {
  return `s${Math.random().toString(36).slice(2, 9)}`;
}

/** A new step of a kind, with sensible values. */
export function newStep(kind: StepKind): Step {
  const id = newStepId();
  switch (kind) {
    case "email":
      return { id, kind, email: emptyEmail(), from: "team", approved: false };
    case "reply":
      return { id, kind, ...THANKS };
    case "team":
      return { id, kind, to: [], subject: DEFAULT_NOTIFY.subject, answers: true };
    case "wait":
      return { id, kind, days: 1, hours: 0 };
    case "wait_until":
      return { id, kind, event: "email.clicked", days: 3, yes: [], no: [] };
    case "branch":
      return { id, kind, match: "all", conds: [{ field: "contact.email_class", op: "one_of", value: ["work"] }], yes: [], no: [] };
    case "split":
      return { id, kind, percent: 50, a: [], b: [] };
    case "slack":
      return { id, kind, to: "owner", text: "" };
    case "webhook":
      return { id, kind, url: "" };
    case "sms":
      return { id, kind, text: "Hi {{first_name|there}}, thanks for reaching out." };
    case "whatsapp":
      return { id, kind, template: "", vars: [] };
    case "chat":
      return { id, kind, source: "", text: "New lead received." };
    case "event":
      return { id, kind, source: "", name: "Form Submitted" };
    default:
      return { id, kind } as Step;
  }
}
