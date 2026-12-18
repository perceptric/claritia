// Two-way Salesforce sync on claritia-intel (docs/salesforce-sync-plan.md, 220). sources_due queues three kinds each
// minute: crm_sync_in reads changes from Salesforce and sends ours back, crm_sync_out sends people changed here, and
// crm_sync_activity writes forms, emails and meetings onto the records. A round that runs out of time queues the
// next one. A workspace that left Business, or a source with Sync off, is skipped without an error.

import type pg from "pg";
import { enqueueJob, JobError, type Handler, type Job, type Rpc } from "../../src/lib/jobs.ts";
import { lockFor } from "../../src/lib/planGate.ts";
import { toolFeature } from "../../src/lib/plans.ts";
import { runActivity, runPull, runPush, type RunOpts } from "../../src/lib/sources/run.ts";
import { AuthError, RateLimited } from "../../src/lib/sources/types.ts";
import { isUuid } from "../../src/lib/uuid.ts";
import { ctxFor } from "./ctx.ts";

/** One round's time: under the job lease, with room to save what was read. */
export const SYNC_ROUND_MS = 90_000;
const ATTEMPTS = 5;

export type SyncKind = "crm_sync_in" | "crm_sync_out" | "crm_sync_activity";

const RUN: Record<SyncKind, (o: RunOpts, id: string) => Promise<{ more: boolean } | null>> = {
  crm_sync_in: runPull,
  crm_sync_out: runPush,
  crm_sync_activity: runActivity,
};

type Row = { workspace_id: string; kind: string; sync: boolean | null };

/** Whether the source still syncs: Salesforce, Sync on, and the plan allows it. */
async function syncs(pool: pg.Pool, rpc: Rpc, id: string): Promise<boolean> {
  const src = (await pool.query<Row>("select workspace_id, kind, (settings->>'sync')::boolean as sync from sources where id = $1", [id])).rows[0];
  if (!src || src.kind !== "salesforce" || src.sync !== true) return false;
  return !(await lockFor(rpc, src.workspace_id, toolFeature(src.kind)));
}

export const crmSync =
  (kind: SyncKind, pool: pg.Pool, rpc: Rpc, extra: Partial<RunOpts> = {}): Handler =>
  async (job: Job, signal) => {
    const id = String(job.payload.source_id ?? "");
    if (!isUuid(id)) throw new JobError(`${kind} needs a source`, { retry: false });
    if (!(await syncs(pool, rpc, id))) return;
    try {
      const o: RunOpts = { rpc, clean: (ws) => ctxFor(pool, ws), signal, budgetMs: SYNC_ROUND_MS, ...extra };
      // Retry from the sync log (sync_log_retry, 221): just those people, out again.
      const retry = Array.isArray(job.payload.ids) ? job.payload.ids.map(String).filter(isUuid) : [];
      if (kind === "crm_sync_out" && retry.length) {
        await runPull(o, id, retry);
        return;
      }
      const r = await RUN[kind](o, id);
      if (r?.more) await enqueueJob(rpc, { workspaceId: job.workspace_id, kind, key: id, payload: { source_id: id }, maxAttempts: ATTEMPTS });
    } catch (e) {
      // A refused sign-in won't fix itself: the card shows Reconnect (source_ran saved the reason).
      if (e instanceof AuthError) throw new JobError(e.message, { retry: false });
      if (e instanceof RateLimited) throw new JobError(e.message, { retryAfterS: e.retryAfterS });
      throw e;
    }
  };
