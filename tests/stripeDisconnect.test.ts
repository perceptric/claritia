// Stripe › Disconnect (Apps; src/lib/pay/stripe.ts, payment_account_disconnect in 171_plan_locks.sql): one call
// forgets the account, tried again on a hiccup and safe to repeat; a checkout already open when the team disconnects
// still marks its fill paid, on the account it was opened on, and nothing else does.
import assert from "node:assert/strict";
import { test } from "node:test";
import { handleFormPayEvent } from "../src/lib/forms/pay.ts";
import type { Rpc } from "../src/lib/jobs.ts";
import { disconnectStripe } from "../src/lib/pay/stripe.ts";

const WS = "0192f3a1-0000-7000-8000-0000000000aa";
const now = () => Promise.resolve();

test("disconnect forgets the account; a second call is safe", async () => {
  const calls: Record<string, unknown>[] = [];
  const rpc: Rpc = async (fn, args) => {
    calls.push({ fn, ...args });
    return { data: null, error: null };
  };
  await disconnectStripe(rpc, WS);
  await disconnectStripe(rpc, WS);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0], { fn: "payment_account_disconnect", p_ws: WS });
});

test("flaky: a timeout and a dropped connection are tried again with growing waits, and the third try lands", async () => {
  const waits: number[] = [];
  let n = 0;
  const rpc: Rpc = async () => {
    n++;
    if (n === 1) return { data: null, error: { message: "canceling statement due to statement timeout" } };
    if (n === 2) throw new Error("fetch failed");
    return { data: null, error: null };
  };
  await disconnectStripe(rpc, WS, async (ms) => void waits.push(ms));
  assert.equal(n, 3);
  assert.deepEqual(waits, [250, 750]);
});

test("a refusal that isn't a hiccup isn't tried again, and one that stays down gives up after four tries", async () => {
  let n = 0;
  const denied: Rpc = async () => (n++, { data: null, error: { message: "permission denied for function payment_account_disconnect" } });
  await assert.rejects(disconnectStripe(denied, WS, now), /permission denied/);
  assert.equal(n, 1);
  let m = 0;
  const down: Rpc = async () => (m++, { data: null, error: { message: "503 Service Unavailable" } });
  await assert.rejects(disconnectStripe(down, WS, now), /503/);
  assert.equal(m, 4);
});

test("a form submission paid as the team disconnected is marked paid only for its own checkout", async () => {
  const sid = "0192f3a1-0000-7000-8000-0000000000bb";
  let payment: Record<string, unknown> = { status: "open", session: "cs_9", account: "acct_1" };
  const rpc: Rpc = async (fn, args) => {
    if (fn === "submission_payment") payment = { ...payment, ...(args.p_patch as object) };
    return { data: payment, error: null };
  };
  const ev = (account: string, session = "cs_9") => ({ type: "checkout.session.completed", account, data: { object: { id: session, payment_status: "paid", payment_intent: "pi_9", metadata: { submission_id: sid, workspace_id: WS } } } });
  const gone = async () => null;
  assert.equal(await handleFormPayEvent(rpc, ev("acct_2"), gone), "skipped");
  assert.equal(await handleFormPayEvent(rpc, ev("acct_1", "cs_other"), gone), "skipped");
  assert.equal(payment.status, "open");
  assert.equal(await handleFormPayEvent(rpc, ev("acct_1"), gone), "paid");
  assert.equal(payment.status, "paid");
});
