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
    line: "A thank-you right away, and a Slack note for their owner",
    body: () => ({
      trigger: { kind: "form", forms: [] },
      goals: [],
      entry: { mode: "repeat", gapDays: 1 },
      steps: [
        s({ kind: "email", from: "owner", approved: false, email: email("We got your answers", ["Hi {{first_name|there}},", "Thanks for getting in touch. We read every answer and will get back to you soon."]) }),
        s({ kind: "slack", to: "owner", text: "New form answers just came in." }),
      ],
    }),
  },
  {
    key: "form_followup",
    name: "Form follow-up",
    line: "An email the day after they send a form",
    body: () => ({
      trigger: { kind: "form", forms: [] },
      goals: [],
      entry: { mode: "once", gapDays: 30 },
      steps: [
        s({ kind: "wait", days: 1, hours: 0 }),
        s({ kind: "email", from: "owner", approved: false, email: email("Following up", ["Hi {{first_name|there}},", "Thanks for getting in touch. Reply to this email with anything else we can help with."]) }),
      ],
    }),
  },
  {
    key: "demo_request",
    name: "Demo request follow-up",
    line: "Route, then a follow-up and a nudge for their owner",
    body: () => ({
      trigger: { kind: "form", forms: [] },
      goals: [],
      entry: { mode: "once", gapDays: 30 },
      steps: [
        s({ kind: "route" }),
        s({ kind: "wait", days: 1, hours: 0 }),
        s({ kind: "email", from: "owner", approved: false, email: email("About your demo", ["Hi {{first_name|there}},", "Thanks for asking about a demo. Reply with a few times that work and we'll show you around."]) }),
        s({ kind: "wait", days: 2, hours: 0 }),
        s({ kind: "slack", to: "owner", text: "A demo request is waiting for a reply." }),
      ],
    }),
  },
  {
    key: "event",
    name: "Event registration",
    line: "Confirm, remind the day before, follow up after",
    body: () => ({
      trigger: { kind: "form", forms: [] },
      goals: [],
      entry: { mode: "once", gapDays: 30 },
      steps: [
        s({ kind: "email", from: "team", approved: false, email: email("You're in", ["Hi {{first_name|there}},", "You're registered. We'll send a reminder the day before."]) }),
        s({ kind: "wait", days: 6, hours: 0, at: "09:00" }),
        s({ kind: "email", from: "team", approved: false, email: email("See you tomorrow", ["Hi {{first_name|there}},", "A reminder: it's tomorrow."]) }),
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
        s({ kind: "email", from: "team", approved: false, email: email("Welcome", ["Hi {{first_name|there}},", "Thanks for signing up. Here's where to start."]) }),
        s({ kind: "wait", days: 4, hours: 0 }),
        s({ kind: "email", from: "team", approved: false, email: email("The one thing to try first", ["Hi {{first_name|there}},", "Most teams start here."]) }),
        s({ kind: "wait", days: 10, hours: 0 }),
        s({ kind: "email", from: "team", approved: false, email: email("Questions?", ["Hi {{first_name|there}},", "Reply to this email and a person will answer."]) }),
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
