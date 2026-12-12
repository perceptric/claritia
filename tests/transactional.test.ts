// Transactional sends (src/lib/emails/transactional.ts, docs/audienceful-gaps-plan.md G6): a {{field}} with no
// fallback must be in the call's data, or nothing is queued; data keys and values are checked; 10 a second each.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanData, sendTransactional, TxError, underRate } from "../src/lib/emails/transactional.ts";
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
    rpc: async (fn: string) => (calls.push(fn), { data: { id: "m1", status: "queued", repeat: false }, error: null }),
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
  assert.deepEqual(calls, []);
  const r = await sendTransactional(db, "ws-missing", { email: "receipt", to: "ana@example.com", data: { order: 1042 }, key: "k" });
  assert.equal(r.status, "queued");
  assert.deepEqual(calls, ["transactional_send"]);
});

test("an unknown email is a 404, and nothing is queued", async () => {
  const { db, calls } = fakeDb(null);
  await assert.rejects(sendTransactional(db, "ws-404", { email: "nope", to: "ana@example.com", data: {}, key: null }), (e: unknown) => e instanceof TxError && e.status === 404);
  assert.deepEqual(calls, []);
});

test("data: lowercase keys, text or numbers", () => {
  assert.deepEqual(cleanData({ order: 1042, paid: true, note: null }), { order: "1042", paid: "true" });
  assert.match(String(cleanData({ Order: "1" })), /lowercase/);
  assert.match(String(cleanData({ items: [1] })), /text or a number/);
  assert.match(String(cleanData("x")), /object/);
});

test("10 a second for each workspace", () => {
  const t = 1_000_000;
  for (let i = 0; i < 10; i++) assert.equal(underRate("ws-rate", t + i), true);
  assert.equal(underRate("ws-rate", t + 20), false);
  assert.equal(underRate("ws-other", t + 20), true);
  assert.equal(underRate("ws-rate", t + 1_001), true);
});
