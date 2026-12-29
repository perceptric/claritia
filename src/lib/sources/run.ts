// Running a source: load it with its unsealed credentials and mapping, then pull, push or apply hooks. Shared by
// the claritia-intel jobs and the tests. Errors land on the source, and each in a row makes the next round wait longer;
// five refused sign-ins turn its card to Error (264).

import type { Ctx as CleanCtx } from "../contacts/import.ts";
import { call, type Rpc } from "../jobs.ts";
import { cleanEmail, isRejected } from "../email/address.ts";
import { seal, unseal } from "../seal.ts";
import { makeCtx } from "./ctx.ts";
import { isMoveKind, MOVERS, type Found } from "./moves.ts";
import type { SavedMapping } from "./map.ts";
import { connectorFor } from "./registry.ts";
import { applyHooks, pull, push, pushActivity, pushConsents, SYNC_OPTIONS, type Counts, type Deps } from "./sync.ts";
import { AuthError, RateLimited, type Creds, type HookEvent, type SourceRow } from "./types.ts";

export type RunOpts = {
  rpc: Rpc;
  clean: (ws: string) => Promise<CleanCtx>;
  fetcher?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  signal?: AbortSignal;
  budgetMs?: number;
  now?: () => number;
  /** Tests only: reach local databases without TLS. */
  local?: boolean;
  /** Refresh override, for tests. */
  refresh?: (refresh: string) => Promise<{ access: string; refresh: string | null; expiresAt: number }>;
};

type Loaded = { source: SourceRow; sealed: string | null; hook_sealed: string | null; mappings: SavedMapping[] };

export async function deps(o: RunOpts, sourceId: string): Promise<Deps | null> {
  const l = await call<Loaded | null>(o.rpc, "source_load", { p_id: sourceId });
  if (!l || !l.sealed || l.source.status === "disconnected") return null;
  const connector = connectorFor(l.source.kind);
  if (!connector) throw new Error(`No connector for ${l.source.kind}`);
  const creds = JSON.parse(unseal(l.sealed)) as Creds;
  const ctx = makeCtx({
    source: l.source,
    creds,
    fetcher: o.fetcher,
    sleep: o.sleep,
    signal: o.signal,
    gapMs: o.sleep ? 0 : connector.gapMs,
    refresh: o.refresh,
    local: o.local,
    saveCreds: async (c) => void (await call(o.rpc, "source_secret_save", { p_id: sourceId, p_sealed: seal(JSON.stringify(c)) })),
    claim: (on) => call<boolean>(o.rpc, "source_refresh_claim", { p_id: sourceId, p_on: on }),
    savedCreds: async () => {
      const now = await call<Loaded | null>(o.rpc, "source_load", { p_id: sourceId });
      return now?.sealed ? (JSON.parse(unseal(now.sealed)) as Creds) : null;
    },
  });
  return { rpc: o.rpc, connector, ctx, clean: await o.clean(l.source.workspace_id), saved: l.mappings, now: o.now };
}

async function finish(o: RunOpts, d: Deps, object: string, direction: "in" | "out", started: Date, counts: Partial<Counts>, error: string | null) {
  await call(o.rpc, "source_run_log", { p_id: d.ctx.source.id, p_object: object, p_direction: direction, p_started: started.toISOString(), p_counts: counts, p_error: error });
}

const WAIT_FOR_ROOM_S = 3600;

const CAP_DEFAULT = 80;
const PERCENT = 100;

/**
 * A sync round waits once the org has used the source's daily cap of its API calls (80% unless the owner set
 * another, 221). Each reading is saved on the source for the meter on the Salesforce sheet.
 */
async function needRoom(d: Deps) {
  const r = d.connector.room ? await d.connector.room(d.ctx) : null;
  if (!r) return;
  await call(d.rpc, "source_api_save", { p_id: d.ctx.source.id, p_used: r.used, p_max: r.max });
  const cap = d.ctx.source.settings.daily_cap ?? CAP_DEFAULT;
  if (r.used >= (r.max * cap) / PERCENT) throw new RateLimited("Salesforce is near its daily API limit. The sync will retry automatically.", WAIT_FOR_ROOM_S);
}

/** A scheduled pull, then a push for two-way sources. Returns whether there's more to read. */
export async function runPull(o: RunOpts, sourceId: string, retryIds?: string[]): Promise<{ more: boolean } | null> {
  const d = await deps(o, sourceId);
  if (!d) return null;
  if (d.ctx.source.status === "paused") return { more: false };
  const started = new Date();
  let ready = false;
  try {
    // Unsubscribes go first, before the day's limit is checked: they take one call and can't wait for tomorrow.
    await pushConsents(d);
    await needRoom(d);
    ready = true;
    if (retryIds?.length) {
      const c = await push(d, { ids: retryIds, options: SYNC_OPTIONS });
      await finish(o, d, "contacts", "out", started, c, null);
      return { more: false };
    }
    const r = await pull(d, o.budgetMs);
    for (const [object, c] of Object.entries(r.counts)) if (c.pulled || c.written || c.errors) await finish(o, d, object, "in", started, c, null);
    // The push gets what's left of the round, so a pull and a push together stay within one budget.
    const left = o.budgetMs === undefined ? undefined : Math.max(1_000, o.budgetMs - (Date.now() - started.getTime()));
    const out = (d.ctx.source.settings.direction ?? "both") !== "in";
    const p = out ? await push(d, { budgetMs: left, options: SYNC_OPTIONS }) : { written: 0, errors: 0, more: false };
    if (p.written || p.errors) await finish(o, d, "contacts", "out", started, p, null);
    // People linked in this round may have unsubscribed here.
    await pushConsents(d);
    if (!r.more && !p.more) await call(o.rpc, "source_ran", { p_id: sourceId, p_error: null });
    return { more: r.more || p.more };
  } catch (e) {
    const msg = String((e as Error).message ?? e).slice(0, 1000);
    // The day's limit isn't a failure: the round waits for room.
    if (msg !== "Stopped" && (ready || !(e instanceof RateLimited))) {
      await finish(o, d, "contacts", "in", started, {}, msg);
      await call(o.rpc, "source_ran", { p_id: sourceId, p_error: e instanceof AuthError ? `Reconnect: ${msg}` : msg });
    }
    throw e;
  }
}

/** Contacts changed here, out to a two-way source. */
export async function runPush(o: RunOpts, sourceId: string): Promise<{ more: boolean } | null> {
  const d = await deps(o, sourceId);
  if (!d || d.ctx.source.status !== "active") return null;
  await pushConsents(d);
  await needRoom(d);
  const started = new Date();
  const p = await push(d, { budgetMs: o.budgetMs, options: SYNC_OPTIONS });
  if (p.written || p.errors) await finish(o, d, "contacts", "out", started, p, null);
  await pushConsents(d);
  return { more: p.more };
}

/** Email and form activity out to a two-way CRM. */
export async function runActivity(o: RunOpts, sourceId: string): Promise<{ more: boolean } | null> {
  const d = await deps(o, sourceId);
  if (!d || d.ctx.source.status !== "active") return null;
  await needRoom(d);
  const started = new Date();
  const a = await pushActivity(d, { budgetMs: o.budgetMs });
  if (a.written || a.errors) await finish(o, d, "activity", "out", started, a, null);
  return { more: a.more };
}

/** Existing customers of an ecommerce tool, one page a round (app_backfill job). Returns the next page's cursor. */
export async function runBackfill(o: RunOpts, sourceId: string, cursor: string | null): Promise<string | null> {
  const d = await deps(o, sourceId);
  if (!d?.connector.backfill || d.ctx.source.status === "paused") return null;
  const page = await d.connector.backfill(d.ctx, cursor);
  if (page.rows.length) await call(o.rpc, "app_intake", { p_source: sourceId, p_rows: keyed(page.rows) });
  return page.cursor;
}

/** Rows with the address each person is matched by, the same one every other way in uses. */
const keyed = <T extends { email: string }>(rows: T[]) =>
  rows.map((r) => {
    const c = cleanEmail(r.email);
    return isRejected(c) ? r : { ...r, email_clean: c.clean };
  });

type MoveLoad = { id: string; source_id: string; tool: string; status: string; pick: (Found & { cursor: string | null }) | null };

/**
 * One page of a move from another tool (move_page job, docs/audienceful-gaps-plan.md G7). The page is read, then saved
 * by move_apply, which moves the cursor on and queues the next page in the same transaction: a read that fails
 * leaves the cursor where it was, and the retry reads the same page again.
 */
export async function runMove(o: RunOpts, moveId: string): Promise<{ more: boolean }> {
  const m = await call<MoveLoad | null>(o.rpc, "move_load", { p_move: moveId });
  if (!m || m.status !== "running" || !m.pick) return { more: false };
  if (!isMoveKind(m.tool)) throw new Error(`No mover for ${m.tool}`);
  const d = await deps(o, m.source_id);
  if (!d) throw new AuthError("Connect the tool again to finish the move.");
  const page = await MOVERS[m.tool].page(d.ctx, m.pick, m.pick.cursor);
  return call<{ more: boolean }>(o.rpc, "move_apply", { p_move: moveId, p_rows: page.rows.length ? keyed(page.rows) : null, p_issues: page.issues?.length ? page.issues : null, p_cursor: page.cursor });
}

/** Staged webhook events, applied in order. */
export async function runHooks(o: RunOpts, sourceId: string): Promise<number> {
  const d = await deps(o, sourceId);
  if (!d || d.ctx.source.status === "paused") return 0;
  let n = 0;
  for (;;) {
    const batch = await call<{ id: number; body: HookEvent }[]>(o.rpc, "hook_events_take", { p_source: sourceId, p_limit: 500 });
    if (!batch.length) break;
    // Ecommerce, sign-in and website tools save people through app_intake (186); the rest through the CRM-style path.
    const intake = batch.flatMap((b) => (b.body.intake ? [{ ...b.body.intake, key: String(b.id) }] : []));
    const rest = batch.filter((b) => !b.body.intake).map((b) => b.body);
    if (intake.length) await call(o.rpc, "app_intake", { p_source: sourceId, p_rows: keyed(intake) });
    if (rest.length) await applyHooks(d, rest);
    await call(o.rpc, "hook_events_done", { p_ids: batch.map((b) => b.id) });
    n += batch.length;
    if (o.signal?.aborted) throw new Error("Stopped");
  }
  // Changes that came in may need to go back out (a merge, a value a person holds here).
  if (n) await push(d, { budgetMs: o.budgetMs });
  return n;
}
