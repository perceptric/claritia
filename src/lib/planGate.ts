// The feature locks (docs/pricing.md Part 4, FEATURES in plans.ts) read the workspace's plan here: signatures and
// payments on forms, routing by answer, CRM sync and Salesforce. A read that
// hiccups (timeout, busy, network) is tried again with growing waits; a plan that still can't be read lets the work
// through (a missed lead costs more than a feature used once on a lower plan), and the database's own
// checks (171_plan_locks.sql, 259_free_plan.sql) still hold every new link, tool and destination to the plan.

import { dbWords } from "./dbWords.ts";
import type { Rpc } from "./jobs.ts";
import { allows, FEATURES, lockLine, type Feature } from "./plans.ts";
import { isMissingFunction } from "./rpcCompat.ts";
import { setTimeout as pause } from "node:timers/promises";

/** A failure worth trying again: the database or the network was slow, busy or away for a moment. */
export const TRANSIENT = /time(d)? ?out|timeout|ECONN|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|fetch failed|network|socket|terminat|connection|too many|rate limit|busy|unavailable|\b(408|425|429|5\d\d)\b/i;


export type PlanRead = { tries?: number; wait?: (ms: number) => Promise<void> };

/**
 * The workspace's plan id ("free", "trial", "growth", "pro", "scale"), or null when it can't be known: a database before
 * 120, or a read that kept failing. A hiccup is tried again after 150 ms, then 450 ms.
 */
export async function readPlan(rpc: Rpc, ws: string, o: PlanRead = {}): Promise<string | null> {
  const tries = Math.max(1, o.tries ?? 3);
  const wait = o.wait ?? pause;
  for (let i = 0; i < tries; i++) {
    let message: string;
    try {
      const { data, error } = await rpc("workspace_plan", { p_ws: ws });
      if (!error) return typeof data === "string" && data ? data : "trial";
      if (isMissingFunction(error.message, "workspace_plan")) return null;
      message = error.message;
    } catch (e) {
      message = e instanceof Error ? e.message : String(e);
    }
    if (!TRANSIENT.test(message) || i === tries - 1) return null;
    await wait(150 * 3 ** i);
  }
  return null;
}

/**
 * The plan on a visitor's path (routing a fill, sending it on), kept a minute per workspace like the live
 * form's look. Callers that arrive together share one read; an answer that couldn't be read is never kept.
 */
export const PLAN_TTL_MS = 60_000;
const cache = new Map<string, { at: number; value: Promise<string | null> }>();

export function planCached(rpc: Rpc, ws: string, o: PlanRead & { now?: number } = {}): Promise<string | null> {
  const now = o.now ?? Date.now();
  const hit = cache.get(ws);
  if (hit && now - hit.at < PLAN_TTL_MS) return hit.value;
  const value = readPlan(rpc, ws, o);
  if (cache.size > 5000) cache.clear();
  const entry = { at: now, value };
  cache.set(ws, entry);
  void value.then((v) => {
    if (v === null && cache.get(ws) === entry) cache.delete(ws);
  });
  return value;
}

/** Forget a workspace's kept plan (all of them with no argument): after a plan change on this server, and in tests. */
export function forgetPlan(ws?: string): void {
  if (ws === undefined) cache.clear();
  else cache.delete(ws);
}

/** Whether a plan (null: unknown) lets the feature run. Unknown lets it run. */
export const planLets = (plan: string | null, f: Feature): boolean => plan === null || allows(plan, f);

/** The line to show when the workspace's plan doesn't have the feature, or null when it does (or can't be read). */
export async function lockFor(rpc: Rpc, ws: string, f: Feature | null, o: PlanRead & { cached?: boolean } = {}): Promise<string | null> {
  if (!f) return null;
  return planLets(o.cached ? await planCached(rpc, ws, o) : await readPlan(rpc, ws, o), f) ? null : lockLine(f);
}

/** A database refusal from a plan lock (171_plan_locks.sql raises the line itself), or null for any other error. */
export function planRefusal(message: string | null | undefined): string | null {
  if (!message) return null;
  for (const f of Object.keys(FEATURES) as Feature[]) if (message.includes(lockLine(f)) || dbWords(message).includes(lockLine(f))) return lockLine(f);
  return null;
}
