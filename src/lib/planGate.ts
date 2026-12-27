// The feature locks (docs/pricing.md Part 4, FEATURES in plans.ts) read the workspace's plan here: signatures and
// payments on forms, routing by answer, integrations and Salesforce. A read that
// hiccups (timeout, busy, network) is tried again with growing waits; a plan that still can't be read lets the work
// through (a missed lead costs more than a feature used once on a lower plan), and the database's own
// checks (171_plan_locks.sql, 251_trial_integrations.sql) still hold every new link, tool and destination to the plan.

import { dbWords } from "./dbWords.ts";
import type { Rpc } from "./jobs.ts";
import { allows, FEATURES, lockLine, type Feature } from "./plans.ts";
import { isMissingFunction } from "./rpcCompat.ts";
import { setTimeout as pause } from "node:timers/promises";

/** A failure worth trying again: the database or the network was slow, busy or away for a moment. */
export const TRANSIENT = /time(d)? ?out|timeout|ECONN|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|fetch failed|network|socket|terminat|connection|too many|rate limit|busy|unavailable|\b(408|425|429|5\d\d)\b/i;


export type PlanRead = { tries?: number; wait?: (ms: number) => Promise<void> };

/**
 * One small question about the workspace, or null when it can't be answered: the database doesn't have the function yet,
 * or the read kept failing. A hiccup is tried again after 150 ms, then 450 ms.
 */
async function ask<T>(rpc: Rpc, fn: "workspace_plan" | "plan_open", ws: string, read: (data: unknown) => T, o: PlanRead): Promise<T | null> {
  const tries = Math.max(1, o.tries ?? 3);
  const wait = o.wait ?? pause;
  for (let i = 0; i < tries; i++) {
    let message: string;
    try {
      const { data, error } = await rpc(fn, { p_ws: ws });
      if (!error) return read(data);
      if (isMissingFunction(error.message, fn)) return null;
      message = error.message;
    } catch (e) {
      message = e instanceof Error ? e.message : String(e);
    }
    if (!TRANSIENT.test(message) || i === tries - 1) return null;
    await wait(150 * 3 ** i);
  }
  return null;
}

/** The workspace's plan id ("trial", "growth", "pro", "scale"), or null when it can't be known (before 120, or a read that kept failing). */
export const readPlan = (rpc: Rpc, ws: string, o: PlanRead = {}): Promise<string | null> => ask(rpc, "workspace_plan", ws, (d) => (typeof d === "string" && d ? d : "trial"), o);

/** Whether the workspace is on a paid plan or a trial that hasn't ended (plan_open in 225), or null when it can't be known. */
export const readOpen = (rpc: Rpc, ws: string, o: PlanRead = {}): Promise<boolean | null> => ask(rpc, "plan_open", ws, (d) => d !== false, o);

/**
 * The plan on a visitor's path (routing a fill, sending it on), kept a minute per workspace like the live
 * form's look. Callers that arrive together share one read; an answer that couldn't be read is never kept.
 */
export const PLAN_TTL_MS = 60_000;
const cache = new Map<string, { at: number; value: Promise<unknown> }>();

function cached<T>(key: string, read: () => Promise<T | null>, now = Date.now()): Promise<T | null> {
  const hit = cache.get(key);
  if (hit && now - hit.at < PLAN_TTL_MS) return hit.value as Promise<T | null>;
  const value = read();
  if (cache.size > 5000) cache.clear();
  const entry = { at: now, value };
  cache.set(key, entry);
  void value.then((v) => {
    if (v === null && cache.get(key) === entry) cache.delete(key);
  });
  return value;
}

export const planCached = (rpc: Rpc, ws: string, o: PlanRead & { now?: number } = {}): Promise<string | null> => cached(ws, () => readPlan(rpc, ws, o), o.now);
const openCached = (rpc: Rpc, ws: string, o: PlanRead & { now?: number }): Promise<boolean | null> => cached(`${ws}:open`, () => readOpen(rpc, ws, o), o.now);

/** Forget a workspace's kept plan (all of them with no argument): after a plan change on this server, and in tests. */
export function forgetPlan(ws?: string): void {
  if (ws === undefined) cache.clear();
  else for (const key of [ws, `${ws}:open`]) cache.delete(key);
}

/** Whether a plan (null: unknown) lets the feature run. Unknown lets it run. `open`: false once a trial has ended. */
export const planLets = (plan: string | null, f: Feature, open = true): boolean => plan === null || allows(plan, f, open);

/**
 * The line to show when the workspace's plan doesn't have the feature, or null when it does (or can't be read). What
 * the trial has until it ends (TRIAL_FEATURES) asks once more: has it ended?
 */
export async function lockFor(rpc: Rpc, ws: string, f: Feature | null, o: PlanRead & { cached?: boolean } = {}): Promise<string | null> {
  if (!f) return null;
  const plan = o.cached ? await planCached(rpc, ws, o) : await readPlan(rpc, ws, o);
  if (!planLets(plan, f)) return lockLine(f);
  if (planLets(plan, f, false)) return null;
  const open = o.cached ? await openCached(rpc, ws, o) : await readOpen(rpc, ws, o);
  return open === false ? lockLine(f) : null;
}

/** A database refusal from a plan lock (171_plan_locks.sql raises the line itself), or null for any other error. */
export function planRefusal(message: string | null | undefined): string | null {
  if (!message) return null;
  for (const f of Object.keys(FEATURES) as Feature[]) if (message.includes(lockLine(f)) || dbWords(message).includes(lockLine(f))) return lockLine(f);
  return null;
}
