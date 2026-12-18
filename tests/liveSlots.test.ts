// The booking page asks each host's calendar before it shows times (docs/scheduling-simplify-plan.md Part A).

process.env.SECRETS_KEY ||= "test-secret-key-0123456789-abcdefghijklmnop";

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Rpc } from "../src/lib/jobs.ts";
import { clearLiveMemory, withLiveBusy } from "../src/lib/meetings/live.ts";
import { sealToken } from "../src/lib/meetings/providers/index.ts";
import { fakeGoogle } from "./fakeCalendars.ts";

const H = 3_600_000;
const NOW = Date.parse("2026-11-02T08:00:00Z");
const BUSY_START = Date.parse("2026-11-02T14:00:00Z");
const live = () => ({ access: "at", refresh: "rt", expires: NOW + 10 * H });
const iso = (ms: number) => new Date(ms).toISOString();

type Call = { fn: string; args: Record<string, unknown> };

/** One host with an empty cache, and the calls the database saw. */
function setup(o: { busyNow?: boolean; inputsError?: boolean } = {}) {
  const calls: Call[] = [];
  const accounts = [{ id: "acc1", user_id: "u1", provider: "fake", sealed: null, calendars: ["primary"], busy: o.busyNow ? [[iso(BUSY_START), iso(BUSY_START + H)]] : [] }];
  const rpc: Rpc = async (fn, args) => {
    calls.push({ fn, args });
    if (fn === "meeting_inputs") return { data: [{ id: "u1", availability: null, connected: true, reconnect: false, busy: [], booked: [] }], error: null };
    if (fn === "calendar_live_inputs") return o.inputsError ? { data: null, error: { message: "down" } } : { data: accounts, error: null };
    return { data: 1, error: null };
  };
  return { rpc, calls };
}

const ask = (rpc: Rpc, now = NOW) =>
  withLiveBusy(rpc, { now })("meeting_inputs", { p_ws: "ws", p_users: ["u1"], p_from: iso(now), p_to: iso(now + 7 * 24 * H) });

test("a time the calendar has filled is busy before the guest picks it, and the cache is refreshed", async () => {
  clearLiveMemory();
  const { rpc, calls } = setup({ busyNow: true });
  const res = await ask(rpc);
  const row = (res.data as { busy: [string, string][] }[])[0]!;
  assert.deepEqual(row.busy, [[iso(BUSY_START), iso(BUSY_START + H)]]);
  const job = calls.find((c) => c.fn === "enqueue_job");
  assert.ok(job, "a calendar_refresh job is queued");
  assert.equal(job.args.p_kind, "calendar_refresh");
  assert.equal(job.args.p_key, "acc1");
});

test("the same host and range within a minute asks the calendar once", async () => {
  clearLiveMemory();
  const { rpc, calls } = setup({ busyNow: true });
  await ask(rpc);
  await ask(rpc);
  assert.equal(calls.filter((c) => c.fn === "calendar_live_inputs").length, 1);
  assert.equal(calls.filter((c) => c.fn === "enqueue_job").length, 1);
});

test("a calendar that doesn't answer in time leaves the cached times, and the page still loads", async () => {
  clearLiveMemory();
  const slow = fakeGoogle();
  slow.s.hang = true;
  const accounts = [{ id: "acc1", user_id: "u1", provider: "google", sealed: sealToken(live()), calendars: ["me@acme.io"], busy: null }];
  const cached: [string, string][] = [[iso(BUSY_START), iso(BUSY_START + H)]];
  const rpc: Rpc = async (fn) => {
    if (fn === "meeting_inputs") return { data: [{ id: "u1", busy: cached, booked: [] }], error: null };
    if (fn === "calendar_live_inputs") return { data: accounts, error: null };
    return { data: null, error: null };
  };
  const t = Date.now();
  const res = await withLiveBusy(rpc, { now: NOW, timeoutMs: 300, fetcher: slow.fetcher as typeof fetch })("meeting_inputs", { p_ws: "ws", p_users: ["u1"], p_from: iso(NOW), p_to: iso(NOW + 24 * H) });
  assert.ok(Date.now() - t < 1000, "the budget holds");
  assert.deepEqual((res.data as { busy: [string, string][] }[])[0]!.busy, cached);
});

test("the database failing to give the calendars keeps the cached times; other calls pass through untouched", async () => {
  clearLiveMemory();
  const { rpc, calls } = setup({ inputsError: true });
  const res = await ask(rpc);
  assert.deepEqual((res.data as { busy: unknown[] }[])[0]!.busy, []);
  assert.equal(calls.filter((c) => c.fn === "enqueue_job").length, 0);
  const other = await withLiveBusy(rpc)("rr_turns", { p_type: "t1" });
  assert.equal(other.data, 1);
});

test("only the next month is asked, never the past", async () => {
  clearLiveMemory();
  const { rpc, calls } = setup();
  await withLiveBusy(rpc, { now: NOW })("meeting_inputs", { p_ws: "ws", p_users: ["u1"], p_from: iso(NOW - 24 * H), p_to: iso(NOW + 90 * 24 * H) });
  const asked = calls.find((c) => c.fn === "calendar_live_inputs")!;
  assert.equal(asked.args.p_from, iso(NOW));
  assert.equal(asked.args.p_to, iso(NOW + 31 * 24 * H));
});
