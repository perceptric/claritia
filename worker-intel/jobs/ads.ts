// Ads on claritia-intel (docs/conversion-layout-plan.md Part 6, supabase/migrations/198_ads.sql).
//   ads_sync           a connection's ad accounts, then each campaign's spend, impressions, clicks and conversions per
//                      day: 90 days on the first sync, 30 after. Each account's window is saved by ads_stats_save in whole days,
//                      so a second run, or a retry after a failure halfway, ends with the same rows. Many accounts go
//                      on in the bulk lane where the round stopped.
//   ads_audience_sync  a linked list's members who may get marketing email, hashed, sent up in the platform's batches.
//                      The place in the list is saved after each batch, so a crash resumes after the last batch that
//                      went up; the remote audience is looked for before one is made, so a retry never makes two.

import { setTimeout as wait } from "node:timers/promises";
import { hashEmails } from "../../src/lib/ads/hash.ts";
import { savePieces, windowOf } from "../../src/lib/ads/numbers.ts";
import { PLATFORMS, refusedOnly, type AdsPlatform, type Sleep } from "../../src/lib/ads/platforms.ts";
import { audienceName, isAdPlatform, type AdAccount, type AdPlatform, type Window } from "../../src/lib/ads/types.ts";
import { budget, call, JobError, type Handler, type Job, type Rpc } from "../../src/lib/jobs.ts";
import { deps, type RunOpts } from "../../src/lib/sources/run.ts";
import { AuthError, RateLimited, type Ctx } from "../../src/lib/sources/types.ts";
import { isUuid } from "../../src/lib/uuid.ts";

export type AdsOpts = {
  fetcher?: typeof fetch;
  sleep?: Sleep;
  roundMs?: number;
  now?: () => number;
  /** Seconds a new list member waits before going up (198_ads.sql's ads_audience_page). */
  settleS?: number;
};

/** One round's time before the rest is queued. */
const ROUND_MS = 45_000;
const FIRST_DAYS = 90;
const DAILY_DAYS = 30;
const AGAIN_DELAY_S = 1;
const ATTEMPTS = 5;
const SETTLE_S = 120;
const CLIENT_ERROR = 400;
const SERVER_ERROR = 500;

/** What an audience says when the sign-in can't send audiences. */
const LACKS: Record<AdPlatform, string> = {
  google_ads: "Sign in to Google Ads again to allow audiences.",
  meta_ads: "The Meta token needs ads_management to send audiences.",
  linkedin_ads: "Sign in to LinkedIn again to allow audiences.",
};

const runOpts = (rpc: Rpc, o: AdsOpts, signal: AbortSignal): RunOpts => ({ rpc, clean: async () => ({ custom: [] }), fetcher: o.fetcher, sleep: o.sleep, signal });

/** A refusal (a 4xx, a sign-in turned down) stops the job with its reason; the platform down or busy tries again. */
function jobErrorOf(e: unknown): JobError {
  if (e instanceof JobError) return e;
  if (e instanceof RateLimited) return new JobError(e.message, { retryAfterS: e.retryAfterS });
  if (e instanceof AuthError) return new JobError(e.message, { retry: false });
  const status = (e as { status?: unknown } | null)?.status;
  const refused = typeof status === "number" && status >= CLIENT_ERROR && status < SERVER_ERROR;
  return new JobError(e instanceof Error ? e.message : String(e), { retry: !refused });
}

const isLast = (job: Job, e: JobError) => !e.retry || job.attempts >= job.max_attempts;

/** One account's window, saved. A refusal about this account, or more than it can read, comes back as a note; the others go on. */
async function saveAccount(rpc: Rpc, ctx: Ctx, platform: AdsPlatform, source: string, a: AdAccount, w: Window): Promise<string | null> {
  try {
    const rows = await platform.stats(ctx, a, w);
    for (const p of savePieces(rows, w)) await call(rpc, "ads_stats_save", { p_source: source, p_account: a.id, p_from: p.from, p_to: p.to, p_rows: p.rows });
    return null;
  } catch (e) {
    return `${a.name}: ${refusedOnly(e)}`;
  }
}

type Begun = { workspace_id: string; platform: string; first: boolean };

export const adsSync =
  (rpc: Rpc, o: AdsOpts = {}): Handler =>
  async (job, signal) => {
    const source = String(job.payload.source_id ?? "");
    if (!isUuid(source)) throw new JobError("ads_sync needs a source", { retry: false });
    const begun = await call<Begun | null>(rpc, "ads_sync_begin", { p_source: source });
    if (!begun || !isAdPlatform(begun.platform)) return;
    const platform = PLATFORMS[begun.platform];
    let missing: string[] = [];
    try {
      const d = await deps(runOpts(rpc, o, signal), source);
      if (!d) return;
      missing = await platform.missing(d.ctx);
      if (missing.some((m) => platform.readNeeds.includes(m))) {
        await call(rpc, "ads_sync_done", { p_source: source, p_error: null, p_missing: missing, p_synced: true });
        return;
      }
      const accounts = [...(await platform.accounts(d.ctx))].sort((x, y) => (x.id < y.id ? -1 : 1));
      await call(rpc, "ads_accounts_save", { p_source: source, p_accounts: accounts });
      const w = windowOf(begun.first ? FIRST_DAYS : DAILY_DAYS, (o.now ?? Date.now)());
      const after = typeof job.payload.after === "string" ? job.payload.after : "";
      // Accounts the team left out (Select ad accounts, 217_ad_account_picks.sql) aren't read.
      const off = new Set(await call<string[] | null>(rpc, "ads_accounts_off", { p_source: source }) ?? []);
      const todo = accounts.filter((a) => a.id > after && !off.has(a.id));
      const round = budget(o.roundMs ?? ROUND_MS);
      const step = async (i: number, note: string | null): Promise<void> => {
        if (signal.aborted) return;
        if (i >= todo.length) {
          // Synced, with a note when an account turned the sign-in down; the other accounts' numbers are fresh.
          await call(rpc, "ads_sync_done", { p_source: source, p_error: note, p_missing: missing, p_synced: true });
          return;
        }
        if (i > 0 && round.over()) {
          const payload = { source_id: source, after: todo[i - 1]!.id, note, lane: "bulk" };
          await call(rpc, "enqueue_job", { p_workspace: begun.workspace_id, p_kind: "ads_sync", p_key: source, p_payload: payload, p_delay_s: AGAIN_DELAY_S, p_max_attempts: ATTEMPTS });
          return;
        }
        const refused = await saveAccount(rpc, d.ctx, platform, source, todo[i]!, w);
        await step(i + 1, note ?? refused);
      };
      await step(0, typeof job.payload.note === "string" ? job.payload.note : null);
    } catch (e) {
      const je = jobErrorOf(e);
      if (isLast(job, je)) await call(rpc, "ads_sync_done", { p_source: source, p_error: je.message, p_missing: missing, p_synced: false });
      throw je;
    }
  };

type Audience = {
  id: string;
  workspace_id: string;
  source_id: string;
  platform: string;
  account_id: string;
  remote_id: string | null;
  cursor_at: string | null;
  cursor_id: string | null;
  list_name: string | null;
  source_status: string | null;
  login_id: string | null;
};

type MemberPage = { scanned: number; last_at: string | null; last_id: string | null; emails: string[] };

const done = (rpc: Rpc, id: string, error: string | null) => call(rpc, "ads_audience_done", { p_id: id, p_error: error });

/** The remote audience: the one saved, else the one a run before made (found by its tag), else a new one, saved once. */
async function remoteOf(rpc: Rpc, ctx: Ctx, platform: AdsPlatform, a: Audience, account: AdAccount, sleep: Sleep): Promise<string> {
  if (a.remote_id) return a.remote_id;
  const made = (await platform.findAudience(ctx, account, a.id)) ?? (await platform.createAudience(ctx, account, a.id, audienceName(a.list_name ?? "", a.id), sleep));
  return call<string>(rpc, "ads_audience_remote", { p_id: a.id, p_remote: made });
}

export const adsAudienceSync =
  (rpc: Rpc, o: AdsOpts = {}): Handler =>
  async (job, signal) => {
    const id = String(job.payload.audience ?? "");
    if (!isUuid(id)) throw new JobError("ads_audience_sync needs an audience", { retry: false });
    const a = await call<Audience | null>(rpc, "ads_audience_load", { p_id: id });
    if (!a || !isAdPlatform(a.platform) || a.source_status === "disconnected") return;
    const platform = PLATFORMS[a.platform];
    try {
      const d = await deps(runOpts(rpc, o, signal), a.source_id);
      if (!d) {
        await done(rpc, id, "Connect the ad account again.");
        return;
      }
      if ((await platform.missing(d.ctx)).some((m) => platform.audienceNeeds.includes(m))) {
        await done(rpc, id, LACKS[a.platform]);
        return;
      }
      const account: AdAccount = { id: a.account_id, name: "", currency: null, login: a.login_id };
      const remote = await remoteOf(rpc, d.ctx, platform, a, account, o.sleep ?? ((ms) => wait(ms)));
      const round = budget(o.roundMs ?? ROUND_MS);
      const step = async (at: string | null, member: string | null, first: boolean): Promise<void> => {
        if (signal.aborted) return;
        if (!first && round.over()) {
          await call(rpc, "enqueue_job", { p_workspace: a.workspace_id, p_kind: "ads_audience_sync", p_key: id, p_payload: { audience: id, lane: "bulk" }, p_delay_s: AGAIN_DELAY_S, p_max_attempts: ATTEMPTS });
          return;
        }
        const page = await call<MemberPage | null>(rpc, "ads_audience_page", { p_id: id, p_limit: platform.batch, p_settle_s: o.settleS ?? SETTLE_S });
        if (!page?.scanned || !page.last_at || !page.last_id) {
          await done(rpc, id, null);
          return;
        }
        const hashes = hashEmails(page.emails);
        if (hashes.length) await platform.send(d.ctx, account, remote, hashes);
        // Counted and moved in one statement, from the place this run read; false when another run moved it first.
        const moved = await call<boolean>(rpc, "ads_audience_progress", { p_id: id, p_from_at: at, p_from_id: member, p_to_at: page.last_at, p_to_id: page.last_id, p_sent: hashes.length });
        if (!moved) return;
        if (page.scanned < platform.batch) {
          await done(rpc, id, null);
          return;
        }
        await step(page.last_at, page.last_id, false);
      };
      await step(a.cursor_at, a.cursor_id, true);
    } catch (e) {
      const je = jobErrorOf(e);
      if (isLast(job, je)) await done(rpc, id, je.message);
      throw je;
    }
  };
