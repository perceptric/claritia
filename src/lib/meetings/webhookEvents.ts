// The webhook events (docs/scheduling-plan.md 5.1, docs/transactional-newsletter-v4-plan.md T4), with their labels
// and groups. The email and newsletter events went with Newsletters and Transactional. Runs anywhere; the sender is in
// webhooks.ts (server only).

export const MEETING_EVENTS = ["meeting.booked", "meeting.rescheduled", "meeting.canceled", "meeting.held", "meeting.no_show"] as const;
export const PERSON_EVENTS = ["person.created", "person.updated", "person.unsubscribed"] as const;

export const WEBHOOK_EVENTS = [...PERSON_EVENTS, ...MEETING_EVENTS] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

export const EVENT_LABEL: Record<WebhookEvent, string> = {
  "person.created": "Added",
  "person.updated": "Changed",
  "person.unsubscribed": "Unsubscribed",
  "meeting.booked": "Booked",
  "meeting.rescheduled": "Rescheduled",
  "meeting.canceled": "Canceled",
  "meeting.held": "Held",
  "meeting.no_show": "No-show",
};

/** The events in the groups the endpoint dialog shows. */
export const EVENT_GROUPS: { id: "person" | "meeting"; label: string; events: readonly WebhookEvent[] }[] = [
  { id: "person", label: "People", events: PERSON_EVENTS },
  { id: "meeting", label: "Meetings", events: MEETING_EVENTS },
];

export const isEvent = (v: unknown): v is WebhookEvent => typeof v === "string" && (WEBHOOK_EVENTS as readonly string[]).includes(v);
export const isMeetingEvent = (v: string) => (MEETING_EVENTS as readonly string[]).includes(v);

/** The group and label together, for a list where the group isn't shown: "Meetings: Booked". */
export const eventName = (e: string) => {
  const g = EVENT_GROUPS.find((x) => (x.events as readonly string[]).includes(e));
  return g ? `${g.label}: ${EVENT_LABEL[e as WebhookEvent]}` : e;
};
