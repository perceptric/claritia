// The workflow engine's pure part (docs/enrich-workflows-reports.md 2.3): which path a Branch or Split takes, when a
// Wait is over, and the path one contact would take (Try a contact). The worker and the
// editor both call these, so what the editor shows is what runs.

import { createHash } from "node:crypto";
import { ruleMatches } from "../router/conditions.ts";
import { addDays, at, dateIn, dayOf } from "../time.ts";
import { enterPath, find, nextAfter, type PathName } from "./tree.ts";
import { MORNING, zoneOf } from "./times.ts";
import type { Body, Step } from "./types.ts";

export type Facts = {
  /** Values by the router's field names: contact.*, company.*, lead.*, answer.*. */
  values: Record<string, unknown>;
  lifecycle: string | null;
  outcome: string | null;
  timezone: string | null;
};

/** Branch: whether the contact matches. */
export function branchYes(s: Extract<Step, { kind: "branch" }>, values: Record<string, unknown>): boolean {
  if (!s.conds.length) return false;
  return ruleMatches({ id: s.id, name: s.id, match: s.match, conds: s.conds, queue: "" }, values, []).ok;
}

/** Split: the same contact always lands on the same side, so a run that's picked up again goes the same way. */
export function splitSide(s: Extract<Step, { kind: "split" }>, runId: string): "a" | "b" {
  const h = createHash("sha256").update(`${runId}:${s.id}`).digest();
  return h.readUInt32BE(0) % 100 < Math.min(Math.max(s.percent, 0), 100) ? "a" : "b";
}

/**
 * How much sooner than its full time a Wait of days with an hour may end. The email before it left a few seconds after nine, so
 * counting to the second would push "3 days, at 9:00" to the fourth day, and each email after it another day.
 */
const EARLY_MS = 3_600_000;

const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

/**
 * When a Wait that started at `from` is over. Before a date: at its hour, that many days ahead of the date (at once
 * when that hour has passed). Otherwise the time it adds, then (when set) the next allowed weekday at the
 * hour, in the contact's time zone (the workspace's when the contact has none). Daylight saving is handled by
 * building the hour on that date in that zone.
 */
export function waitUntil(s: Extract<Step, { kind: "wait" }>, from: number, tz: string | null): number {
  const zone = zoneOf(tz);
  if (s.date) return Math.max(from, at(addDays(s.date, -Math.max(0, s.days)), s.at ?? MORNING, zone));
  const base = from + (Math.max(0, s.days) * 24 + Math.max(0, s.hours)) * 3_600_000;
  if (!s.at && !s.weekday?.length) return base;
  const days = s.weekday?.length ? s.weekday : [0, 1, 2, 3, 4, 5, 6];
  const hour = s.at && /^\d{2}:\d{2}$/.test(s.at) ? s.at : MORNING;
  const soonest = s.days >= 1 ? base - EARLY_MS : base;
  let date = dateIn(soonest, zone);
  for (let i = 0; i < 9; i++) {
    const t = at(date, hour, zone);
    if (t >= soonest && days.includes(WEEKDAYS.indexOf(dayOf(date)))) return t;
    date = addDays(date, 1);
  }
  return base;
}

/** Whether a contact may enter: the "only if" conditions. */
export function mayEnter(body: Body, values: Record<string, unknown>): boolean {
  if (!body.only?.conds.length) return true;
  return ruleMatches({ id: "only", name: "only", match: body.only.match, conds: body.only.conds, queue: "" }, values, []).ok;
}

export type PathLine = { step: Step; note?: string; path?: PathName };

/**
 * Try a contact: the steps one contact would go through, in order, with the side each Branch and Split takes. A
 * Wait until goes the "no" way (the event hasn't happened yet). Stops at an Exit or the end.
 */
export function tracePath(body: Body, f: Facts, runId = "preview"): { lines: PathLine[]; entered: boolean } {
  if (!mayEnter(body, f.values)) return { lines: [], entered: false };
  const lines: PathLine[] = [];
  let id: string | null = body.steps[0]?.id ?? null;
  for (let guard = 0; id && guard < 200; guard++) {
    const w = find(body.steps, id);
    if (!w) break;
    const s = w.step;
    if (s.kind === "branch") {
      const p: PathName = branchYes(s, f.values) ? "yes" : "no";
      lines.push({ step: s, path: p });
      id = enterPath(body.steps, s, p);
    } else if (s.kind === "split") {
      const p = splitSide(s, runId);
      lines.push({ step: s, path: p });
      id = enterPath(body.steps, s, p);
    } else if (s.kind === "wait_until") {
      lines.push({ step: s, path: "no", note: "if it hasn't happened by then" });
      id = enterPath(body.steps, s, "no");
    } else {
      lines.push({ step: s });
      if (s.kind === "exit") break;
      id = nextAfter(body.steps, s.id);
    }
  }
  return { lines, entered: true };
}

export { fillMerge, MERGE, MERGE_KEYS, mergeGaps } from "./merge.ts";
export { dateMissed } from "./times.ts";
