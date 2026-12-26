// Which events an app has to send, and how far each one is (docs/connect-your-app.md): from the workflows an event starts
// and the names that have arrived (app_events, 250). A tick needs the real event with every detail; "code added" is only
// what a developer or their AI tool said. Runs anywhere.

import { detailsOf, isTx, type Detail } from "../tx.ts";
import { walk } from "../tree.ts";
import type { Body } from "../types.ts";
import { SETUP_DONE } from "./sets.ts";

export type FlowStatus = "draft" | "live" | "paused";
export type AppFlow = { id: string; name: string; status: FlowStatus; body: Body };
/** One row of app_events. */
export type Seen = { name: string; first_at: string | null; last_at: string | null; days: number; keys: string[]; missing: string[]; contact_at: string | null; known: boolean; code_at: string | null; code_file: string | null };
export type Expected = {
  event: string;
  flows: AppFlow[];
  details: Detail[];
  /** Starts emails that go only to contacts, so the app also says who agreed to them. */
  marketing: boolean;
  /** Ends a sequence: it sets this field on the contact. */
  stops?: true;
};
export type EventState = "none" | "added" | "missing" | "working";
export type Progress = Expected & { state: EventState; /** What its last call lacked; "add_contact" when nobody was added. */ missing: string[]; seen: Seen | null; quiet: boolean };

/** The one missing thing that isn't a detail: the person was never made a contact. */
export const NO_CONTACT = "add_contact";
const PERSON = new Set(["first_name", "last_name", "company", "title"]);
const DAY_MS = 86_400_000;

export const eventOf = (b: Pick<Body, "trigger">): string => (b.trigger.kind === "event" ? b.trigger.name : "");

/** Every event the workflows wait for, each once, in the order they were made. What ends a sequence comes last. */
export function expectedEvents(flows: AppFlow[]): Expected[] {
  const by = new Map<string, Expected>();
  const stops = new Map<string, AppFlow[]>();
  for (const f of flows) {
    const event = eventOf(f.body);
    if (!event) continue;
    const had = by.get(event) ?? { event, flows: [], details: [], marketing: false };
    const details = new Map(had.details.map((d) => [d.key, d.required]));
    for (const d of detailsOf(f.body)) details.set(d.key, d.required || !!details.get(d.key));
    by.set(event, { event, flows: [...had.flows, f], marketing: had.marketing || !isTx(f.body), details: [...details].map(([key, required]) => ({ key, required })).sort((a, b) => Number(b.required) - Number(a.required)) });
    let ends = false;
    walk(f.body.steps, (s) => (ends ||= s.kind === "branch" && s.conds.some((c) => c.field === `contact.f.${SETUP_DONE}`)));
    if (ends) stops.set(SETUP_DONE, [...(stops.get(SETUP_DONE) ?? []), f]);
  }
  for (const [event, ended] of stops) if (!by.has(event)) by.set(event, { event, flows: ended, details: [], marketing: false, stops: true });
  return [...by.values()];
}

/** A regular event that stopped: it came on 5 days or more, and has been silent far longer than it used to be. */
const REGULAR_DAYS = 5;
const SHORTEST_QUIET_DAYS = 3;
const TIMES_LONGER = 4;
export function isQuiet(s: Pick<Seen, "first_at" | "last_at" | "days"> | null, now: number): boolean {
  if (!s?.first_at || !s.last_at || s.days < REGULAR_DAYS) return false;
  const gap = (Date.parse(s.last_at) - Date.parse(s.first_at)) / (s.days - 1);
  return now - Date.parse(s.last_at) > Math.max(SHORTEST_QUIET_DAYS * DAY_MS, TIMES_LONGER * gap);
}

/** What the last call lacked, against the emails as they are now: a blank added since counts too. */
export function missingIn(e: Pick<Expected, "details" | "marketing">, s: Seen): string[] {
  const has = new Set(s.keys);
  // A person's own field may come from the contact, so it's missing only when a live workflow said so.
  const gone = e.details.filter((d) => d.required && !has.has(d.key) && (!PERSON.has(d.key) || s.missing.includes(d.key))).map((d) => d.key);
  return [...gone, ...(e.marketing && !s.contact_at ? [NO_CONTACT] : [])];
}

export function progressOf(expected: Expected[], seen: Seen[], now: number): Progress[] {
  const by = new Map(seen.map((s) => [s.name, s]));
  return expected.map((e) => {
    const s = by.get(e.event) ?? null;
    const missing = s?.last_at ? missingIn(e, s) : [];
    return { ...e, seen: s, missing, quiet: isQuiet(s, now), state: s?.last_at ? (missing.length ? "missing" : "working") : s?.code_at ? "added" : "none" };
  });
}

/** "passwordReset" and "reset-password" are both password, reset. */
const wordsOf = (name: string): string[] => name.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
/** How many letters to change, add or remove to get from one to the other. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1]! + 1, row[j]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length]!;
}
const LOOSE = 0.25;
/** The event meant by a name no workflow uses, when one is close enough to be sure. */
export function closestEvent(name: string, known: string[]): string | null {
  const [w, flat] = [wordsOf(name), wordsOf(name).join("")];
  const scored = known.map((k) => {
    const kw = wordsOf(k);
    const same = [...w].sort().join(" ") === [...kw].sort().join(" ");
    return { k, d: same ? 0 : distance(flat, kw.join("")), most: Math.max(1, Math.floor(kw.join("").length * LOOSE)) };
  });
  const best = scored.filter((x) => x.k !== name && x.d <= x.most).sort((a, b) => a.d - b.d)[0];
  return best?.k ?? null;
}

const KEEP_DAYS = 30;
/** Names that arrived and no workflow uses, with the event each one was probably meant to be, the latest first. */
export function strayEvents(progress: Progress[], seen: Seen[], now: number): { name: string; meant: string | null }[] {
  const known = progress.map((p) => p.event);
  const last = new Map(progress.map((p) => [p.event, p.seen?.last_at ?? ""]));
  return seen
    .filter((s) => s.last_at && !known.includes(s.name) && now - Date.parse(s.last_at) < KEEP_DAYS * DAY_MS)
    .map((s) => ({ name: s.name, meant: closestEvent(s.name, known), at: s.last_at! }))
    // Fixed: the right name has come since.
    .filter((s) => !s.meant || last.get(s.meant)! < s.at)
    .map(({ name, meant }) => ({ name, meant }));
}
