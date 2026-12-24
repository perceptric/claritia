// The webhook events (docs/transactional-newsletter-v4-plan.md T4), with their labels and groups. The email and
// newsletter events went with Newsletters and Transactional, the meeting events with Scheduling. Runs anywhere; the
// sender is in endpoints.ts (server only).

export const PERSON_EVENTS = ["person.created", "person.updated", "person.unsubscribed"] as const;

export const WEBHOOK_EVENTS = [...PERSON_EVENTS] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

export const EVENT_LABEL: Record<WebhookEvent, string> = {
  "person.created": "Added",
  "person.updated": "Changed",
  "person.unsubscribed": "Unsubscribed",
};

/** The events in the groups the endpoint dialog shows. */
export const EVENT_GROUPS: { id: "person"; label: string; events: readonly WebhookEvent[] }[] = [{ id: "person", label: "Contacts", events: PERSON_EVENTS }];

export const isEvent = (v: unknown): v is WebhookEvent => typeof v === "string" && (WEBHOOK_EVENTS as readonly string[]).includes(v);

/** The group and label together, for a list where the group isn't shown: "People: Added". */
export const eventName = (e: string) => {
  const g = EVENT_GROUPS.find((x) => (x.events as readonly string[]).includes(e));
  return g ? `${g.label}: ${EVENT_LABEL[e as WebhookEvent]}` : e;
};
