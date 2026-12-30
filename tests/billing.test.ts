import assert from "node:assert/strict";
import { test } from "node:test";
import Stripe from "stripe";
import { changePlan, handleWebhook, linesFor, linesOf, OLD_PACKS, OLD_PLAN, OLD_SEAT, setPacks, startCheckout, subscriptionStart, syncSubscription, type Products } from "../src/lib/billing.ts";
import { allows, cents, cleanPacks, creditCost, fitPacks, freeUntil, hadPlan, monthlyTotal, packAdds, packCents, packMonthly, PACKS, PAID, planById, PLANS, TRIAL_DAYS } from "../src/lib/plans.ts";
import { fetchReceived, firstInbox, readRecipient } from "../src/lib/inbound.ts";


test("inbox addresses map to a project's inbox id", () => {
  assert.deepEqual(readRecipient("a1b2c3d4-signup-1f2e3d@inbox.tryclaritia.com", "inbox.tryclaritia.com"), { inboxId: "a1b2c3d4", address: "a1b2c3d4-signup-1f2e3d@inbox.tryclaritia.com" });
  assert.equal(readRecipient("Sam <A1B2C3D4-X@Inbox.TryClaritia.com>", "inbox.tryclaritia.com")?.inboxId, "a1b2c3d4");
  assert.equal(readRecipient("a1b2c3d4@evil.com", "inbox.tryclaritia.com"), null);
  assert.equal(readRecipient("nothex-x@inbox.tryclaritia.com", "inbox.tryclaritia.com"), null);
  assert.equal(firstInbox(["boss@acme.com", "a1b2c3d4-x-123456@inbox.tryclaritia.com"], "inbox.tryclaritia.com")?.address, "a1b2c3d4-x-123456@inbox.tryclaritia.com");
  assert.equal(firstInbox("boss@acme.com", "inbox.tryclaritia.com"), null);
});

test("received emails are fetched from Resend with our key", async () => {
  const calls: { url: string; auth: string | null }[] = [];
  const fake = (async (url: string, init?: RequestInit) => {
    calls.push({ url, auth: new Headers(init?.headers).get("authorization") });
    if (url.endsWith("/missing")) return new Response("{}", { status: 404 });
    return Response.json({ id: "em_1", from: "Acme <no-reply@acme.com>", to: ["a1b2c3d4-signup-abc123@inbox.tryclaritia.com"], subject: "Your code", text: null, html: "<p>Code 123456</p>" });
  }) as typeof fetch;
  const e = await fetchReceived("re_key", "em_1", fake);
  assert.equal(calls[0]!.url, "https://api.resend.com/emails/receiving/em_1");
  assert.equal(calls[0]!.auth, "Bearer re_key");
  assert.equal(e.text, "");
  assert.equal(e.html, "<p>Code 123456</p>");
  assert.deepEqual(e.to, ["a1b2c3d4-signup-abc123@inbox.tryclaritia.com"]);
  await assert.rejects(() => fetchReceived("re_key", "missing", fake), /404/);
});

// Plans ---------------------------------------------------------------------------------------------------------

test("the plan list matches docs/pricing.md", () => {
  assert.deepEqual(PLANS.map((p) => [p.id, p.monthly, p.yearly, p.submissions, p.aiCredits, p.sends, p.socials]), [
    ["free", 0, 0, 100, 100, 500, 1],
    ["trial", 0, 0, 250, 100, 1000, 3],
    ["growth", 59, 47, 2500, 2000, 10000, 5],
    ["pro", 199, 159, 10000, 7500, 50000, 15],
    ["scale", 499, 399, null, 20000, 200000, 50],
  ]);
  assert.equal(TRIAL_DAYS, 14);
  // Yearly is 20% off, rounded to whole dollars.
  for (const p of PLANS) assert.ok(Math.abs(p.yearly - p.monthly * 0.8) < 1, p.id);
  assert.equal(planById("free").id, "free");
  assert.equal(planById("starter").id, "growth", "old Starter is Growth");
  assert.equal(planById("team").id, "pro", "old Team is Pro");
  assert.equal(planById("business").id, "scale", "old Business is Scale");
  assert.equal(planById("nope").id, "trial");
});

test("totals: one flat price a workspace, every team member free", () => {
  const pro = planById("pro");
  assert.equal(monthlyTotal(pro, "month"), 199);
  assert.equal(monthlyTotal(pro, "year"), 159);
  assert.equal(monthlyTotal(planById("trial"), "month"), 0);
  assert.equal(cents(pro, "month"), 19900);
  assert.equal(cents(pro, "year"), 190800);
});

test("packs: sizes, prices on each plan, the most of each and clean input", () => {
  assert.deepEqual(PACKS.map((p) => [p.id, p.adds, p.monthly]), [["10k", 10000, { growth: 15, pro: 10, scale: 7 }], ["credits", 1000, { growth: 25, pro: 22, scale: 18 }]]);
  assert.equal(packAdds("10k", { "10k": 2, credits: 1 }), 20000);
  assert.equal(packAdds("credits", { "10k": 2, credits: 3 }), 3000);
  assert.equal(packMonthly("growth", { "10k": 2, credits: 1 }), 55);
  assert.equal(packCents(PACKS[0]!, "pro", "month"), 1000);
  assert.equal(packCents(PACKS[0]!, "pro", "year"), 12000, "a year of packs is 12 months, no discount");
  assert.deepEqual(cleanPacks({ "10k": "3", credits: -1, junk: 4 }), { "10k": 3 });
  assert.deepEqual(cleanPacks({ credits: 1e9 }), { credits: 500 });
  assert.deepEqual(cleanPacks(null), {});
  assert.deepEqual([fitPacks("growth", { "10k": 9, credits: 9 }), fitPacks("pro", { "10k": 9 })], [{ "10k": 3, credits: 9 }, { "10k": 5 }]);
});

test("on each plan and interval, every price a line can have means one thing", () => {
  for (const plan of PAID) for (const i of ["month", "year"] as const) {
    const plans = [cents(planById(plan), i), OLD_PLAN[plan][i], ...Object.values(OLD_SEAT).map((o) => o[i])];
    const [emails, credits] = PACKS.map((p) => packCents(p, plan, i)) as [number, number];
    const old = OLD_PACKS.map((p) => p.cents * (i === "year" ? 12 : 1));
    assert.ok(!old.includes(credits) && !plans.includes(credits) && !old.some((c) => plans.includes(c)), `${plan} ${i}`);
    // The one that's shared: an old Starter seat, told apart by which line came first (below).
    if (plans.includes(emails)) assert.deepEqual([plan, i, emails], ["growth", "month", OLD_SEAT.starter.month]);
    if (old.includes(emails)) assert.equal(old.indexOf(emails), 0, "an old 10,000 pack at today's price is the same pack");
  }
});

test("features sit on their plan and up", () => {
  assert.equal(allows("free", "form_payments"), false);
  assert.equal(allows("trial", "form_payments"), true, "the trial is Pro");
  assert.equal(allows("trial", "link_domain"), false, "but not Scale");
  assert.equal(allows("growth", "form_payments"), true);
  assert.equal(allows("growth", "routing"), false);
  assert.equal(allows("pro", "routing"), true);
  assert.equal(allows("team", "routing"), true, "old Team workspaces keep Pro's features");
  assert.equal(allows("scale", "link_domain"), true);
  assert.equal(allows("business", "link_domain"), true, "old Business is Scale");
  assert.equal(allows("pro", "link_domain"), false);
});

test("AI credits: a new form is about 10, a small change 1, unasked work nothing", () => {
  assert.equal(creditCost("form_new_brief") + creditCost("form_new_plan") + creditCost("form_new_build"), 10);
  assert.equal(creditCost("studio_chat"), 1);
  assert.equal(creditCost("brand_book"), 0);
  assert.equal(creditCost("template_match"), 0);
});

// Stripe --------------------------------------------------------------------------------------------------------

const PRODUCTS: Products = { "growth:plan": "prod_gp", "pro:plan": "prod_pp", "scale:plan": "prod_sp", "pack:10k": "prod_10", "pack:credits": "prod_cr" };

test("checkout: one plan line, and a line for each pack selected", () => {
  const one = linesFor(PRODUCTS, "pro", "month");
  assert.equal(one.length, 1);
  assert.deepEqual([one[0]!.price_data?.unit_amount, one[0]!.price_data?.product, one[0]!.price_data?.recurring?.interval, one[0]!.quantity], [19900, "prod_pp", "month", 1]);
  const packs = linesFor(PRODUCTS, "growth", "year", { "10k": 9, credits: 1 });
  assert.deepEqual(packs.map((l) => [l.price_data?.product, l.price_data?.unit_amount, l.quantity]), [["prod_gp", 56400, 1], ["prod_10", 18000, 3], ["prod_cr", 30000, 1]], "no more email packs than Growth takes");
});

const NOW = Date.parse("2026-12-28T12:00:00Z");
const HOUR = 3_600_000;
const inHours = (h: number) => new Date(NOW + h * HOUR).toISOString();

test("free days left in the trial stay free, at least 49 hours, and only for a first plan", () => {
  assert.equal(freeUntil(inHours(240), null, NOW)?.getTime(), NOW + 240 * HOUR, "10 days left");
  assert.equal(freeUntil(inHours(50), null, NOW)?.getTime(), NOW + 50 * HOUR);
  assert.equal(freeUntil(inHours(48), null, NOW)?.getTime(), NOW + 49 * HOUR, "too near for Stripe: never shorter than promised");
  assert.equal(freeUntil(inHours(0.1), null, NOW)?.getTime(), NOW + 49 * HOUR);
  assert.equal(freeUntil(inHours(0), null, NOW), null, "the trial is over: charged at once");
  assert.equal(freeUntil(inHours(-24), null, NOW), null);
  assert.equal(freeUntil(null, null, NOW), null);
  for (const s of ["active", "trialing", "past_due", "canceled", "unpaid"]) assert.equal(freeUntil(inHours(240), s, NOW), null, `${s}: no second trial`);
  assert.equal(hadPlan("incomplete_expired"), false, "a first payment that never went through isn't a plan");
  assert.ok(freeUntil(inHours(240), "incomplete", NOW));
});

test("checkout passes the free days to Stripe in seconds, and nothing when there are none", () => {
  const metadata = { workspace_id: "ws1", plan: "pro", interval: "year" };
  assert.deepEqual(subscriptionStart("ws1", "pro", "year", inHours(240), null, NOW), { metadata, trial_end: (NOW + 240 * HOUR) / 1000 });
  assert.deepEqual(subscriptionStart("ws1", "pro", "year", inHours(-1), null, NOW), { metadata });
  assert.deepEqual(subscriptionStart("ws1", "pro", "year", inHours(240), "canceled", NOW), { metadata });
  assert.deepEqual(subscriptionStart("ws1", "pro", "year", null, undefined, NOW), { metadata }, "on a plan already: no trial is read");
});

/** A stand-in for the admin Supabase client: workspace_billing, one row a workspace. Every workspace exists but "gone". */
function fakeAdmin(rows: Record<string, unknown>[] = []) {
  for (const r of rows) r.rev ??= 0;
  const from = (table: string) => {
    let patch: Record<string, unknown> | null = null;
    const where: [string, unknown][] = [];
    const hits = () => rows.filter((r) => where.every(([k, v]) => r[k] === v));
    const run = () => {
      const got = hits();
      if (patch) for (const r of got) Object.assign(r, patch);
      return { data: got.map((r) => ({ ...r })), error: null };
    };
    const q = {
      select: () => q,
      eq: (k: string, v: unknown) => (where.push([k, v]), q),
      update: (p: Record<string, unknown>) => ((patch = p), q),
      insert: async (row: Record<string, unknown>) => {
        if (rows.some((r) => r.workspace_id === row.workspace_id)) return { error: { code: "23505", message: "duplicate" } };
        rows.push({ rev: 0, plan: "trial", ...row });
        return { error: null };
      },
      maybeSingle: async () => (table === "workspaces" ? { data: where[0]![1] === "gone" ? null : { id: where[0]![1] }, error: null } : { data: run().data[0] ?? null, error: null }),
      then: (ok: (v: unknown) => unknown) => Promise.resolve(run()).then(ok),
    };
    return q;
  };
  return { rows, rpc: async () => ({ data: "2020-01-01T00:00:00Z", error: null }), from };
}
type Item = { id: string; created: number; quantity: number; price: { unit_amount: number; recurring: { interval: string; interval_count: number } }; current_period_start: number; current_period_end: number };
const item = (id: string, cents: number, quantity = 1, interval = "month", created = 1): Item => ({ id, created, quantity, price: { unit_amount: cents, recurring: { interval, interval_count: 1 } }, current_period_start: 1_760_000_000, current_period_end: 1_762_600_000 });
const sub = (status: string, items: Item[], metadata: Record<string, string> = {}) => ({ id: "sub_1", status, customer: "cus_1", metadata, items: { data: items } }) as unknown as Stripe.Subscription;
/** Copy `s` onto its workspace, as a webhook does. */
const apply = (admin: ReturnType<typeof fakeAdmin>, s: Stripe.Subscription) => syncSubscription(fakeStripe(s) as never, admin as never, s.id);

test("a subscription sets the plan, interval, packs and what it costs; canceling leaves no plan", async () => {
  const admin = fakeAdmin([{ workspace_id: "ws1", stripe_customer_id: "cus_1", plan: "trial" }]);
  await apply(admin, sub("active", [item("si_p", 19900), item("si_k", 1000, 2), item("si_c", 2200, 3)], { plan: "pro", interval: "month" }));
  assert.deepEqual([admin.rows[0]!.plan, admin.rows[0]!.billing_interval, admin.rows[0]!.extra_sends, admin.rows[0]!.extra_credits, admin.rows[0]!.packs], ["pro", "month", 20000, 3000, { "10k": 2, credits: 3 }]);
  assert.deepEqual([admin.rows[0]!.plan_cents, admin.rows[0]!.extras_cents], [19900, 8600]);
  assert.equal(admin.rows[0]!.period_end, new Date(1_762_600_000_000).toISOString());
  await apply(admin, sub("active", [item("si_p", 478800, 1, "year")], { plan: "scale", interval: "year" }));
  assert.deepEqual([admin.rows[0]!.plan, admin.rows[0]!.billing_interval, admin.rows[0]!.extra_sends, admin.rows[0]!.plan_cents], ["scale", "year", 0, 39900]);
  await apply(admin, sub("past_due", [item("si_p", 4900)], { plan: "growth" }));
  assert.equal(admin.rows[0]!.plan, "growth", "a missed payment keeps the plan while Stripe retries");
  await apply(admin, sub("canceled", [item("si_p", 4900), item("si_k", 1000)], { plan: "growth" }));
  assert.deepEqual([admin.rows[0]!.plan, admin.rows[0]!.extra_sends, admin.rows[0]!.stripe_subscription_id, admin.rows[0]!.plan_cents], ["trial", 0, null, null]);
});

test("a plan picked during the trial is the full plan while its free days last, then active, past due or gone", async () => {
  const admin = fakeAdmin([{ workspace_id: "ws1", stripe_customer_id: "cus_1", plan: "trial" }]);
  const step = async (status: string) => {
    await apply(admin, sub(status, [item("si_p", 14900)], { plan: "pro", interval: "month" }));
    return [admin.rows[0]!.plan, admin.rows[0]!.status, admin.rows[0]!.stripe_subscription_id];
  };
  assert.deepEqual(await step("trialing"), ["pro", "trialing", "sub_1"]);
  assert.deepEqual(await step("active"), ["pro", "active", "sub_1"]);
  assert.deepEqual(await step("past_due"), ["pro", "past_due", "sub_1"]);
  assert.deepEqual(await step("canceled"), ["trial", "canceled", null]);
  assert.equal(hadPlan(admin.rows[0]!.status as string), true, "buying again is charged at once");
});

test("an old per-seat subscription keeps its plan under the new name", async () => {
  const admin = fakeAdmin([{ workspace_id: "ws1", stripe_customer_id: "cus_1", plan: "trial" }]);
  await apply(admin, sub("active", [item("si_p", 3900, 5)], { plan: "pro", interval: "month" }));
  assert.equal(admin.rows[0]!.plan, "pro");
  await apply(admin, sub("active", [item("si_p", 14400, 3, "year")], { plan: "starter", interval: "year" }));
  assert.equal(admin.rows[0]!.plan, "growth", "old Starter yearly is Growth");
  await apply(admin, sub("active", [item("si_p", 7900)], { plan: "business", interval: "month" }));
  assert.equal(admin.rows[0]!.plan, "scale", "old Business is Scale");
  await apply(admin, sub("active", [item("si_p", 3900)], { plan: "team" }));
  assert.equal(admin.rows[0]!.plan, "pro", "an old Team subscription at Pro's price is Pro");
});

test("a plan only counts at its own price", async () => {
  const admin = fakeAdmin([{ workspace_id: "ws1", stripe_customer_id: "cus_1", plan: "trial" }]);
  await apply(admin, sub("active", [item("si_p", 4900)], { plan: "scale" }));
  assert.equal(admin.rows[0]!.plan, "trial", "Scale paid at the Growth price never counts");
  await apply(admin, sub("active", [item("si_p", 11900)], { plan: "pro", interval: "month" }));
  assert.equal(admin.rows[0]!.plan, "trial", "the yearly month's price billed monthly never counts");
  await apply(admin, sub("active", [item("si_k", 1000, 4)], { plan: "pro", interval: "month" }));
  assert.equal(admin.rows[0]!.plan, "trial", "packs alone are no plan");
  await apply(admin, sub("active", [item("si_p", 14900)], { plan: "trial" }));
  assert.equal(admin.rows[0]!.plan, "trial", "only paid plans come from Stripe");
  const none = await apply(fakeAdmin(), sub("active", [item("si_p", 14900)], { plan: "pro" }));
  assert.deepEqual(none, { ok: true, skipped: true }, "a subscription of something else sold on the same Stripe account: nothing to retry");
});

test("linesOf finds the plan line and the pack lines by price", () => {
  const s = sub("active", [item("si_other", 999), item("si_k", 1000, 2), item("si_h", 7000), item("si_c", 2200), item("si_p", 19900)]);
  const l = linesOf(s, "pro", "month");
  assert.equal(l.plan?.id, "si_p");
  assert.deepEqual(l.packs, { "10k": 12, credits: 1 }, "an old 100,000 pack is ten of today's");
  assert.deepEqual(l.packLines.map((i) => i.id), ["si_k", "si_h", "si_c"]);
  assert.equal(linesOf(s, "pro", "year").plan, undefined);
});

/** A stand-in for Stripe that records what changes. */
function fakeStripe(s: Stripe.Subscription) {
  const calls: [string, unknown][] = [];
  return {
    calls,
    subscriptions: {
      retrieve: async () => s,
      list: async function* () { if (s.status !== "canceled") yield s; },
      update: async (id: string, p: unknown) => (calls.push(["sub.update", p]), s),
    },
    products: {
      list: () => ({ async *[Symbol.asyncIterator]() { for (const [k, id] of Object.entries(PRODUCTS)) yield { id, metadata: { claritia_product: k } }; } }),
      create: async () => {
        throw new Error("products exist");
      },
    },
  };
}

test("a plan change swaps our lines for new ones, prorated, keeps packs and other lines", async () => {
  const admin = fakeAdmin([{ workspace_id: "ws1", plan: "growth", billing_interval: "month", stripe_subscription_id: "sub_1" }]);
  const stripe = fakeStripe(sub("active", [item("si_p", 4900), item("si_k", 1000, 2), item("si_tax", 123)], { plan: "growth", workspace_id: "ws1" }));
  await changePlan(stripe as never, admin as never, "ws1", "scale", "year");
  const [name, p] = stripe.calls[0] as [string, { items: Record<string, unknown>[]; proration_behavior: string; metadata: Record<string, string> }];
  assert.equal(name, "sub.update");
  assert.equal(p.proration_behavior, "create_prorations");
  assert.deepEqual(p.metadata, { plan: "scale", workspace_id: "ws1", interval: "year" });
  assert.deepEqual(p.items.slice(0, 2), [{ id: "si_p", deleted: true }, { id: "si_k", deleted: true }]);
  assert.equal(p.items.some((i) => i.id === "si_tax"), false, "a line that isn't ours stays");
  const added = p.items.slice(2) as { quantity: number; price_data: { unit_amount: number; product: string } }[];
  assert.deepEqual(added.map((i) => [i.price_data.product, i.price_data.unit_amount, i.quantity]), [["prod_sp", 478800, 1], ["prod_10", 8400, 2]]);
  await assert.rejects(() => changePlan(stripe as never, fakeAdmin([{ workspace_id: "ws1", plan: "trial" }]) as never, "ws1", "pro", "month"), /no paid plan/);
});

test("a change during the free days keeps their end", async () => {
  const admin = fakeAdmin([{ workspace_id: "ws1", plan: "growth", billing_interval: "month", stripe_subscription_id: "sub_1" }]);
  const end = 1_770_000_000;
  for (const [status, want] of [["trialing", end], ["active", undefined]] as const) {
    const stripe = fakeStripe({ ...sub(status, [item("si_p", 4900)], { plan: "growth", workspace_id: "ws1" }), trial_end: end } as Stripe.Subscription);
    await changePlan(stripe as never, admin as never, "ws1", "pro", "year");
    assert.equal((stripe.calls[0]![1] as { trial_end?: number }).trial_end, want, status);
  }
});

const added = (call: unknown) => (call as { items: { price_data?: { product: string; unit_amount: number }; quantity: number }[] }).items.filter((i) => i.price_data).map((i) => [i.price_data!.product, i.price_data!.unit_amount, i.quantity]);
const removed = (call: unknown) => (call as { items: { id?: string; deleted?: boolean }[] }).items.filter((i) => i.deleted).map((i) => i.id);

test("setting packs touches only the packs that change, on the plan and interval it has", async () => {
  const admin = fakeAdmin([{ workspace_id: "ws1", plan: "pro", billing_interval: "month", stripe_subscription_id: "sub_1" }]);
  const stripe = fakeStripe(sub("active", [item("si_p", 19900), item("si_k", 1000, 2)], { plan: "pro", workspace_id: "ws1", interval: "month" }));
  await setPacks(stripe as never, admin as never, "ws1", { "10k": 2, credits: 1 });
  assert.equal((stripe.calls[0]![1] as { metadata: Record<string, string> }).metadata.plan, "pro");
  assert.deepEqual([removed(stripe.calls[0]![1]), added(stripe.calls[0]![1])], [[], [["prod_cr", 2200, 1]]]);
  await setPacks(stripe as never, admin as never, "ws1", { "10k": 2 });
  assert.equal(stripe.calls.length, 1, "nothing changed: Stripe isn't asked");
});

test("a team that pays an old price keeps its plan and its price until it changes that very thing", async () => {
  // Every plan and interval at 225's prices, with an old 50,000 pack.
  for (const plan of PAID) for (const i of ["month", "year"] as const) {
    const old = sub("active", [item("si_p", OLD_PLAN[plan][i], 1, i), item("si_h", i === "year" ? 48000 : 4000, 1, i)], { plan, interval: i, workspace_id: "ws1" });
    const admin = fakeAdmin([{ workspace_id: "ws1", stripe_customer_id: "cus_1", plan, billing_interval: i, stripe_subscription_id: "sub_1" }]);
    await apply(admin, old);
    const r = admin.rows[0]!;
    assert.deepEqual([r.plan, r.extra_sends, r.packs, r.plan_cents, r.extras_cents], [plan, 50000, { "10k": 5 }, OLD_PLAN[plan][i] / (i === "year" ? 12 : 1), 4000], `${plan} ${i}`);
    // Adding AI credits leaves both old lines alone.
    const stripe = fakeStripe(old);
    await setPacks(stripe as never, admin as never, "ws1", { "10k": 5, credits: 2 });
    assert.deepEqual(removed(stripe.calls[0]![1]), []);
    assert.deepEqual(added(stripe.calls[0]![1]).map((x) => [x[0], x[2]]), [["prod_cr", 2]]);
    // One pack fewer than it has goes through, even on a plan that takes fewer now.
    await setPacks(stripe as never, admin as never, "ws1", { "10k": 4 });
    assert.deepEqual([removed(stripe.calls[1]![1]), added(stripe.calls[1]![1])[0]![2]], [["si_h"], 4]);
  }
  const growth = fakeStripe(sub("active", [item("si_p", 4900), item("si_h", 4000)], { plan: "growth", workspace_id: "ws1" }));
  const admin = fakeAdmin([{ workspace_id: "ws1", plan: "growth", billing_interval: "month", stripe_subscription_id: "sub_1" }]);
  await setPacks(growth as never, admin as never, "ws1", { "10k": 9 });
  assert.equal(growth.calls.length, 0, "Growth takes 3 now: it keeps the 5 it has, at their price, and gets no more");
  // Moving to another plan is today's price.
  await changePlan(growth as never, admin as never, "ws1", "pro", "month");
  assert.deepEqual([removed(growth.calls[0]![1]), added(growth.calls[0]![1])], [["si_p", "si_h"], [["prod_pp", 19900, 1], ["prod_10", 1000, 5]]]);
});

test("a per-seat team that adds packs keeps its seat price, even when the pack costs the same", async () => {
  const meta = { plan: "starter", workspace_id: "ws1", interval: "month" };
  const admin = fakeAdmin([{ workspace_id: "ws1", stripe_customer_id: "cus_1", plan: "growth", billing_interval: "month", stripe_subscription_id: "sub_1" }]);
  const stripe = fakeStripe(sub("active", [item("si_seat", 1500, 5)], meta));
  await setPacks(stripe as never, admin as never, "ws1", { "10k": 2 });
  const call = stripe.calls[0]![1] as { metadata: Record<string, string> };
  assert.deepEqual([removed(call), added(call), call.metadata.plan], [[], [["prod_10", 1500, 2]], "starter"], "the old id stays, or the seat line would stop counting");
  // Stripe hands the lines back in either order.
  const lines = [item("si_seat", 1500, 5, "month", 1), item("si_k", 1500, 2, "month", 9)];
  for (const l of [lines, [...lines].reverse()]) {
    await apply(admin, sub("active", l, meta));
    const r = admin.rows[0]!;
    assert.deepEqual([r.plan, r.plan_cents, r.extra_sends, r.extras_cents], ["growth", 7500, 20000, 3000]);
  }
});

test("the webhook trusts only events it can fetch back from Stripe", async () => {
  const events: Record<string, unknown> = {
    evt_real: { id: "evt_real", type: "customer.subscription.updated", data: { object: { id: "sub_1" } } },
    evt_soon: { id: "evt_soon", type: "invoice.upcoming", data: { object: { parent: { subscription_details: { subscription: "sub_1" } } } } },
  };
  const s = sub("active", [item("si_p", 4900), item("si_k", 1000)], { plan: "growth", workspace_id: "ws9", interval: "month" });
  const stripe = {
    ...fakeStripe(s),
    events: {
      retrieve: async (id: string) => {
        if (!events[id]) throw new Error("No such event");
        return events[id];
      },
    },
  };
  const admin = fakeAdmin([]);
  const ok = await handleWebhook(stripe as never, admin as never, JSON.stringify({ id: "evt_real", type: "customer.subscription.updated", data: { object: { plan: "scale" } } }));
  assert.equal(ok.ok, true);
  assert.equal(admin.rows[0]!.plan, "growth", "the posted body is ignored; Stripe's copy is used");
  admin.rows[0]!.extra_sends = 0;
  await handleWebhook(stripe as never, admin as never, JSON.stringify({ id: "evt_soon" }));
  assert.equal(admin.rows[0]!.extra_sends, 10000, "before a renewal the packs are read again");
  await assert.rejects(() => handleWebhook(stripe as never, admin as never, JSON.stringify({ id: "evt_fake" })));
  assert.equal((await handleWebhook(stripe as never, admin as never, "not json")).ok, false);
  assert.equal((await handleWebhook(stripe as never, admin as never, JSON.stringify({ id: "../x" }))).ok, false);
});

// Two subscriptions, two events, two checkouts at once ------------------------------------------------------------

/** Stripe with its own state: subscriptions by id, checkout sessions, and how long each read takes to answer. */
function liveStripe(subs: Record<string, Stripe.Subscription>, delays: number[] = []) {
  const sessions: { id: string; customer: string; mode: string; status: string; url: string }[] = [];
  let customers = 0;
  const later = <T>(v: T, ms = 0) => new Promise<T>((r) => setTimeout(() => r(v), ms));
  return {
    sessions,
    subscriptions: {
      retrieve: (id: string) => later(structuredClone(subs[id]!), delays.shift()),
      list: async function* (p: { customer: string }) { yield* structuredClone(Object.values(subs).filter((s) => s.customer === p.customer && s.status !== "canceled")); },
    },
    events: { retrieve: async (id: string) => ({ type: "customer.subscription.updated", data: { object: { id: id.replace("evt_", "sub_") } } }) },
    products: fakeStripe(null as never).products,
    customers: { create: () => later({ id: `cus_${++customers}` }, 5) },
    checkout: {
      sessions: {
        list: async function* (p: { customer: string; status: string }) { yield* sessions.filter((s) => s.customer === p.customer && s.status === p.status); },
        create: async (p: { customer: string; mode: string }) => {
          const s = { id: `cs_${sessions.length + 1}`, customer: p.customer, mode: p.mode, status: "open", url: `https://checkout.stripe.test/${sessions.length + 1}` };
          sessions.push(s);
          return later(s, 5);
        },
        expire: async (id: string) => {
          const s = sessions.find((x) => x.id === id)!;
          if (s.status !== "open") throw new Error("Only open sessions can be expired.");
          s.status = "expired";
        },
      },
    },
  };
}
const planned = (id: string, plan: string, amount: number, created: number, status = "active") => ({ ...sub(status, [item(`si_${id}`, amount)], { plan, interval: "month", workspace_id: "ws1" }), id, created }) as Stripe.Subscription;
const event = (stripe: unknown, admin: unknown, id: string) => handleWebhook(stripe as never, admin as never, JSON.stringify({ id }));

test("the end of an old subscription leaves the newer paid one", async () => {
  const subs = { sub_old: planned("sub_old", "growth", 5900, 1), sub_new: planned("sub_new", "scale", 49900, 2) };
  const admin = fakeAdmin();
  const stripe = liveStripe(subs);
  const on = () => [admin.rows[0]!.plan, admin.rows[0]!.stripe_subscription_id];
  await syncSubscription(stripe as never, admin as never, "sub_old");
  await syncSubscription(stripe as never, admin as never, "sub_new");
  assert.deepEqual(on(), ["scale", "sub_new"]);
  await syncSubscription(stripe as never, admin as never, "sub_old");
  assert.deepEqual(on(), ["scale", "sub_new"], "a late event of the old one changes nothing");
  subs.sub_old = { ...subs.sub_old, status: "canceled" };
  await syncSubscription(stripe as never, admin as never, "sub_old");
  assert.deepEqual(on(), ["scale", "sub_new"]);
  // The other way round: the one on the row ends, and one that still pays takes its place.
  subs.sub_old = { ...subs.sub_old, status: "active" };
  subs.sub_new = { ...subs.sub_new, status: "canceled" };
  await syncSubscription(stripe as never, admin as never, "sub_new");
  assert.deepEqual(on(), ["growth", "sub_old"]);
  subs.sub_old = { ...subs.sub_old, status: "canceled" };
  await syncSubscription(stripe as never, admin as never, "sub_old");
  assert.deepEqual(on(), ["trial", null]);
});

test("two events at once: the older reading of Stripe never lands last", async () => {
  const subs = { sub_1: planned("sub_1", "growth", 5900, 1) };
  const admin = fakeAdmin([{ workspace_id: "ws1", stripe_customer_id: "cus_1", plan: "growth", stripe_subscription_id: "sub_1" }]);
  // The first event's second read (the one it acts on) is asked for before the cancel and answers after it.
  const stripe = liveStripe(subs, [0, 60]);
  const slow = event(stripe, admin, "evt_1");
  await new Promise((r) => setTimeout(r, 20));
  subs.sub_1 = { ...subs.sub_1, status: "canceled" };
  await event(stripe, admin, "evt_1");
  await slow;
  assert.deepEqual([admin.rows[0]!.plan, admin.rows[0]!.status, admin.rows[0]!.stripe_subscription_id], ["trial", "canceled", null]);
});

test("a subscription whose workspace is gone is left alone, and not sent again", async () => {
  const admin = fakeAdmin();
  const s = { ...planned("sub_1", "growth", 5900, 1), metadata: { plan: "growth", workspace_id: "gone" } } as unknown as Stripe.Subscription;
  assert.deepEqual(await event(liveStripe({ sub_1: s }), admin, "evt_1"), { ok: true, skipped: true });
  assert.equal(admin.rows.length, 0);
});

test("one checkout is open at a time, and none for a workspace that pays already", async () => {
  const subs: Record<string, Stripe.Subscription> = {};
  const admin = fakeAdmin();
  const stripe = liveStripe(subs);
  const open = (plan: "growth" | "pro") => startCheckout(stripe as never, admin as never, { ws: "ws1", email: "o@acme.com", plan, interval: "month" });
  const urls = await Promise.all([open("growth"), open("pro")]);
  assert.ok(urls.every((u) => u?.url));
  const left = () => stripe.sessions.filter((s) => s.status === "open");
  assert.equal(left().length, 1, "two at once: one stays open");
  assert.equal(new Set(stripe.sessions.map((s) => s.customer)).size, 1, "on one Stripe customer");
  const last = await open("growth");
  assert.deepEqual(left().map((s) => s.url), [last!.url], "a new checkout closes the one before");
  // It's paid, and the webhook hasn't come yet.
  left()[0]!.status = "complete";
  subs.sub_1 = { ...planned("sub_1", "growth", 5900, 1), customer: stripe.sessions[0]!.customer };
  assert.equal(await open("pro"), null);
  assert.equal(left().length, 0);
  assert.equal(admin.rows[0]!.plan, "growth", "and its plan is on");
});

test("a checkout carries the affiliate who sent the workspace, with their code on a monthly plan only", async () => {
  const base = fakeAdmin();
  const admin = { ...base, from: (t: string) => (t === "workspace_referrals" ? { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { affiliate: "anna" }, error: null }) }) }) } : base.from(t)) };
  const stripe = liveStripe({});
  const asked: Record<string, unknown>[] = [];
  const create = stripe.checkout.sessions.create;
  stripe.checkout.sessions.create = (p) => (asked.push(p), create(p));
  const promotionCodes = { list: async () => ({ data: [{ id: "promo_1", active: true, metadata: { affiliate: "anna" } }] }) };
  const open = (interval: "month" | "year") => startCheckout({ ...stripe, promotionCodes } as never, admin as never, { ws: "ws1", plan: "growth", interval });
  await open("month");
  await open("year");
  assert.deepEqual(asked.map((p) => [p.discounts, p.allow_promotion_codes]), [[[{ promotion_code: "promo_1" }], undefined], [undefined, true]]);
  for (const p of asked) assert.equal((p.subscription_data as { metadata: Record<string, string> }).metadata.affiliate, "anna");
  assert.equal((asked[0]!.subscription_data as { metadata: Record<string, string> }).metadata.workspace_id, "ws1");
});
