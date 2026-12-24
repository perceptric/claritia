// Workflow templates (docs/enrich-workflows-reports.md 2.4). Each starts as a draft with its emails unapproved, so a
// person reads every email before anything goes out.

import { emptyEmail, newStepId, type Body, type EmailBody, type Step } from "./types.ts";

const email = (subject: string, paragraphs: string[], cta?: [string, string]): EmailBody => ({ ...emptyEmail(), subject, paragraphs, cta_label: cta?.[0] ?? "", cta_url: cta?.[1] ?? "" });
type NoId<T> = T extends unknown ? Omit<T, "id"> : never;
const s = (x: NoId<Step>): Step => ({ id: newStepId(), ...x }) as Step;

export type Template = { key: string; name: string; line: string; body: () => Body };

export const TEMPLATES: Template[] = [
  {
    key: "form_announcement",
    name: "Form announcement",
    line: "Immediate confirmation email and a Slack notification for the contact owner",
    body: () => ({
      trigger: { kind: "form", forms: [] },
      goals: [],
      entry: { mode: "repeat", gapDays: 1 },
      steps: [
        s({ kind: "email", from: "owner", approved: false, email: email("We received your submission", ["Hi {{first_name|there}},", "Thank you for contacting us. We'll respond soon."]) }),
        s({ kind: "slack", to: "owner", text: "New form submission received." }),
      ],
    }),
  },
  {
    key: "form_followup",
    name: "Form follow-up",
    line: "An email one day after submission",
    body: () => ({
      trigger: { kind: "form", forms: [] },
      goals: [],
      entry: { mode: "once", gapDays: 30 },
      steps: [
        s({ kind: "wait", days: 1, hours: 0 }),
        s({ kind: "email", from: "owner", approved: false, email: email("Following up", ["Hi {{first_name|there}},", "Thank you for contacting us. Reply to this email if we can help with anything else."]) }),
      ],
    }),
  },
  {
    key: "demo_request",
    name: "Demo request follow-up",
    line: "Lead routing, a follow-up and a reminder for the contact owner",
    body: () => ({
      trigger: { kind: "form", forms: [] },
      goals: [],
      entry: { mode: "once", gapDays: 30 },
      steps: [
        s({ kind: "route" }),
        s({ kind: "wait", days: 1, hours: 0 }),
        s({ kind: "email", from: "owner", approved: false, email: email("About your demo", ["Hi {{first_name|there}},", "Thank you for requesting a demo. Reply with your availability and we'll schedule a time."]) }),
        s({ kind: "wait", days: 2, hours: 0 }),
        s({ kind: "slack", to: "owner", text: "A demo request is awaiting a reply." }),
      ],
    }),
  },
  {
    key: "event",
    name: "Event registration",
    line: "Confirmation and a reminder one day before the event date",
    body: () => ({
      trigger: { kind: "form", forms: [] },
      goals: [],
      entry: { mode: "once", gapDays: 30 },
      steps: [
        s({ kind: "email", from: "team", approved: false, email: email("Your registration is confirmed", ["Hi {{first_name|there}},", "You're registered for [event name]. We look forward to seeing you."]) }),
        // The date is the team's to pick: Publish waits for it, and for the words in brackets.
        s({ kind: "wait", days: 1, hours: 0, at: "09:00", date: "" }),
        s({ kind: "email", from: "team", approved: false, email: email("Your event is tomorrow", ["Hi {{first_name|there}},", "This is a reminder that [event name] is tomorrow. It starts at [start time] at [location]."]) }),
      ],
    }),
  },
  {
    key: "welcome",
    name: "Welcome",
    line: "Three emails over two weeks for new subscribers",
    body: () => ({
      trigger: { kind: "form", forms: [] },
      goals: [],
      entry: { mode: "once", gapDays: 30 },
      steps: [
        s({ kind: "email", from: "team", approved: false, email: email("Welcome", ["Hi {{first_name|there}},", "Thank you for signing up. Here's how to get started."]) }),
        s({ kind: "wait", days: 4, hours: 0 }),
        s({ kind: "email", from: "team", approved: false, email: email("Your recommended first step", ["Hi {{first_name|there}},", "Most teams begin with this step."]) }),
        s({ kind: "wait", days: 10, hours: 0 }),
        s({ kind: "email", from: "team", approved: false, email: email("Contact our team", ["Hi {{first_name|there}},", "Reply to this email to reach our team."]) }),
      ],
    }),
  },
];

export const templateByKey = (k: string) => TEMPLATES.find((t) => t.key === k);

/**
 * The starting set every workspace gets the first time Workflows opens (supabase/migrations/119_workflow_defaults.sql):
 * Notification and Follow-up, as drafts, so nothing sends until someone publishes.
 */
export const STARTING: { folder: string; key: string }[] = [
  { folder: "Notification", key: "form_announcement" },
  { folder: "Follow-up", key: "form_followup" },
];

/** The starting set as workflow_defaults takes it: each one's folder, name and draft body. */
export const startingItems = () =>
  STARTING.map(({ folder, key }) => {
    const t = templateByKey(key)!;
    return { folder, name: t.name, draft: t.body() };
  });
