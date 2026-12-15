// Transactional sends (src/lib/emails/transactional.ts, docs/audienceful-gaps-plan.md G6): a {{field}} with no
// fallback must be in the call's data, or nothing is queued; data keys and values are checked; the rate is taken from
// the database (api_rate_take, 199) before the email is read.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanData, sendTransactional, TxError } from "../src/lib/emails/transactional.ts";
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
  assert.match(String(cleanData({ Order: "1" })), /lowercase/);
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
