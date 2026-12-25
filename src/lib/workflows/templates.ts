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
        s({ kind: "email", from: "owner", approved: false, email: email("Thank you, we have your details", ["Hi {{first_name|there}},", "Thank you for getting in touch. Your details reached us, and someone on our team will reply soon.", "If you left something out, reply to this email and we'll add it."]) }),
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
        s({ kind: "email", from: "owner", approved: false, email: email("Anything else we can help with", ["Hi {{first_name|there}},", "Thank you again for getting in touch. If another question has come up since, reply to this email and we'll answer it."]) }),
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
        s({ kind: "email", from: "owner", approved: false, email: email("A time for your demo", ["Hi {{first_name|there}},", "Thank you for asking about a demo. Reply with two or three times that suit you, and we'll set it up.", "If there's one thing you'd most like to see, tell us, and we'll start with it."]) }),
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
        s({ kind: "email", from: "team", approved: false, email: email("Your registration is confirmed", ["Hi {{first_name|there}},", "Your place at [event name] is saved, and we look forward to seeing you. We'll send you a reminder the day before."]) }),
        // The date is the team's to pick: Publish waits for it, and for the words in brackets.
        s({ kind: "wait", days: 1, hours: 0, at: "09:00", date: "" }),
        s({ kind: "email", from: "team", approved: false, email: email("Your event is tomorrow", ["Hi {{first_name|there}},", "We'll see you tomorrow at [event name]. It starts at [start time] at [location].", "If your plans have changed, reply and tell us. It helps us plan for the right number."]) }),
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
        s({ kind: "email", from: "team", approved: false, email: email("Welcome, and an easy first step", ["Hi {{first_name|there}},", "Thank you for signing up. The easiest way to begin is [first step].", "If you get stuck, reply to this email and we'll help."]) }),
        s({ kind: "wait", days: 4, hours: 0 }),
        s({ kind: "email", from: "team", approved: false, email: email("A good next step", ["Hi {{first_name|there}},", "Now that you've had a few days, we'd suggest [next step]. It's useful because [what it helps with]."]) }),
        s({ kind: "wait", days: 10, hours: 0 }),
        s({ kind: "email", from: "team", approved: false, email: email("Your questions, two weeks in", ["Hi {{first_name|there}},", "You've been with us for two weeks, and by now you may have a question or two. Reply to this email and our team will answer.", "If everything is going well, there's nothing you need to do."]) }),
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
