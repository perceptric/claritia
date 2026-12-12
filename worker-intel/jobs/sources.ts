// Staged webhooks on claritia-intel: fills from outside form tools and bookings from outside schedulers
// (src/lib/sources/hooks.ts), applied a round at a time. They're integrations, on Starter and up (docs/pricing.md): on a
// lower plan the hooks stay staged, unapplied and never dropped, and an upgrade's next hook applies them all.

import type pg from "pg";
import { call, enqueueJob, JobError, type Handler, type Job, type Rpc } from "../../src/lib/jobs.ts";
import { runBackfill, runHooks, runMove, type RunOpts } from "../../src/lib/sources/run.ts";
import { AuthError, RateLimited } from "../../src/lib/sources/types.ts";
import { ctxFor } from "./ctx.ts";
import { lockFor } from "../../src/lib/planGate.ts";
import { toolFeature } from "../../src/lib/plans.ts";
import { isUuid } from "../../src/lib/uuid.ts";

const idOf = (job: Job) => {
  const id = String(job.payload.source_id ?? "");
  if (!isUuid(id)) throw new JobError(`${job.kind} needs a source`, { retry: false });
  return id;
};

const BACKFILL_ATTEMPTS = 5;

/** One round's time. */
export const SOURCE_ROUND_MS = 45_000;

export const sourceHook =
  (pool: pg.Pool, rpc: Rpc, extra: Partial<RunOpts> = {}): Handler =>
  async (job, signal) => {
    const id = idOf(job);
    const src = (await pool.query<{ workspace_id: string; kind: string }>("select workspace_id, kind from sources where id = $1", [id])).rows[0];
    if (src && (await lockFor(rpc, src.workspace_id, toolFeature(src.kind)))) return;
    try {
      await runHooks({ rpc, clean: (ws) => ctxFor(pool, ws), signal, budgetMs: SOURCE_ROUND_MS, ...extra }, id);
    } catch (e) {
      if (e instanceof AuthError) throw new JobError(e.message, { retry: false });
      if (e instanceof RateLimited) throw new JobError(e.message, { retryAfterS: e.retryAfterS });
      throw e;
    }
  };

/**
 * An ecommerce tool's existing customers (docs/audienceful-gaps-plan.md G3): one page, then the next page as its own
 * job, so a big store never holds a loop. Each page is saved by app_intake, which is safe to run twice.
 */
export const appBackfill =
  (pool: pg.Pool, rpc: Rpc, extra: Partial<RunOpts> = {}): Handler =>
  async (job, signal) => {
    const id = idOf(job);
    const cursor = typeof job.payload.cursor === "string" ? job.payload.cursor : null;
    try {
      const next = await runBackfill({ rpc, clean: (ws) => ctxFor(pool, ws), signal, budgetMs: SOURCE_ROUND_MS, ...extra }, id, cursor);
      if (next) await enqueueJob(rpc, { workspaceId: job.workspace_id, kind: "app_backfill", key: `${id}:${next}`, payload: { source_id: id, cursor: next }, maxAttempts: BACKFILL_ATTEMPTS });
    } catch (e) {
      if (e instanceof AuthError) throw new JobError(e.message, { retry: false });
      if (e instanceof RateLimited) throw new JobError(e.message, { retryAfterS: e.retryAfterS });
      throw e;
    }
  };

/**
 * A move from another tool (G7): one page a job; move_apply queues the next. A failed read is tried again from the
 * same cursor; a tool that refuses the key, or the last try, ends the move as failed with the reason on its card.
 */
export const movePage =
  (pool: pg.Pool, rpc: Rpc, extra: Partial<RunOpts> = {}): Handler =>
  async (job, signal) => {
    const id = String(job.payload.move_id ?? "");
    if (!isUuid(id)) throw new JobError("move_page needs a move", { retry: false });
    try {
      await runMove({ rpc, clean: (ws) => ctxFor(pool, ws), signal, budgetMs: SOURCE_ROUND_MS, ...extra }, id);
    } catch (e) {
      const msg = String((e as Error).message ?? e).slice(0, 300);
      const final = e instanceof AuthError || job.attempts >= job.max_attempts;
      if (final) {
        await call(rpc, "move_fail", { p_move: id, p_error: msg });
        throw new JobError(msg, { retry: false });
      }
      if (e instanceof RateLimited) throw new JobError(e.message, { retryAfterS: e.retryAfterS });
      throw e;
    }
  };

/** An hour after a checkout: Abandoned checkout, unless that person ordered (app_checkout_due, 186). */
export const appCheckout =
  (rpc: Rpc): Handler =>
  async (job) => {
    const p = job.payload as { source_id?: string; contact_id?: string; token?: string; data?: object };
    if (!isUuid(String(p.source_id)) || !isUuid(String(p.contact_id)) || !p.token) throw new JobError("app_checkout needs a source, a contact and a token", { retry: false });
    await call(rpc, "app_checkout_due", { p_source: p.source_id, p_contact: p.contact_id, p_token: p.token, p_data: p.data ?? {} });
  };
