// Transactional sends (src/lib/emails/transactional.ts, docs/transactional-build.md): a {{field}} with no
// fallback must be in the call's data, or nothing is queued; data keys and values are checked; the rate is taken from
// the database (api_rate_take, 199) before the email is read.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanData, fromDb, sendAgain, sendTransactional, TxError, txStatus } from "../src/lib/emails/transactional.ts";
import { fillData, neededData } from "../src/lib/workflows/merge.ts";

const ROW = { id: "11111111-1111-4111-8111-111111111111", subject: "Order {{order}}", doc: {}, html: "<p>{{total|soon}} {{order}} {{unsubscribe_url}}</p>", text: "{{order}}", links: [], preheader: "", draft_rev: 2, built_rev: 2 };

/** A database that answers the email row and records rpc calls. */
function fakeDb(row: object | null = ROW) {
  const calls: string[] = [];
  const chain: Record<string, unknown> = {};
  for (const k of ["select", "eq", "neq"]) chain[k] = () => chain;
  chain.maybeSingle = async () => ({ data: row, error: null });
  const db = {
    from: () => chain,
    rpc: async (fn: string) => (calls.push(fn), { data: fn === "api_rate_take" ? { ok: true, limit: 60, remaining: 59, reset: 1, retry_after: 0 } : { id: "m1", status: "queued", repeat: false }, error: null }),
  } as unknown as SupabaseClient;
  return { db, calls };
}

test("the fields an email needs: no fallback, not built in, each once", () => {
  assert.deepEqual(neededData("Order {{order}}", "<p>{{total|soon}} {{order}} {{unsubscribe_url}} {{ name }}</p>"), ["order", "name"]);
  assert.equal(fillData("Hi {{name|there}}, order {{order}}", { order: "1042" }), "Hi there, order 1042");
});

test("a missing field is refused before anything is queued", async () => {
  const { db, calls } = fakeDb();
  await assert.rejects(sendTransactional(db, "ws-missing", { email: "receipt", to: "ana@example.com", data: { total: "$18" }, key: "k" }), (e: unknown) => e instanceof TxError && e.message === "Missing data: order.");
  assert.deepEqual(calls, ["api_rate_take"]);
  const r = await sendTransactional(db, "ws-missing", { email: "receipt", to: "ana@example.com", data: { order: 1042 }, key: "k" });
  assert.equal(r.status, "queued");
  assert.deepEqual(calls, ["api_rate_take", "api_rate_take", "transactional_send_v2"]);
});

test("an unknown email is a 404, and nothing is queued", async () => {
  const { db, calls } = fakeDb(null);
  await assert.rejects(sendTransactional(db, "ws-404", { email: "nope", to: "ana@example.com", data: {}, key: null }), (e: unknown) => e instanceof TxError && e.status === 404 && e.code === "email_not_found");
  assert.deepEqual(calls, ["api_rate_take"]);
});

test("data: lowercase keys, text or numbers", () => {
  assert.deepEqual(cleanData({ order: 1042, paid: true, note: null }), { order: "1042", paid: "true" });
  assert.deepEqual(cleanData({ orderId: "1", line1: "Elm" }), { orderId: "1", line1: "Elm" }, "names as an app writes them");
  assert.match(String(cleanData({ "1st": "1" })), /letters, numbers and underscores/);
  assert.match(String(cleanData({ items: [1] })), /text or a number/);
  assert.match(String(cleanData("x")), /object/);
});

test("a refused rate is a 429 with Retry-After, and nothing is read or queued", async () => {
  const calls: string[] = [];
  const db = {
    from: () => {
      throw new Error("read the email");
    },
    rpc: async (fn: string) => (calls.push(fn), { data: { ok: false, limit: 60, remaining: 0, reset: 60, retry_after: 2 }, error: null }),
  } as unknown as SupabaseClient;
  await assert.rejects(sendTransactional(db, "ws-rate", { email: "receipt", to: "ana@example.com", data: {}, key: null }), (e: unknown) => e instanceof TxError && e.status === 429 && e.retryAfterS === 2 && e.type === "rate_limit_error");
  assert.deepEqual(calls, ["api_rate_take"]);
});

test("each refusal has its own code and status; limits are 429, and the daily one says when it opens again", () => {
  const cases: [string, number, string][] = [
    ["domain_not_verified:pay.acme.com", 403, "domain_not_verified"],
    ["test_domain_only", 403, "test_domain_only"],
    ["no_sender", 403, "no_sender"],
    ["transactional_paused", 403, "transactional_paused"],
    ["transactional_plan_ended", 403, "transactional_plan_ended"],
    ["daily_limit_exceeded:1000", 429, "daily_limit_exceeded"],
    ["transactional_quota_exceeded", 429, "transactional_quota_exceeded"],
    ["idempotency_in_progress", 409, "idempotency_in_progress"],
    ["deadlock detected", 500, "internal_error"],
  ];
  for (const [raw, status, code] of cases) {
    const e = fromDb(raw);
    assert.deepEqual([e.status, e.code], [status, code], raw);
  }
  assert.match(fromDb("domain_not_verified:pay.acme.com").message, /pay\.acme\.com isn't ready/);
  assert.match(fromDb("daily_limit_exceeded:1000").message, /1,000/);
  const wait = fromDb("daily_limit_exceeded:1000").retryAfterS!;
  assert.ok(wait >= 1 && wait <= 86_400);
  assert.ok(!fromDb("deadlock detected").message.includes("deadlock"), "a database error isn't shown");
});

const MSG = "22222222-2222-4222-8222-222222222222";
test("Send again: refused once the data is hidden or deleted", async () => {
  const base = { to_email: "ana@example.com", vars: { order: "1042" }, email_id: ROW.id, created_at: new Date().toISOString() };
  const again = (over: object) => sendAgain(fakeDb({ ...base, ...over }).db, "ws", MSG);
  const code = (c: string) => (e: unknown) => e instanceof TxError && e.code === c;
  await assert.rejects(again({ tx_extra: { hidden: true } }), code("data_hidden"));
  await assert.rejects(again({ created_at: new Date(Date.now() - 31 * 86_400_000).toISOString() }), code("data_deleted"));
  await assert.rejects(sendAgain(fakeDb(null).db, "ws", MSG), code("send_not_found"));
});

test("Send again: goes as the first one did, still optional, and says what it left out", async () => {
  const row = (over: object) => ({ ...ROW, to_email: "ana@example.com", vars: { order: "1", total: "2" }, email_id: ROW.id, created_at: new Date().toISOString(), from_name: "Acme", reply_to: "help@acme.com", tx_extra: null, ...over });
  const again = async (over: object) => {
    const { db } = fakeDb(row(over));
    const real = db.rpc.bind(db);
    let opts: Record<string, unknown> = {};
    db.rpc = ((name: string, args: { p_opts?: Record<string, unknown> }) => {
      if (name === "transactional_send_v2") opts = args.p_opts ?? {};
      return real(name, args);
    }) as typeof db.rpc;
    return { left: (await sendAgain(db, "ws", MSG)).left, opts };
  };
  const full = await again({ tx_extra: { optional: true, headers: { "X-A": "1" }, tags: [{ name: "plan", value: "pro" }], cc: ["leo@acme.com"], attachments: [{ filename: "a.pdf" }] } });
  assert.equal(full.opts.optional, true, "so an unsubscribe since then still blocks it");
  assert.deepEqual([full.opts.headers, full.opts.tags, full.opts.cc], [{ "X-A": "1" }, [{ name: "plan", value: "pro" }], undefined]);
  assert.ok(JSON.stringify(full.opts).includes("help@acme.com") && JSON.stringify(full.opts).includes("Acme"));
  assert.deepEqual(full.left, ["copies", "attachments"]);
  process.env.REPLY_DOMAIN = "in.example.com";
  const replies = await again({ reply_to: `r-${MSG}@in.example.com` });
  assert.ok(!JSON.stringify(replies.opts).includes(`r-${MSG}`), "replies go to the new send, not the first");
  assert.ok(JSON.stringify(replies.opts).includes("in.example.com"));
  delete process.env.REPLY_DOMAIN;
  assert.deepEqual(replies.left, []);
});

test("Send again: a finished email's content is gone once it's sent", async () => {
  const row = { to_email: "ana@example.com", vars: {}, email_id: ROW.id, created_at: new Date().toISOString(), tx_extra: { finished: true, subject: "Hi" } };
  await assert.rejects(sendAgain(fakeDb(row).db, "ws", MSG), (e: unknown) => e instanceof TxError && e.code === "data_deleted");
});

test("a send's hidden data is masked even while it waits", async () => {
  const row = { id: MSG, to_email: "ana@example.com", status: "queued", skip_reason: null, error: null, created_at: new Date().toISOString(), send_after: null, sent_at: null, delivered_at: null, first_open_at: null, first_click_at: null, bot_open: null, bounced: null, complained_at: null, provider_id: null, test: false, vars: { code: "482913" }, tx_extra: { hidden: true, subject: "Your code is 482913" }, emails: { slug: "sign-in", subject: "Your code" } };
  const chain: Record<string, unknown> = {};
  for (const k of ["select", "eq", "neq", "order"]) chain[k] = () => chain;
  chain.maybeSingle = async () => ({ data: row, error: null });
  chain.limit = async () => ({ data: [], error: null });
  const out = await txStatus({ from: () => chain } as unknown as SupabaseClient, "ws", MSG);
  assert.ok(!JSON.stringify(out).includes("482913"));
  assert.equal(out?.subject, "Your code");
});
