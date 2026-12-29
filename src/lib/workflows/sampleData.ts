// The made-up details a workflow's emails are shown and tested with: a set written for the event when there is one
// (eventSamples.ts), else a guess from each detail's name. Runs anywhere.

import { EVENT_SAMPLES } from "./eventSamples.ts";
import { dataKey } from "./merge.ts";
import { emailSteps } from "./stepEmails.ts";
import { detailsOf, sampleOf, type Detail } from "./tx.ts";
import type { Body } from "./types.ts";

type Flow = Pick<Body, "trigger" | "tx" | "steps">;

/** The details that decide which parts of the emails show ("Show when" in the builder), as the app calls them. */
function decidingKeys(b: Flow): string[] {
  const out = new Set<string>();
  const read = (x: unknown): void => {
    if (!x || typeof x !== "object") return;
    const field = (x as { showIf?: { field?: unknown } }).showIf?.field;
    if (typeof field === "string" && field.startsWith("event.")) out.add(dataKey(field));
    Object.values(x).forEach(read);
  };
  for (const s of emailSteps({ ...b, goals: [], entry: { mode: "once", gapDays: 30 } })) read(s.email.doc?.sections);
  return [...out];
}

/** Every detail a test can change: the ones in the words, then the ones that only show or hide a part. */
export function testDetails(b: Flow): Detail[] {
  const words = detailsOf(b);
  const have = new Set(words.map((d) => d.key));
  return [...words, ...decidingKeys(b).filter((k) => !have.has(k)).map((key) => ({ key, required: false }))];
}

/** The set written for this event that knows the most of its details, when it knows at least half of them. */
function writtenFor(b: Flow, details: Detail[]): Record<string, string> | null {
  const sets = b.trigger.kind === "event" && Object.hasOwn(EVENT_SAMPLES, b.trigger.name) ? EVENT_SAMPLES[b.trigger.name]! : [];
  // An event of someone else's product can have the same name: only the details it must send say whose it is.
  const must = details.filter((d) => d.required);
  const asked = must.length ? must : details;
  const known = (s: Record<string, string>) => asked.filter((d) => Object.hasOwn(s, d.key)).length;
  const best = [...sets].sort((x, y) => known(y) - known(x))[0];
  return best && known(best) * 2 >= asked.length ? best : null;
}

/** A value for every detail of the workflow's emails. `guess`: for a detail no written set knows. */
export function sampleData(b: Flow, guess: (key: string) => string = sampleOf): Record<string, string> {
  const details = testDetails(b);
  const words = new Set(detailsOf(b).map((d) => d.key));
  const set = writtenFor(b, details);
  // A written set leaves out what its example doesn't have (a fourth plan); a guess would show an empty-looking part.
  const value = (d: Detail) => (set ? (set[d.key] ?? (d.required ? guess(d.key) : "")) : words.has(d.key) ? guess(d.key) : "");
  return Object.fromEntries(details.map((d) => [d.key, value(d)]));
}
