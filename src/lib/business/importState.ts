// Where an import on Settings › Business stands. It follows the brand reader's saved steps (src/lib/brand/readSteps.ts), never
// `scan_status`: that says "done" after the quick look at the home page, a minute or more before the suggestions are in.
// The last step is marked only after they are (worker/brandRead.ts).

import type { ReadSteps } from "../brand/readSteps.ts";

/** An import someone just started: the first step's time before it, which changes once the runner picks it up. */
export type Asked = { before: string; at: number; items: number };
export type ImportState =
  | { phase: "idle" | "done" }
  /** starting: waiting for the runner. site: opening the pages. finding: reading them. */
  | { phase: "starting" | "site" | "finding" }
  | { phase: "failed"; note: string };

const MINUTE = 60_000;
/** With no sign of the runner for this long, it isn't coming. */
export const START_MAX_MS = 5 * MINUTE;
/** A step that hasn't moved for this long stopped with its runner. */
export const STEP_MAX_MS = 15 * MINUTE;
/** The reader leaves the first step after the site at once, unless there were no pages to read. */
const NO_PAGES_MS = MINUTE / 2;
const NOT_STARTED = "The import didn't start. Try again in a few minutes.";
const STOPPED = "The import stopped early. Try again in a few minutes.";

export const siteAt = (steps: ReadSteps) => steps.site?.at ?? "";

export function importState(steps: ReadSteps, asked: Asked | null, now: number): ImportState {
  // An old read that failed isn't news. One started from this page is.
  const failed = (note: string): ImportState => (asked ? { phase: "failed", note } : { phase: "idle" });
  const { site, colors, parts, voice } = steps;
  if (asked && siteAt(steps) === asked.before) return now - asked.at < START_MAX_MS ? { phase: "starting" } : failed(NOT_STARTED);
  if (!site) return { phase: "idle" };
  if (site.state === "failed") return failed(site.note ?? STOPPED);
  if (voice?.state === "done" || voice?.state === "failed") return { phase: "done" };
  const last = Math.max(...Object.values(steps).map((s) => Date.parse(s?.at ?? "") || 0));
  if (colors?.state === "failed" && !parts && now - last > NO_PAGES_MS) return failed(colors.note ?? STOPPED);
  if (now - last > STEP_MAX_MS) return failed(STOPPED);
  return { phase: site.state === "done" ? "finding" : "site" };
}

export const isImporting = (s: ImportState) => s.phase === "starting" || s.phase === "site" || s.phase === "finding";
