// The live free/busy check right before a booking (docs/meetings-scheduler.md 1.3): asks each host's calendars about
// one span. A host whose provider can't be asked in time is left out of the busy set, so an outage falls back to the
// cached busy times instead of blocking every booking. It never throws.

import { enqueueJob, type Rpc } from "../jobs.ts";
import type { HttpOpts } from "./providers/http.ts";
import { markReconnect, openProvider, ReconnectError, type AccountRow } from "./providers/index.ts";

type LiveAccount = Pick<AccountRow, "id" | "user_id" | "provider" | "sealed"> & { calendars: string[] | null; busy: [string, string][] | null };

export type LiveOpts = HttpOpts & {
  /** The whole check's budget, 1.5 seconds by default. */
  timeoutMs?: number;
};

export function liveBusyFor(rpc: Rpc, ws: string, o: LiveOpts = {}): (hosts: string[], from: number, to: number) => Promise<Set<string>> {
  return async (hosts, from, to) => {
    const spans = await liveSpansFor(rpc, ws, o)(hosts, from, to);
    return new Set([...spans].filter(([, list]) => list.some((s) => s.start < to && s.end > from)).map(([id]) => id));
  };
}

type Span = { start: number; end: number };
type Found = Map<string, Span[]> & { accounts?: { id: string; user_id: string; spans: Span[] }[] };

/** Each host's busy spans over one range, straight from their calendars; a host whose calendar didn't answer is absent. */
export function liveSpansFor(rpc: Rpc, ws: string, o: LiveOpts = {}): (hosts: string[], from: number, to: number) => Promise<Found> {
  return async (hosts, from, to) => {
    const found: Found = new Map();
    const accountsSeen: { id: string; user_id: string; spans: Span[] }[] = [];
    found.accounts = accountsSeen;
    if (!hosts.length) return found;
    const budget = o.timeoutMs ?? 1500;
    const stop = AbortSignal.timeout(budget);
    const signal = o.signal ? AbortSignal.any([o.signal, stop]) : stop;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<void>((r) => (timer = setTimeout(r, budget)));
    const work = (async () => {
      const { data, error } = await rpc("calendar_live_inputs", { p_ws: ws, p_users: hosts, p_from: new Date(from).toISOString(), p_to: new Date(to).toISOString() });
      if (error) return;
      const accounts = (data as LiveAccount[] | null) ?? [];
      await Promise.all(
        accounts.map(async (a) => {
          try {
            const fakeBusy = a.provider === "fake" ? (a.busy ?? []).map(([s, e]) => ({ start: Date.parse(s), end: Date.parse(e) })) : undefined;
            const row: AccountRow = { ...a, workspace_id: ws, account_email: "", status: "ok", channels: {}, watch_due: null, lists: [] };
            const spans = await openProvider(rpc, row, { ...o, signal, timeoutMs: budget, fakeBusy }).busy(a.calendars ?? [], from, to);
            const mine = spans.filter((s) => s.start < to && s.end > from).map((s) => ({ start: s.start, end: s.end }));
            found.set(a.user_id, [...(found.get(a.user_id) ?? []), ...mine]);
            accountsSeen.push({ id: a.id, user_id: a.user_id, spans: mine });
          } catch (e) {
            if (e instanceof ReconnectError) await markReconnect(rpc, a.id, e.message).catch(() => undefined);
            // Anything else (slow, down, refused): this account falls back to the cache.
          }
        }),
      );
    })().catch(() => undefined);
    // The database or a provider that doesn't answer in time: the cache already shaped the offer.
    await Promise.race([work, deadline]);
    clearTimeout(timer);
    // A copy: an account answering after the deadline doesn't change what was returned.
    const done: Found = new Map([...found].map(([k, v]) => [k, [...v]]));
    done.accounts = [...accountsSeen];
    return done;
  };
}

const DAY = 86_400_000;
/** How far ahead the times a guest sees are checked live: a month, the most a booking page shows at once. */
const LIVE_SPAN = 31 * DAY;
/** The same host and range asked again within a minute reuses the answer (a guest flipping weeks, two guests at once). */
const LIVE_TTL = 60_000;
const LIVE_KEEP = 500;
const recent = new Map<string, { at: number; spans: Promise<Found> }>();

/** Forget the minute-long memory (tests). */
export function clearLiveMemory(): void {
  recent.clear();
}

type Inputs = { id: string; busy: [string, string][] } & Record<string, unknown>;

/**
 * The rpc the slot lists read through: `meeting_inputs` comes back with each host's busy times as their calendars say
 * right now, on top of the cached ones, so a guest never sees a time the host just filled. Only the next month is
 * asked; a calendar that doesn't answer within the budget keeps its cached times. When a calendar shows busy time the
 * cache missed, the cache is refreshed in the background.
 */
export function withLiveBusy(rpc: Rpc, o: LiveOpts & { now?: number } = {}): Rpc {
  return async (fn, args) => {
    const res = await rpc(fn, args);
    const ws = typeof args?.p_ws === "string" ? args.p_ws : "";
    if (fn !== "meeting_inputs" || !ws || res.error || !Array.isArray(res.data) || !res.data.length) return res;
    const rows = res.data as Inputs[];
    const now = o.now ?? Date.now();
    const from = Math.max(Date.parse(String(args?.p_from)), now);
    const to = Math.min(Date.parse(String(args?.p_to)), now + LIVE_SPAN);
    if (!(to > from)) return res;
    const hosts = rows.map((r) => r.id).sort();
    // Rounded to the minute so the same page asked twice shares one answer.
    const key = `${ws}|${hosts.join(",")}|${Math.floor(from / LIVE_TTL)}|${Math.floor(to / LIVE_TTL)}`;
    const hit = recent.get(key);
    const spans = hit && now - hit.at < LIVE_TTL ? hit.spans : liveSpansFor(rpc, ws, o)(hosts, from, to);
    if (spans !== hit?.spans) {
      recent.set(key, { at: now, spans });
      if (recent.size > LIVE_KEEP) [...recent.keys()].slice(0, recent.size - LIVE_KEEP).forEach((k) => recent.delete(k));
    }
    const found = await spans;
    const iso = (ms: number) => new Date(ms).toISOString();
    const covered = (cached: Span[], s: Span) => cached.some((c) => c.start <= s.start && c.end >= s.end);
    const stale = new Set<string>();
    const merged = rows.map((r) => {
      const live = found.get(r.id);
      if (!live?.length) return r;
      const cached = (r.busy ?? []).map(([s, e]) => ({ start: Date.parse(s), end: Date.parse(e) }));
      const fresh = live.filter((s) => !covered(cached, s));
      if (!fresh.length) return r;
      (found.accounts ?? []).filter((a) => a.user_id === r.id && a.spans.some((s) => !covered(cached, s))).forEach((a) => stale.add(a.id));
      return { ...r, busy: [...(r.busy ?? []), ...fresh.map((s): [string, string] => [iso(s.start), iso(s.end)])] };
    });
    // The cache missed these: refresh it so the booking check and the team's screens agree (one job per account).
    if (spans !== hit?.spans) {
      await Promise.all([...stale].map((account) => enqueueJob(rpc, { workspaceId: ws, kind: "calendar_refresh", key: account, payload: { account }, maxAttempts: 3 }).catch(() => undefined)));
    }
    return { ...res, data: merged };
  };
}
