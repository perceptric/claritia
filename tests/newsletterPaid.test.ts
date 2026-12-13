import { test } from "node:test";
import assert from "node:assert/strict";
import { handlePaidEvent, invoiceValues, isPaidEvent, offered, paidMeta, subscriptionValues, type Plans } from "../src/lib/newsletters/paid.ts";
import { paidAlreadyPage, upgradePage } from "../src/lib/newsletters/postPage.ts";
import type { Rpc } from "../src/lib/jobs.ts";

// Paid newsletters (docs/newsletter-v3-plan.md, Paid): Stripe's subscription and invoice events move a reader to paid
// and back. A meeting's or a form's payment on the same account must never be read as a newsletter's, both shapes of
// Stripe's objects (old and new API versions) must read the same, and a database error must throw so Stripe retries.

const TOPIC = "1a2b3c4d-0000-4000-8000-000000000001";
const CONTACT = "1a2b3c4d-0000-4000-8000-000000000002";
const ACCOUNT = "acct_123";
const PERIOD_END = 1_767_225_600;
const PERIOD_END_ISO = "2026-01-01T00:00:00.000Z";
const PRICE_CENTS = 800;
const meta = paidMeta(TOPIC, CONTACT, "yearly");
const has = (html: string, text: string) => assert.ok(html.includes(text), `missing: ${text}`);
const lacks = (html: string, text: string) => assert.ok(!html.includes(text), `should not have: ${text}`);

const sub = (over: Record<string, unknown> = {}) => ({
  id: "sub_1",
  status: "active",
  customer: "cus_1",
  metadata: meta,
  items: { data: [{ current_period_end: PERIOD_END, price: { unit_amount: PRICE_CENTS } }] },
  ...over,
});

function fakeRpc(error: string | null = null) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const rpc = (async (fn: string, args: Record<string, unknown>) => {
    calls.push({ fn, args });
    return { data: null, error: error ? { message: error } : null };
  }) as unknown as Rpc;
  return { rpc, calls };
}

test("a subscription reads the period end from its item (new API) or from itself (old API)", () => {
  const fresh = subscriptionValues(sub());
  assert.equal(fresh?.current_period_end, PERIOD_END_ISO);
  assert.equal(fresh?.plan, "yearly");
  assert.equal(fresh?.amount_cents, PRICE_CENTS);
  const old = subscriptionValues(sub({ items: { data: [{ price: { unit_amount: PRICE_CENTS } }] }, current_period_end: PERIOD_END, customer: { id: "cus_1" } }));
  assert.equal(old?.current_period_end, PERIOD_END_ISO);
  assert.equal(old?.stripe_customer, "cus_1");
});

test("a subscription without the newsletter's metadata is skipped", () => {
  assert.equal(subscriptionValues(sub({ metadata: { kind: "meeting", topic_id: TOPIC, contact_id: CONTACT } })), null);
  assert.equal(subscriptionValues(sub({ metadata: { kind: "newsletter", topic_id: TOPIC } })), null);
  assert.equal(subscriptionValues(sub({ metadata: null })), null);
});

test("an unknown plan falls back to monthly", () => {
  assert.equal(subscriptionValues(sub({ metadata: { ...meta, plan: "lifetime" } }))?.plan, "monthly");
});

test("an invoice finds the metadata on its parent (new API) or on subscription_details (old API)", () => {
  const base = { id: "in_1", amount_paid: PRICE_CENTS, currency: "usd", created: PERIOD_END };
  assert.equal(invoiceValues({ ...base, parent: { subscription_details: { metadata: meta } } })?.contact_id, CONTACT);
  assert.equal(invoiceValues({ ...base, subscription_details: { metadata: meta } })?.topic_id, TOPIC);
  assert.equal(invoiceValues({ ...base, amount_paid: 0, subscription_details: { metadata: meta } }), null, "a free invoice counts nothing");
  assert.equal(invoiceValues(base), null);
});

test("isPaidEvent only takes a newsletter's subscription and invoice events", () => {
  assert.ok(isPaidEvent({ type: "customer.subscription.updated", data: { object: sub() } }));
  assert.ok(isPaidEvent({ type: "invoice.paid", data: { object: { id: "in_1", amount_paid: 0, currency: "usd", created: 1, parent: { subscription_details: { metadata: meta } } } } }));
  assert.ok(!isPaidEvent({ type: "customer.subscription.updated", data: { object: sub({ metadata: {} }) } }), "a subscription of another kind goes to meetings");
  assert.ok(!isPaidEvent({ type: "checkout.session.completed", data: { object: { metadata: meta } } }), "checkout events stay with meetings");
});

test("handlePaidEvent calls paid_apply for subscriptions and paid_event_add for invoices", async () => {
  const { rpc, calls } = fakeRpc();
  assert.equal(await handlePaidEvent(rpc, ACCOUNT, { type: "customer.subscription.deleted", data: { object: sub({ status: "canceled", canceled_at: PERIOD_END }) } }), "applied");
  assert.equal(await handlePaidEvent(rpc, ACCOUNT, { type: "invoice.paid", data: { object: { id: "in_1", amount_paid: PRICE_CENTS, currency: "usd", created: PERIOD_END, metadata: meta } } }), "counted");
  assert.equal(await handlePaidEvent(rpc, ACCOUNT, { type: "invoice.paid", data: { object: { id: "in_2", amount_paid: PRICE_CENTS, currency: "usd", created: PERIOD_END } } }), "skipped");
  assert.equal(await handlePaidEvent(rpc, ACCOUNT, { type: "charge.refunded", data: { object: {} } }), "skipped");
  assert.deepEqual(
    calls.map((c) => c.fn),
    ["paid_apply", "paid_event_add"],
  );
  assert.equal(calls[0]?.args.p_account, ACCOUNT);
  assert.equal((calls[0]?.args.p_values as Record<string, unknown>).status, "canceled");
});

test("a database error throws so Stripe sends the event again", async () => {
  const { rpc } = fakeRpc("connection reset");
  await assert.rejects(handlePaidEvent(rpc, ACCOUNT, { type: "customer.subscription.created", data: { object: sub() } }), { message: "connection reset" });
});

test("only plans with a price are offered, and none while paid is off", () => {
  const plans: Plans = { paid_on: true, currency: "usd", monthly_cents: PRICE_CENTS, yearly_cents: null, founding_cents: 0, stripe_product: null, stripe_monthly: null, stripe_yearly: null, stripe_founding: null };
  assert.deepEqual(offered(plans), ["monthly"]);
  assert.deepEqual(offered({ ...plans, paid_on: false }), []);
  assert.deepEqual(offered(null), []);
});

const PUB = { slug: "field", name: "Field <Notes>", description: null, logo_url: null };
const PLANS = [{ plan: "monthly", label: "Monthly", price: "$8", every: "month" }];

test("the upgrade page asks for an email only when nobody is signed in, and escapes the name", () => {
  const visitor = upgradePage("https://app.example.com", PUB, { plans: PLANS, key: "k1", next: "/n/field", askEmail: true });
  has(visitor, 'name="email"');
  has(visitor, 'value="monthly"');
  has(visitor, "Field &lt;Notes&gt;");
  lacks(visitor, "Field <Notes>");
  const reader = upgradePage("https://app.example.com", PUB, { plans: PLANS, key: "k1", next: "/n/field", askEmail: false });
  lacks(reader, 'name="email"');
});

test("a paying reader sees Manage only when the billing portal can open", () => {
  has(paidAlreadyPage("https://app.example.com", PUB, { key: "k1", next: "/n/field", canManage: true }), 'name="manage"');
  lacks(paidAlreadyPage("https://app.example.com", PUB, { key: "k1", next: "/n/field", canManage: false }), 'name="manage"');
});
