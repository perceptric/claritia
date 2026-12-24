// Workflows in plain words: the trigger as a sentence, each card's one-line meaning, a run's lines in History, and
// the changes Make live lists.

import { clockLabel, MORNING } from "./times.ts";
import { BASE_FIELDS, ruleWords } from "../router/conditions.ts";
import { find, walk } from "./tree.ts";
import { isTx } from "./tx.ts";
import { APP_EVENTS, type Body, type Step, type Trigger } from "./types.ts";

export type Names = { lists?: Record<string, string>; forms?: Record<string, string>; segments?: Record<string, string>; people?: Record<string, string>; emails?: Record<string, string>; chats?: Record<string, string>; events?: Record<string, string> };

const list = (xs: string[]) => (xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} or ${xs[xs.length - 1]}`);
/** The names of the picked ids. Deleted ones drop out; when all are gone, `gone` says so. */
const named = (ids: string[], by: Record<string, string> | undefined, any: string, gone: string) => {
  if (!ids.length) return any;
  const known = ids.map((id) => by?.[id]).filter((x): x is string => !!x);
  return known.length ? list(known) : gone;
};
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export function triggerWords(t: Trigger, n: Names = {}): string {
  switch (t.kind) {
    case "form":
      return `When ${named(t.forms, n.forms, "any form", "a deleted form")} is submitted`;
    case "routed":
      return t.result === "unassigned" ? "When a lead can't be assigned" : t.result === "routed" ? "When a lead is assigned" : "When a lead is routed";
    case "clicked":
      return `When a contact clicks ${named(t.emails, n.emails, "an email", "a deleted email")}`;
    case "list":
      return `When a contact is added to ${named(t.lists, n.lists, "any list", "a deleted list")}`;
    case "product":
      return `When ${appEvents(t.events).toLowerCase() || "an app event"} comes in`;
    case "event":
      return t.name ? `When ${t.name} comes in from the API` : "When an API event comes in";
  }
}

/** App events by name: "Shopify order or Abandoned checkout". */
function appEvents(events: string[]): string {
  const labels = events.map((e) => APP_EVENTS.find((x) => x.id === e)?.label ?? e);
  return labels.length > 1 ? `${labels.slice(0, -1).join(", ")} or ${labels[labels.length - 1]}` : (labels[0] ?? "");
}

/** The trigger card's name, a noun: "Form submitted", "Link clicked". */
export function triggerTitle(t: Trigger): string {
  switch (t.kind) {
    case "form":
      return "Form submitted";
    case "routed":
      return t.result === "unassigned" ? "Lead unassigned" : t.result === "routed" ? "Lead assigned" : "Lead routed";
    case "clicked":
      return "Link clicked";
    case "list":
      return "Added to list";
    case "product":
      return "App event";
    case "event":
      return "API event";
  }
}

/** What the trigger is limited to, under its name: the forms, lists or emails picked. */
export function triggerDetail(t: Trigger, n: Names = {}): string {
  switch (t.kind) {
    case "form":
      return named(t.forms, n.forms, "Any form", "A deleted form");
    case "routed":
      return "Any lead";
    case "clicked":
      return named(t.emails, n.emails, "Any email", "A deleted email");
    case "list":
      return named(t.lists, n.lists, "Any list", "A deleted list");
    case "product":
      return appEvents(t.events) || "No events selected";
    case "event":
      return t.name ? (t.where?.length ? `${t.name}, ${t.where.length === 1 ? "1 test" : `${t.where.length} tests`}` : t.name) : "No event named";
  }
}

/** A card's name, a noun: Email, Delay, Slack message. */
export const STEP_TITLE: Record<Step["kind"], string> = { email: "Send email", reply: "Confirmation email", team: "Team notification", wait: "Delay", wait_until: "Wait for event", branch: "If/else branch", split: "A/B split", route: "Route lead", slack: "Slack message", webhook: "Webhook", sms: "Text message", whatsapp: "WhatsApp", chat: "Teams or Discord", event: "Analytics event", exit: "End" };

/** A card's detail under its name: "See you tomorrow", from owner; 1 day; To owner. */
export function stepDetail(s: Step, n: Names = {}): string {
  switch (s.kind) {
    case "email":
      return s.email.subject ? `"${s.email.subject}"${s.from === "owner" ? ", from owner" : ""}` : "No subject";
    case "reply":
      return s.subject.trim() || "No subject";
    case "team":
      return s.to.join(", ") || "Add an address";
    case "wait": {
      if (s.date !== undefined) return beforeWords(s);
      const parts = [s.days ? plural(s.days, "day") : "", s.hours ? plural(s.hours, "hour") : ""].filter(Boolean);
      // "2 days, then Tue or Thu at 9:00 AM" (docs/email-unify-plan.md, E4).
      const names = (s.weekday ?? []).map((d) => DAY_SHORT[d]).filter(Boolean);
      const days = names.length ? (names.length === 5 && !s.weekday!.includes(0) && !s.weekday!.includes(6) ? ", then a weekday" : `, then ${names.length > 1 ? `${names.slice(0, -1).join(", ")} or ${names.at(-1)}` : names[0]}`) : "";
      return `${parts.join(" and ") || "A moment"}${days}${s.at ? `${days ? "" : ", then"} at ${clockLabel(s.at, true)}` : ""}`;
    }
    case "wait_until":
      return `Up to ${plural(s.days, "day")} for ${EVENT_WORDS[s.event] ?? s.event}`;
    case "branch":
      return stepWords(s, n);
    case "split":
      return `${s.percent}% and ${100 - s.percent}%`;
    case "route":
      return "Routing policy";
    case "slack":
      return `To ${s.to === "owner" ? "owner" : (n.people?.[s.to] ?? "a teammate")}`;
    case "webhook":
      return s.url ? hostOf(s.url) : "No recipient";
    case "sms":
      return s.text.trim() ? `"${s.text.trim().split("\n")[0]}"${s.fallback ? ", with email as a fallback" : ""}` : "No message";
    case "whatsapp":
      return s.template ? "Approved template" : "No template";
    case "event":
      return s.name.trim() ? `${s.name.trim()}${s.source && n.events?.[s.source] ? ` in ${n.events[s.source]}` : ""}` : "No event";
    case "chat":
      return s.target?.name ? `To ${s.target.name}` : s.source ? (n.chats?.[s.source] ? `To ${n.chats[s.source]}` : "To a channel") : "No channel";
    case "exit":
      return "The automation ends here";
  }
}

const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
// "meeting.booked" stays for workflows saved before Scheduling was removed.
const EVENT_WORDS: Record<string, string> = { "meeting.booked": "a booked meeting", "email.clicked": "a click on an email", "form.submitted": "a form" };

/** "1 day before Mar 4, 2027 at 9:00 AM". */
function beforeWords(s: Extract<Step, { kind: "wait" }>): string {
  if (!s.date) return "No event date";
  const day = new Date(`${s.date}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  return `${s.days ? `${plural(s.days, "day")} before ` : "On "}${day} at ${clockLabel(s.at ?? MORNING, true)}`;
}

export function waitWords(s: Extract<Step, { kind: "wait" }>): string {
  if (s.date !== undefined) return s.date ? `Wait until ${beforeWords(s).replace(/^On /, "")}` : "Wait until the event date";
  const parts = [s.days ? plural(s.days, "day") : "", s.hours ? plural(s.hours, "hour") : ""].filter(Boolean);
  const days = s.weekday?.length ? ` until ${s.weekday.length === 5 && !s.weekday.includes(0) && !s.weekday.includes(6) ? "a weekday" : "the next allowed day"}` : "";
  return `Wait ${parts.join(" and ") || "a moment"}${days}${s.at ? ` at ${clockLabel(s.at, true)}` : ""}`;
}

/** A card's one line. */
export function stepWords(s: Step, n: Names = {}): string {
  switch (s.kind) {
    case "email":
      return s.email.subject ? `Send "${s.email.subject}"${s.from === "owner" ? " from the contact owner" : ""}` : "Send an email";
    case "reply":
      return s.subject.trim() ? `Send confirmation email "${s.subject.trim()}"` : "Send a confirmation email";
    case "team":
      return s.to.length ? `Email ${s.to.join(", ")}` : "Team notification";
    case "wait":
      return waitWords(s);
    case "wait_until":
      return `Wait up to ${plural(s.days, "day")} for ${EVENT_WORDS[s.event] ?? s.event}`;
    case "branch":
      return s.conds.length ? `If ${s.conds.map((c) => ruleWords({ id: s.id, name: "", match: s.match, conds: [c], queue: "" }, BASE_FIELDS, []).replace(/^./, (x) => x.toLowerCase())).join(s.match === "any" ? " or " : " and ")}` : "If…";
    case "split":
      return `Split ${s.percent}% and ${100 - s.percent}%`;
    case "route":
      return "Assign the lead";
    case "slack":
      return `Slack ${s.to === "owner" ? "the contact owner" : (n.people?.[s.to] ?? "a teammate")}`;
    case "webhook":
      return s.url ? `Send to ${hostOf(s.url)}` : "Send to a webhook";
    case "sms":
      return "Send a text";
    case "whatsapp":
      return "Send a WhatsApp message";
    case "chat":
      return "Post in a channel";
    case "event":
      return "Send an event";
    case "exit":
      return "End workflow";
  }
}

const hostOf = (u: string) => {
  try {
    return new URL(u).host;
  } catch {
    return "a webhook";
  }
};

/** Make live's list: what changed between the live version and the draft, as sentences. */
export function diffWords(live: Body | null, draft: Body, n: Names = {}): string[] {
  if (!live) return ["First published version"];
  const out: string[] = [];
  if (JSON.stringify(live.trigger) !== JSON.stringify(draft.trigger)) out.push(`Trigger: ${triggerTitle(draft.trigger)}, ${triggerDetail(draft.trigger, n)}`);
  if (JSON.stringify(live.entry) !== JSON.stringify(draft.entry)) out.push(draft.entry.mode === "once" ? "Re-entry: once" : `Re-entry: repeat after ${plural(draft.entry.gapDays, "day")}`);
  if (isTx(live) !== isTx(draft)) out.push(isTx(draft) ? "Transactional: on" : "Transactional: off");
  else if (isTx(draft) && live.tx?.hide !== draft.tx?.hide) out.push(draft.tx?.hide ? "Hides data after sending" : "Keeps data after sending");
  const before = new Map<string, Step>();
  walk(live.steps, (s) => before.set(s.id, s));
  const after = new Map<string, Step>();
  walk(draft.steps, (s) => after.set(s.id, s));
  for (const [id, s] of after) {
    const b = before.get(id);
    const strip = (x: Step) => JSON.stringify({ ...x, yes: undefined, no: undefined, a: undefined, b: undefined });
    if (!b) out.push(`Adds: ${stepWords(s, n)}`);
    else if (strip(b) !== strip(s)) out.push(`Changes: ${stepWords(s, n)}`);
    else if (find(live.steps, id)?.parent?.step.id !== find(draft.steps, id)?.parent?.step.id || find(live.steps, id)?.index !== find(draft.steps, id)?.index) out.push(`Moves: ${stepWords(s, n)}`);
  }
  for (const [id, s] of before) if (!after.has(id)) out.push(`Removes: ${stepWords(s, n)}`);
  return out.length ? out : ["No changes"];
}

/** A finished step in History, by its result. */
export function resultWords(s: Step | null, status: string, result: Record<string, unknown> | null, n: Names = {}): string {
  const base = s ? stepWords(s, n) : "Deleted step";
  if (status === "skipped") return `${base}: skipped${result?.why ? `, ${String(result.why)}` : ""}`;
  if (status === "failed") return `${base}: failed${result?.error ? `, ${String(result.error)}` : ""}`;
  if (status === "unknown") return `${base}: no confirmation received, not retried`;
  if (s?.kind === "branch" || s?.kind === "split" || s?.kind === "wait_until") return `${base}: took ${String(result?.path ?? "on")}`;
  return base;
}
