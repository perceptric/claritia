// Next step 12 of docs/integrations-plan.md: PayPal and Square for form payments. Every tool is a fake here. The
// flaky cases: a capture that times out (read back before it counts), a webhook with a bad signature (refused), and
// a page that says it paid (only the provider's own answer counts).
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { checkForm, emptyForm, type Field, type Form } from "../src/lib/forms/schema.ts";
import type { Rpc } from "../src/lib/jobs.ts";
import { matches, readReturn, returnUrl, settleForm, startFormPay } from "../src/lib/pay/flow.ts";
import { fromDecimal, paypalClient, paypalOrderOf, paypalVerify, squareClient, squareOrderOf, squareSignatureOk, toDecimal, type PayClient, type PayState } from "../src/lib/pay/providers.ts";

const SECRET = "test-secret-key-0123456789abcdef0123456789";
const BASE = "https://app.tryclaritia.com";
const SID = "0192f3a1-0000-7000-8000-00000000aaaa";
const MID = "0192f3a1-0000-7000-8000-00000000bbbb";

type Call = { url: string; method: string; body: string; headers: Headers };
/** A fake network: each answer in turn (a Response, a function of the call, or an Error to throw). */
function net(answers: (Response | Error | ((c: Call) => Response))[]) {
  const calls: Call[] = [];
  const list = [...answers];
  const fetcher = (async (url: string, init: RequestInit = {}) => {
    const c = { url: String(url), method: init.method ?? "GET", body: String(init.body ?? ""), headers: new Headers(init.headers) };
    calls.push(c);
    const a = list.shift();
    if (!a) throw new Error(`no answer left for ${c.method} ${c.url}`);
    if (a instanceof Error) throw a;
    return typeof a === "function" ? a(c) : a;
  }) as typeof fetch;
  return { calls, fetcher };
}
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });

// PayPal and Square ----------------------------------------------------------------------------------------------

const PAYPAL = { client_id: "pp-id", client_secret: "pp-secret", mode: "sandbox" };
const ppToken = () => json({ access_token: "pp-token", expires_in: 32400 });
const ppOrder = (o: { status: string; ref?: string; value?: string; captured?: boolean }) => ({
  id: "ORDER1",
  status: o.status,
  purchase_units: [
    {
      custom_id: o.ref ?? `f:${SID}`,
      amount: { currency_code: "USD", value: o.value ?? "37.50" },
      ...(o.captured ? { payments: { captures: [{ id: "CAP1", status: "COMPLETED", amount: { currency_code: "USD", value: o.value ?? "37.50" } }] } } : {}),
    },
  ],
  links: [{ rel: "payer-action", href: "https://www.sandbox.paypal.com/checkoutnow?token=ORDER1" }],
});

test("amounts: the server's cents as each tool's decimal, and back", () => {
  assert.equal(toDecimal(3750, "usd"), "37.50");
  assert.equal(toDecimal(5000, "jpy"), "5000");
  assert.equal(fromDecimal("37.50", "USD"), 3750);
  assert.equal(fromDecimal("5000", "JPY"), 5000);
});

test("PayPal: an order for the server's amount with return and cancel addresses and a request id", async () => {
  const n = net([ppToken(), json(ppOrder({ status: "PAYER_ACTION_REQUIRED" }), 201)]);
  const c = paypalClient({ ...PAYPAL, client_id: "pp-id-1" }, { fetcher: n.fetcher });
  const made = await c.create({ ref: { kind: "form", id: SID }, name: "Workshop", amount: 3750, currency: "usd", email: null, successUrl: `${BASE}/ok`, cancelUrl: `${BASE}/no` });
  assert.deepEqual(made, { id: "ORDER1", url: "https://www.sandbox.paypal.com/checkoutnow?token=ORDER1" });
  assert.equal(n.calls[0]!.url, "https://api-m.sandbox.paypal.com/v1/oauth2/token");
  const o = n.calls[1]!;
  assert.equal(o.url, "https://api-m.sandbox.paypal.com/v2/checkout/orders");
  assert.equal(o.headers.get("authorization"), "Bearer pp-token");
  assert.equal(o.headers.get("paypal-request-id"), `order-f:${SID}`);
  const body = JSON.parse(o.body);
  assert.equal(body.intent, "CAPTURE");
  assert.deepEqual(body.purchase_units[0].amount, { currency_code: "USD", value: "37.50" });
  assert.equal(body.payment_source.paypal.experience_context.return_url, `${BASE}/ok`);
  assert.equal(body.payment_source.paypal.experience_context.cancel_url, `${BASE}/no`);
});

test("flaky PayPal: a capture that times out is read back with GET before it counts", async () => {
  const timeout = Object.assign(new Error("timed out"), { name: "TimeoutError" });
  const n = net([ppToken(), timeout, json(ppOrder({ status: "COMPLETED", captured: true }))]);
  const s = await paypalClient({ ...PAYPAL, client_id: "pp-id-2" }, { fetcher: n.fetcher }).settle("ORDER1");
  assert.equal(n.calls[1]!.url, "https://api-m.sandbox.paypal.com/v2/checkout/orders/ORDER1/capture");
  assert.equal(n.calls[1]!.headers.get("paypal-request-id"), "capture-ORDER1");
  assert.equal(n.calls[2]!.method, "GET");
  assert.equal(n.calls[2]!.url, "https://api-m.sandbox.paypal.com/v2/checkout/orders/ORDER1");
  assert.deepEqual(s, { paid: true, state: "COMPLETED", amount: 3750, currency: "usd", ref: { kind: "form", id: SID }, capture: "CAP1" });
  // Timed out and never captured: still open, never paid.
  const open = net([ppToken(), timeout, json(ppOrder({ status: "APPROVED" }))]);
  assert.equal((await paypalClient({ ...PAYPAL, client_id: "pp-id-3" }, { fetcher: open.fetcher }).settle("ORDER1")).paid, false);
});

test("PayPal webhook: a bad signature is refused, and without the webhook's id nothing is believed", async () => {
  const headers = new Headers({ "paypal-transmission-id": "t1", "paypal-transmission-sig": "sig", "paypal-transmission-time": "now", "paypal-auth-algo": "SHA256withRSA", "paypal-cert-url": "https://api.paypal.com/cert" });
  const event = { event_type: "PAYMENT.CAPTURE.COMPLETED", resource: { supplementary_data: { related_ids: { order_id: "ORDER1" } } } };
  const bad = net([ppToken(), json({ verification_status: "FAILURE" })]);
  assert.equal(await paypalVerify({ ...PAYPAL, webhook_id: "WH1" }, headers, event, { fetcher: bad.fetcher }), false);
  assert.equal(JSON.parse(bad.calls[1]!.body).webhook_id, "WH1");
  const good = net([ppToken(), json({ verification_status: "SUCCESS" })]);
  assert.equal(await paypalVerify({ ...PAYPAL, webhook_id: "WH1" }, headers, event, { fetcher: good.fetcher }), true);
  assert.equal(await paypalVerify(PAYPAL, headers, event, { fetcher: net([]).fetcher }), false, "no webhook id: refused without a call");
  assert.equal(await paypalVerify({ ...PAYPAL, webhook_id: "WH1" }, new Headers(), event, { fetcher: net([]).fetcher }), false, "no signature: refused");
  assert.equal(paypalOrderOf(event), "ORDER1");
  assert.equal(paypalOrderOf({ event_type: "CHECKOUT.ORDER.APPROVED", resource: { id: "ORDER2" } }), "ORDER2");
  assert.equal(paypalOrderOf({ event_type: "BILLING.PLAN.CREATED", resource: { id: "X" } }), null);
});

const SQUARE = { access_token: "sq-token", location_id: "LOC1", env: "sandbox" };

test("Square: a payment link for the server's amount; its order is what's checked back", async () => {
  const n = net([json({ payment_link: { id: "PL1", url: "https://square.link/u/abc", order_id: "SQO1" } })]);
  const made = await squareClient(SQUARE, { fetcher: n.fetcher }).create({ ref: { kind: "meeting", id: MID }, name: "Consult", amount: 9900, currency: "usd", email: "dana@acme.com", successUrl: `${BASE}/ok`, cancelUrl: `${BASE}/no` });
  assert.deepEqual(made, { id: "SQO1", url: "https://square.link/u/abc" });
  const c = n.calls[0]!;
  assert.equal(c.url, "https://connect.squareupsandbox.com/v2/online-checkout/payment-links");
  assert.equal(c.headers.get("authorization"), "Bearer sq-token");
  assert.ok(c.headers.get("square-version"));
  const body = JSON.parse(c.body);
  assert.equal(body.idempotency_key, `link-m:${MID}`);
  assert.deepEqual(body.order.line_items[0].base_price_money, { amount: 9900, currency: "USD" });
  assert.equal(body.order.reference_id, `m:${MID}`);
  assert.equal(body.checkout_options.redirect_url, `${BASE}/ok`);
});

test("Square: paid only when the order is settled and its payment is COMPLETED", async () => {
  const order = (due: number) => json({ order: { id: "SQO1", state: "OPEN", reference_id: `m:${MID}`, total_money: { amount: 9900, currency: "USD" }, net_amount_due_money: { amount: due }, tenders: [{ id: "T1", payment_id: "PAY1" }] } });
  const paid = net([order(0), json({ payment: { id: "PAY1", status: "COMPLETED" } })]);
  assert.deepEqual(await squareClient(SQUARE, { fetcher: paid.fetcher }).status("SQO1"), { paid: true, state: "COMPLETED", amount: 9900, currency: "usd", ref: { kind: "meeting", id: MID }, capture: "PAY1" });
  const pending = net([order(0), json({ payment: { id: "PAY1", status: "APPROVED" } })]);
  assert.equal((await squareClient(SQUARE, { fetcher: pending.fetcher }).status("SQO1")).paid, false);
  const none = net([json({ order: { id: "SQO1", state: "OPEN", reference_id: `m:${MID}`, total_money: { amount: 9900, currency: "USD" }, net_amount_due_money: { amount: 9900 } } })]);
  assert.equal((await squareClient(SQUARE, { fetcher: none.fetcher }).status("SQO1")).paid, false);
});

test("Square webhook: the signature over the address and body must match the signature key", () => {
  const url = `${BASE}/api/pay/square?w=ws1`;
  const body = JSON.stringify({ type: "payment.updated", data: { object: { payment: { order_id: "SQO1" } } } });
  const sig = createHmac("sha256", "sig-key").update(url + body).digest("base64");
  assert.equal(squareSignatureOk("sig-key", url, body, sig), true);
  assert.equal(squareSignatureOk("sig-key", url, body.replace("SQO1", "SQO2"), sig), false, "a changed body");
  assert.equal(squareSignatureOk("other-key", url, body, sig), false, "the wrong key");
  assert.equal(squareSignatureOk("sig-key", url, body, null), false, "no signature");
  assert.equal(squareSignatureOk("sig-key", url, body, "short"), false);
  assert.equal(squareOrderOf(JSON.parse(body)), "SQO1");
  assert.equal(squareOrderOf({ type: "refund.updated" }), null);
});

// The flow: the server's amount, a signed return, and the provider's word before anything counts.

test("the return address is signed: a changed one is refused", () => {
  const u = returnUrl(BASE, { ref: { kind: "form", id: SID }, provider: "paypal", ws: "ws1", to: `${BASE}/f/x`, paid: true }, SECRET);
  const s = new URL(u).searchParams.get("s")!;
  assert.deepEqual(readReturn(s, SECRET), { ref: { kind: "form", id: SID }, provider: "paypal", ws: "ws1", to: `${BASE}/f/x`, paid: true });
  const [body, sig] = s.split(".");
  const evil = Buffer.from(JSON.stringify({ ref: { kind: "form", id: SID }, provider: "paypal", ws: "ws1", to: "https://evil.example", paid: true })).toString("base64url");
  assert.equal(readReturn(`${evil}.${sig}`, SECRET), null);
  assert.equal(readReturn(`${body}.${sig}x`, SECRET), null);
  assert.equal(readReturn(s, "another-secret-key-0123456789abcdef0123"), null);
  assert.equal(readReturn(null, SECRET), null);
});

const EMAIL: Field = { id: "e", key: "email", type: "email", label: "Email", required: true };
const QTY: Field = { id: "qty", key: "q.qty", type: "number", label: "How many?", required: true };
const TOTAL: Field = { id: "tot", key: "q.tot", type: "calc", label: "Total", required: false, calc: { formula: "{qty} * 12.5" } };
const PAY: Field = { id: "pay", key: "c.pay", type: "payment", label: "Total", required: false, pay: { field: "tot", currency: "USD", provider: "paypal" } };
const FORM = (() => {
  const r = checkForm({ ...emptyForm(), steps: [{ id: "s1", fields: [EMAIL, QTY, TOTAL, PAY] }] });
  if ("errors" in r) throw new Error(r.errors.join(" "));
  return r.form as Form;
})();

/** A fake database holding one fill's payment as submission_payment does (a merge patch that returns the row). */
function formDb() {
  let pay: Record<string, unknown> | null = null;
  const rpc: Rpc = async (fn, args) => {
    if (fn === "submission_payment") {
      const patch = args.p_patch as Record<string, unknown>;
      if (Object.keys(patch).length) pay = { ...(pay ?? {}), ...patch };
      return { data: pay, error: null };
    }
    return { data: null, error: null };
  };
  return { rpc, pay: () => pay };
}
const fake = (provider: "paypal" | "square", states: PayState[], made: { amount?: number }[] = []): PayClient => ({
  provider,
  async create(p) {
    made.push({ amount: p.amount });
    return { id: "ORDER1", url: "https://pay.example/ORDER1" };
  },
  async settle() {
    return states.shift()!;
  },
  async status() {
    return states.shift()!;
  },
  async refund() {
    return "REF1";
  },
});
const state = (o: Partial<PayState>): PayState => ({ paid: true, state: "COMPLETED", amount: 3750, currency: "usd", ref: { kind: "form", id: SID }, capture: "CAP1", ...o });

test("forms: the amount is the server's own math, whatever the page sent", async () => {
  const db = formDb();
  const made: { amount?: number }[] = [];
  const r = await startFormPay(db.rpc, fake("paypal", [], made), { form: FORM, formName: "Workshop", workspaceId: "ws1", submissionId: SID, answers: { qty: "3", tot: "0.01", pay: 1 }, email: null, hosted: `${BASE}/f/x`, base: BASE, secret: SECRET });
  assert.deepEqual(r, { url: "https://pay.example/ORDER1" });
  assert.deepEqual(made, [{ amount: 3750 }]);
  assert.equal(db.pay()?.amount, 3750);
  assert.equal(db.pay()?.status, "open");
});

test("forms: the page saying it paid isn't enough; only the provider's match counts", async () => {
  const db = formDb();
  await startFormPay(db.rpc, fake("paypal", []), { form: FORM, formName: "W", workspaceId: "ws1", submissionId: SID, answers: { qty: "3" }, email: null, hosted: `${BASE}/f/x`, base: BASE, secret: SECRET });
  // Back on the page, but PayPal holds it unpaid.
  assert.equal(await settleForm(db.rpc, fake("paypal", [state({ paid: false, state: "APPROVED", capture: null })]), SID), "open");
  assert.equal(db.pay()?.status, "open");
  // Paid, but for less than the server asked: not paid.
  assert.equal(await settleForm(db.rpc, fake("paypal", [state({ amount: 1 })]), SID), "mismatch");
  assert.equal(db.pay()?.status, "failed");
  // Another provider's webhook for this fill: nothing changes.
  const db2 = formDb();
  await startFormPay(db2.rpc, fake("paypal", []), { form: FORM, formName: "W", workspaceId: "ws1", submissionId: SID, answers: { qty: "3" }, email: null, hosted: `${BASE}/f/x`, base: BASE, secret: SECRET });
  assert.equal(await settleForm(db2.rpc, fake("square", [state({})]), SID), "none");
  // The guest never came back: the webhook reads it back, and it's paid once.
  assert.equal(await settleForm(db2.rpc, fake("paypal", [state({})]), SID), "paid");
  assert.equal(db2.pay()?.status, "paid");
  assert.equal(db2.pay()?.capture, "CAP1");
  assert.equal(await settleForm(db2.rpc, fake("paypal", []), SID), "paid", "a paid fill isn't read again");
});

test("matches: the same reference, amount and currency", () => {
  const ref = { kind: "form" as const, id: SID };
  assert.equal(matches(state({}), ref, 3750, "USD"), true);
  assert.equal(matches(state({ currency: "eur" }), ref, 3750, "usd"), false);
  assert.equal(matches(state({ ref: { kind: "meeting", id: SID } }), ref, 3750, "usd"), false);
  assert.equal(matches(state({ ref: null }), ref, 3750, "usd"), false);
});

/** A fake database with one paid meeting type's held meeting. */
