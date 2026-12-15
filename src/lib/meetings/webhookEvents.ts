// The webhook events (docs/scheduling-plan.md 5.1, docs/transactional-newsletter-v4-plan.md T4), with their labels
// and groups. Runs anywhere; the sender is in webhooks.ts (server only).

export const MEETING_EVENTS = ["meeting.booked", "meeting.rescheduled", "meeting.canceled", "meeting.held", "meeting.no_show"] as const;
export const EMAIL_EVENTS = ["email.sent", "email.delivered", "email.opened", "email.clicked", "email.bounced", "email.complained", "email.suppressed", "email.failed"] as const;
export const PERSON_EVENTS = ["person.created", "person.updated", "person.unsubscribed"] as const;
export const NEWSLETTER_EVENTS = ["newsletter.subscribed", "newsletter.unsubscribed", "newsletter.paid"] as const;

export const WEBHOOK_EVENTS = [...EMAIL_EVENTS, ...PERSON_EVENTS, ...NEWSLETTER_EVENTS, ...MEETING_EVENTS] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

export const EVENT_LABEL: Record<WebhookEvent, string> = {
  "email.sent": "Sent",
  "email.delivered": "Delivered",
  "email.opened": "Opened",
  "email.clicked": "Clicked",
  "email.bounced": "Bounced",
  "email.complained": "Marked as spam",
  "email.suppressed": "Blocked",
  "email.failed": "Failed",
  "person.created": "Added",
  "person.updated": "Changed",
  "person.unsubscribed": "Unsubscribed",
  "newsletter.subscribed": "Subscribed",
  "newsletter.unsubscribed": "Unsubscribed",
  "newsletter.paid": "Paid",
  "meeting.booked": "Booked",
  "meeting.rescheduled": "Rescheduled",
  "meeting.canceled": "Canceled",
  "meeting.held": "Held",
  "meeting.no_show": "No-show",
};

/** The events in the groups the endpoint dialog shows. */
export const EVENT_GROUPS: { id: "email" | "person" | "newsletter" | "meeting"; label: string; events: readonly WebhookEvent[] }[] = [
  { id: "email", label: "Emails", events: EMAIL_EVENTS },
  { id: "person", label: "People", events: PERSON_EVENTS },
  { id: "newsletter", label: "Newsletters", events: NEWSLETTER_EVENTS },
  { id: "meeting", label: "Meetings", events: MEETING_EVENTS },
];

export const isEvent = (v: unknown): v is WebhookEvent => typeof v === "string" && (WEBHOOK_EVENTS as readonly string[]).includes(v);
export const isMeetingEvent = (v: string) => (MEETING_EVENTS as readonly string[]).includes(v);

/** The group and label together, for a list where the group isn't shown: "Emails: Opened". */
export const eventName = (e: string) => {
  const g = EVENT_GROUPS.find((x) => (x.events as readonly string[]).includes(e));
  return g ? `${g.label}: ${EVENT_LABEL[e as WebhookEvent]}` : e;
};
