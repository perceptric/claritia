// The webhook events (docs/transactional-newsletter-v4-plan.md T4), with their labels and groups. The newsletter events
// went with Newsletters, the meeting events with Scheduling. Email events are about transactional emails. Runs anywhere; the
// sender is in endpoints.ts (server only).

export const PERSON_EVENTS = ["person.created", "person.updated", "person.unsubscribed"] as const;
/** What happened to a transactional email (email_messages_webhooks in 206). Opens and clicks aren't tracked for them. */
export const EMAIL_EVENTS = ["email.sent", "email.delivered", "email.bounced", "email.complained", "email.suppressed", "email.failed", "email.replied"] as const;

export const WEBHOOK_EVENTS = [...PERSON_EVENTS, ...EMAIL_EVENTS] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

export const EVENT_LABEL: Record<WebhookEvent, string> = {
  "person.created": "Added",
  "person.updated": "Changed",
  "person.unsubscribed": "Unsubscribed",
  "email.sent": "Sent",
  "email.delivered": "Delivered",
  "email.bounced": "Bounced",
  "email.complained": "Marked as spam",
  "email.suppressed": "Blocked address",
  "email.failed": "Failed",
  "email.replied": "Replied",
};

/** The events in the groups the endpoint dialog shows. */
export const EVENT_GROUPS: { id: "person" | "email"; label: string; events: readonly WebhookEvent[] }[] = [
  { id: "person", label: "Contacts", events: PERSON_EVENTS },
  { id: "email", label: "Transactional emails", events: EMAIL_EVENTS },
];

export const isEvent = (v: unknown): v is WebhookEvent => typeof v === "string" && (WEBHOOK_EVENTS as readonly string[]).includes(v);

/** The group and label together, for a list where the group isn't shown: "People: Added". */
export const eventName = (e: string) => {
  const g = EVENT_GROUPS.find((x) => (x.events as readonly string[]).includes(e));
  return g ? `${g.label}: ${EVENT_LABEL[e as WebhookEvent]}` : e;
};
