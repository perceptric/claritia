import "server-only";
import Stripe from "stripe";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cents, fitPacks, freeUntil, isInterval, isPaidPlan, normPlan, packAdds, packCents, PACKS, planById, type Interval, type PackId, type Packs, type PaidId as Paid, type PlanId } from "./plans.ts";
import { APP_URL } from "./site.ts";
import { UserError, dbError } from "./errors.ts";
import { refOf, withRefCode } from "./referral.ts";

// Billing needs one setting: STRIPE_SECRET_KEY. Prices come from src/lib/plans.ts (docs/pricing.md), and the app makes
// its own products, webhook and billing page in Stripe the first time they're needed.
//
// A subscription has one plan line (quantity 1, the plan's flat price) and a line for each kind of pack bought (more
// emails, more AI credits), with a quantity of how many. Lines are priced from plans.ts on the way in, so there are no price ids to copy. The plan and
// interval live in the subscription's metadata (only this server sets it), and a line only counts when its price
// matches: the plan line by the plan's price, a pack line by a pack's price on that plan.
//
// No one paying ever loses their plan or their price to a new price list. The prices of 225 (OLD_PLAN, OLD_PACKS) and the
// per-seat ones before it (OLD_SEAT) still read as today's plan, and a line is only swapped for one at today's price
// when the owner changes that very thing: the plan or its interval, or how many of a pack.

type Admin = Pick<SupabaseClient, "from" | "rpc">;

const EVENTS: Stripe.WebhookEndpointCreateParams.EnabledEvent[] = [
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "invoice.upcoming",
];
const PAYING = new Set(["active", "trialing", "past_due"]);

export const appBase = () => process.env.APP_URL?.trim().replace(/\/+$/, "") || APP_URL;

/** Stripe, when STRIPE_SECRET_KEY is set. */
export function stripeClient() {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  return key ? new Stripe(key) : null;
}

export { isPaidPlan };

// Products ------------------------------------------------------------------------------------------------------

/** Each plan's product in Stripe and each pack's. */
export type Products = Record<`${Paid}:plan`, string> & Record<`pack:${PackId}`, string>;
const PAID_IDS: Paid[] = ["growth", "pro", "scale"];

/** The per-seat prices in cents before package pricing, by old plan id and interval, so a seat line still reads. */
export const OLD_SEAT: Record<"starter" | "pro" | "business", Record<Interval, number>> = {
  starter: { month: 1500, year: 14400 },
  pro: { month: 3900, year: 37200 },
  business: { month: 7900, year: 75600 },
};

/** The flat prices in cents from December 19 to 29, 2026 (225), for a billing period. */
export const OLD_PLAN: Record<Paid, Record<Interval, number>> = {
  growth: { month: 4900, year: 46800 },
  pro: { month: 14900, year: 142800 },
  scale: { month: 39900, year: 382800 },
};
/** The email packs of 225, the same on every plan: cents a month, and how many of today's 10,000 each one is. */
export const OLD_PACKS: { cents: number; of: number }[] = [
  { cents: 1000, of: 1 },
  { cents: 4000, of: 5 },
  { cents: 7000, of: 10 },
];

/** Claritia's products in Stripe. Made once, found by metadata. */
let productsReady: Promise<Products> | null = null;
export function ensureProducts(stripe: Stripe): Promise<Products> {
  productsReady ??= (async () => {
    const found: Record<string, string> = {};
    for await (const p of stripe.products.list({ active: true, limit: 100 })) {
      const key = p.metadata?.claritia_product;
      if (key && !found[key]) found[key] = p.id;
    }
    const want: { key: string; name: string }[] = [
      ...PAID_IDS.map((id) => ({ key: `${id}:plan`, name: `Claritia ${planById(id).name}` })),
      ...PACKS.map((p) => ({ key: `pack:${p.id}`, name: `Claritia pack, ${p.adds.toLocaleString("en-US")} ${p.what} a month` })),
    ];
    for (const w of want) {
      if (found[w.key]) continue;
      found[w.key] = (await stripe.products.create({ name: w.name, metadata: { claritia_product: w.key } }, { idempotencyKey: `claritia-product-${w.key}` })).id;
    }
    return found as Products;
  })().catch((e) => {
    productsReady = null;
    throw e;
  });
  return productsReady;
}

const planPrice = (products: Products, plan: Paid, interval: Interval) => ({ currency: "usd", product: products[`${plan}:plan`], unit_amount: cents(planById(plan), interval), recurring: { interval } });
const packPrice = (products: Products, pack: PackId, plan: Paid, interval: Interval) => ({ currency: "usd", product: products[`pack:${pack}`], unit_amount: packCents(PACKS.find((p) => p.id === pack)!, plan, interval), recurring: { interval } });

/** The checkout lines for a plan, an interval and the packs picked, up to what the plan takes. */
export function linesFor(products: Products, plan: Paid, interval: Interval, packs: Packs = {}): Stripe.Checkout.SessionCreateParams.LineItem[] {
  return [{ quantity: 1, price_data: planPrice(products, plan, interval) }, ...packLinesFor(products, plan, interval, fitPacks(plan, packs))];
}

const packLinesFor = (products: Products, plan: Paid, interval: Interval, packs: Packs) =>
  PACKS.filter((p) => (packs[p.id] ?? 0) > 0).map((p) => ({ quantity: packs[p.id]!, price_data: packPrice(products, p.id, plan, interval) }));

/** What a new subscription starts with: its workspace, plan and interval, and the free days left in the trial. */
export function subscriptionStart(ws: string, plan: Paid, interval: Interval, trialEnd: string | null, status: string | null | undefined, now = Date.now()): Stripe.Checkout.SessionCreateParams.SubscriptionData {
  const free = freeUntil(trialEnd, status, now);
  return { metadata: { workspace_id: ws, plan, interval }, ...(free ? { trial_end: Math.floor(free.getTime() / 1000) } : {}) };
}

/**
 * A subscription's plan line and pack lines, matched by price, today's or an old one. `asked` is the plan id in its
 * metadata, old ids included: an old seat line reads as its new plan. `packs` counts old email packs in 10,000s.
 */
export function linesOf(sub: Stripe.Subscription, asked: string, interval: Interval) {
  const right = (i: Stripe.SubscriptionItem) => i.price.recurring?.interval === interval && (i.price.recurring?.interval_count ?? 1) === 1;
  const items = sub.items.data.filter(right);
  const plan = normPlan(asked);
  const old = OLD_SEAT[(asked === "team" ? "pro" : asked) as keyof typeof OLD_SEAT]?.[interval]; // old Team was billed as Pro
  const packs: Packs = {};
  const packLines: { id: string; pack: PackId; item: Stripe.SubscriptionItem }[] = [];
  if (!isPaidPlan(plan)) return { plan: undefined, packs, packLines };
  // The oldest one: Growth's email pack costs what the first per-seat plan did, and the plan always came first.
  const line = [...items].sort((a, b) => a.created - b.created).find((i) => i.price.unit_amount !== null && [cents(planById(plan), interval), OLD_PLAN[plan][interval], old].includes(i.price.unit_amount));
  for (const i of items) {
    if (i === line) continue;
    const now = PACKS.find((x) => i.price.unit_amount === packCents(x, plan, interval));
    const was = now ? undefined : OLD_PACKS.find((x) => i.price.unit_amount === x.cents * (interval === "year" ? 12 : 1));
    if (!now && !was) continue;
    const pack = now?.id ?? "10k";
    packs[pack] = (packs[pack] ?? 0) + (i.quantity ?? 1) * (was?.of ?? 1);
    packLines.push({ id: i.id, pack, item: i });
  }
  return { plan: line, packs, packLines };
}

// Webhook and billing page ----------------------------------------------------------------------------------------

/** Make sure Stripe sends subscription events to this app. Done once per server start. */
let webhookReady: Promise<void> | null = null;
export function ensureWebhook(stripe: Stripe) {
  webhookReady ??= (async () => {
    const url = `${appBase()}/api/billing/webhook`;
    // Stripe only sends to public https addresses, so local runs skip this.
    if (!url.startsWith("https://")) return;
    const all = await stripe.webhookEndpoints.list({ limit: 100 });
    const found = all.data.find((w) => w.url === url && w.status === "enabled");
    if (found && EVENTS.every((e) => found.enabled_events.includes(e))) return;
    if (found) await stripe.webhookEndpoints.update(found.id, { enabled_events: EVENTS });
    else await stripe.webhookEndpoints.create({ url, enabled_events: EVENTS, description: "Claritia plans" });
  })().catch((e) => {
    webhookReady = null;
    throw e;
  });
  return webhookReady;
}

/** Stripe's billing page, set up by the app: change card, see invoices, cancel. Plan changes happen in Settings. */
let portalConfig: Promise<string> | null = null;
export function ensurePortal(stripe: Stripe) {
  portalConfig ??= (async () => {
    const all = await stripe.billingPortal.configurations.list({ limit: 100, active: true });
    const ours = all.data.find((c) => c.metadata?.claritia === "2");
    if (ours) return ours.id;
    const made = await stripe.billingPortal.configurations.create({
      metadata: { claritia: "2" },
      default_return_url: `${appBase()}/settings/billing`,
      features: {
        invoice_history: { enabled: true },
        payment_method_update: { enabled: true },
        customer_update: { enabled: true, allowed_updates: ["email", "address", "tax_id"] },
        subscription_cancel: { enabled: true, mode: "at_period_end" },
      },
    });
    return made.id;
  })().catch((e) => {
    portalConfig = null;
    throw e;
  });
  return portalConfig;
}

// Subscriptions -----------------------------------------------------------------------------------------------------

const at = (s: number | undefined) => (s ? new Date(s * 1000).toISOString() : null);

/** The plan a subscription gives, and its lines: "trial" (none) unless it's paying and its plan line is priced right. */
function planOf(sub: Stripe.Subscription) {
  const asked = sub.metadata?.plan ?? "";
  const interval: Interval = isInterval(sub.metadata?.interval) ? sub.metadata.interval : "month";
  const lines = linesOf(sub, asked, interval);
  const plan: PlanId = PAYING.has(sub.status) && lines.plan ? normPlan(asked) : "trial";
  return { plan, interval, lines };
}

const customerOf = (sub: Stripe.Subscription) => (typeof sub.customer === "string" ? sub.customer : sub.customer.id);

/**
 * The subscription a workspace's plan comes from, read from Stripe now. That's `id`, unless it's an extra one beside
 * the one on the row, or has stopped paying: then the newest one that pays for a plan wins, so the end of an old
 * subscription never takes away a newer paid one.
 */
async function currentSub(stripe: Stripe, ws: string, id: string, row: Row | null) {
  const sub = await stripe.subscriptions.retrieve(id);
  const stored = row?.stripe_subscription_id ?? id;
  if (stored === id && planOf(sub).plan !== "trial") return sub;
  const all: Stripe.Subscription[] = [sub];
  for (const customer of new Set([customerOf(sub), row?.stripe_customer_id ?? customerOf(sub)]))
    for await (const s of stripe.subscriptions.list({ customer, limit: 100 })) if (s.id !== id && (s.metadata?.workspace_id ?? ws) === ws) all.push(s);
  const paying = all.filter((s) => planOf(s).plan !== "trial").sort((a, b) => b.created - a.created);
  if (paying.length > 1) console.error(`billing: workspace ${ws} pays for ${paying.length} subscriptions (${paying.map((s) => s.id).join(", ")})`);
  return paying[0] ?? all.find((s) => s.id === stored) ?? sub;
}

type Row = { rev: number; plan: string; status: string | null; stripe_customer_id: string | null; stripe_subscription_id: string | null };

async function rowOf(admin: Admin, ws: string): Promise<Row | null> {
  const { data, error } = await admin.from("workspace_billing").select("rev, plan, status, stripe_customer_id, stripe_subscription_id").eq("workspace_id", ws).maybeSingle();
  if (error) throw dbError(error);
  return data as Row | null;
}

/** Write the billing row if it's still as `row` was read. False when someone else wrote it first: read again. */
async function saveRow(admin: Admin, ws: string, row: Row | null, set: Record<string, unknown>): Promise<boolean> {
  if (!row) {
    const { error } = await admin.from("workspace_billing").insert({ workspace_id: ws, ...set });
    if (error && error.code !== "23505") throw dbError(error);
    return !error;
  }
  const { data, error } = await admin.from("workspace_billing").update({ ...set, rev: row.rev + 1 }).eq("workspace_id", ws).eq("rev", row.rev).select("workspace_id");
  if (error) throw dbError(error);
  return !!data?.length;
}

const TRIES = 5;

/**
 * Copy a subscription onto its workspace's plan. The workspace, plan and interval come from the subscription's
 * metadata, which only this server sets. The plan only counts when its plan line is priced right; packs add
 * their emails and AI credits. A canceled or unpaid subscription leaves the workspace with no plan (Free, once its
 * trial has ended), unless it pays for another one. Stripe is read after the row, and the row is written only if no
 * one else wrote it since, so of two events at once the older reading never lands last.
 */
export async function syncSubscription(stripe: Stripe, admin: Admin, id: string) {
  const named = await stripe.subscriptions.retrieve(id);
  let ws = named.metadata?.workspace_id || null;
  if (!ws) {
    const { data, error } = await admin.from("workspace_billing").select("workspace_id").eq("stripe_customer_id", customerOf(named)).maybeSingle();
    if (error) throw dbError(error);
    ws = (data as { workspace_id: string } | null)?.workspace_id ?? null;
  }
  // Not one of ours (the Stripe account can sell other things), or its workspace is gone: sending it again can't help.
  const { data: found, error: gone } = ws ? await admin.from("workspaces").select("id").eq("id", ws).maybeSingle() : { data: null, error: null };
  if (gone) throw dbError(gone);
  if (!ws || !found) return { ok: true as const, skipped: true as const };

  for (let i = 0; i < TRIES; i++) {
    const row = await rowOf(admin, ws);
    const sub = await currentSub(stripe, ws, id, row);
    const { plan, interval, lines } = planOf(sub);
    const item = lines.plan ?? sub.items.data[0];
    const paid = plan !== "trial";
    // What it pays a month: a yearly line is twelve of them.
    const aMonth = (i: Stripe.SubscriptionItem) => Math.round(((i.price.unit_amount ?? 0) * (i.quantity ?? 1)) / (interval === "year" ? 12 : 1));
    const saved = await saveRow(admin, ws, row, {
      plan,
      billing_interval: paid ? interval : "month",
      extra_sends: paid ? packAdds("10k", lines.packs) : 0,
      extra_credits: paid ? packAdds("credits", lines.packs) : 0,
      packs: paid ? lines.packs : {},
      plan_cents: paid && lines.plan ? aMonth(lines.plan) : null,
      extras_cents: paid ? lines.packLines.reduce((t, l) => t + aMonth(l.item), 0) : null,
      status: sub.status,
      stripe_customer_id: customerOf(sub),
      stripe_subscription_id: sub.status === "canceled" ? null : sub.id,
      period_start: at(item?.current_period_start),
      period_end: at(item?.current_period_end),
      updated_at: new Date().toISOString(),
    });
    if (saved) return { ok: true as const, workspaceId: ws, plan, packs: lines.packs };
  }
  throw new Error(`billing: workspace ${ws} kept changing while ${id} was read`);
}

/**
 * Open a checkout for a workspace with no plan, or null when it already has one. A workspace has one Stripe customer
 * and one open checkout: an older one is closed first, and one that was just paid shows as a subscription, so the same
 * plan is never bought twice. Of two calls at once, the one that writes the row first keeps its checkout and the other
 * starts over.
 */
export async function startCheckout(stripe: Stripe, admin: Admin, o: { ws: string; email?: string; plan: Paid; interval: Interval; packs?: Packs }): Promise<{ url: string | null } | null> {
  const products = await ensureProducts(stripe);
  const base = appBase();
  const affiliate = await refOf(admin, o.ws);
  for (let i = 0; i < TRIES; i++) {
    const row = await rowOf(admin, o.ws);
    if (row?.stripe_subscription_id && row.plan !== "trial") return null;
    const customer = row?.stripe_customer_id;
    if (!customer) {
      const made = await stripe.customers.create({ email: o.email, metadata: { workspace_id: o.ws } });
      await saveRow(admin, o.ws, row, { stripe_customer_id: made.id });
      continue;
    }
    // Never charge someone early because their trial's end couldn't be read.
    const trial = normPlan(row.plan) === "trial" ? await admin.rpc("plan_trial_end", { p_ws: o.ws }) : null;
    if (trial?.error) throw dbError(trial.error);
    let closed = true;
    for await (const s of stripe.checkout.sessions.list({ customer, status: "open", limit: 100 }))
      // One that can't be closed was paid or ended just now: look again.
      if (s.mode === "subscription") closed = (await stripe.checkout.sessions.expire(s.id).catch(() => null)) !== null && closed;
    if (!closed) continue;
    for await (const s of stripe.subscriptions.list({ customer, limit: 100 }))
      if (PAYING.has(s.status)) {
        await syncSubscription(stripe, admin, s.id);
        return null;
      }
    const start = subscriptionStart(o.ws, o.plan, o.interval, trial?.data ?? null, row.status);
    const params = {
      mode: "subscription" as const,
      customer,
      client_reference_id: o.ws,
      line_items: linesFor(products, o.plan, o.interval, o.packs),
      subscription_data: { ...start, metadata: { ...start.metadata, ...(affiliate ? { affiliate } : {}) } },
      success_url: `${base}/settings/billing?billing=done`,
      cancel_url: `${base}/settings/billing`,
    };
    const session = await withRefCode(affiliate, o.interval === "month", (code) => stripe.promotionCodes.list({ code, active: true }), (d) => stripe.checkout.sessions.create({ ...params, ...d }));
    if (await saveRow(admin, o.ws, row, {})) return { url: session.url };
    await stripe.checkout.sessions.expire(session.id);
  }
  throw new UserError("A checkout is already being opened. Try again in a moment.");
}

type BillingRow = { plan: string; billing_interval?: string | null; stripe_subscription_id: string | null };

async function billingRow(admin: Admin, ws: string): Promise<BillingRow | null> {
  const { data, error } = await admin.from("workspace_billing").select("plan, billing_interval, stripe_subscription_id").eq("workspace_id", ws).maybeSingle();
  if (error) throw dbError(error);
  return data as BillingRow | null;
}

/** The workspace's subscription and its lines, or a UserError when it has no paid plan. */
async function paidSub(stripe: Stripe, admin: Admin, ws: string) {
  const b = await billingRow(admin, ws);
  if (!b || !isPaidPlan(normPlan(b.plan)) || !b.stripe_subscription_id) throw new UserError("This workspace has no paid plan to change.");
  const from: Interval = isInterval(b.billing_interval) ? b.billing_interval : "month";
  const sub = await stripe.subscriptions.retrieve(b.stripe_subscription_id);
  return { sub, from, lines: linesOf(sub, sub.metadata?.plan ?? b.plan, from) };
}

/**
 * Move a paying workspace to another paid plan or interval, and set its packs (kept as they are when `packs` is left
 * out). Only the lines that change are swapped, in one update, prorated: on the same plan and interval the plan line
 * stays at the price it was bought at, and so does a pack whose number is the same. A move to another plan prices
 * everything anew and keeps as many packs as that plan takes. Every other line stays, and so do free days left from
 * the trial.
 */
export async function changePlan(stripe: Stripe, admin: Admin, ws: string, plan: Paid, interval: Interval, packs?: Packs): Promise<Stripe.Subscription> {
  const [{ sub, from, lines }, products] = await Promise.all([paidSub(stripe, admin, ws), ensureProducts(stripe)]);
  const same = !!lines.plan && normPlan(sub.metadata?.plan) === plan && from === interval;
  // Up to what the plan takes. Someone who has more than that already can keep them, or have fewer.
  const asked = packs ?? lines.packs;
  const want = fitPacks(plan, asked);
  if (same) for (const p of PACKS) want[p.id] = Math.max(want[p.id] ?? 0, Math.min(asked[p.id] ?? 0, lines.packs[p.id] ?? 0));
  const stays = (id: PackId) => same && (want[id] ?? 0) === (lines.packs[id] ?? 0);
  const changed = Object.fromEntries(PACKS.filter((p) => !stays(p.id)).map((p) => [p.id, want[p.id] ?? 0]));
  const gone = [...(same || !lines.plan ? [] : [lines.plan.id]), ...lines.packLines.filter((l) => !stays(l.pack)).map((l) => l.id)];
  const items: Stripe.SubscriptionUpdateParams.Item[] = [
    ...gone.map((id) => ({ id, deleted: true })),
    ...(same ? [] : [{ price_data: planPrice(products, plan, interval), quantity: 1 }]),
    ...packLinesFor(products, plan, interval, changed),
  ];
  if (!items.length) return sub;
  return stripe.subscriptions.update(sub.id, {
    items,
    proration_behavior: "create_prorations",
    ...(sub.status === "trialing" && sub.trial_end ? { trial_end: sub.trial_end } : {}),
    // On the same plan its id stays as it was: an old seat price is only read with the old id beside it.
    metadata: { ...sub.metadata, workspace_id: ws, plan: same ? sub.metadata.plan! : plan, interval },
  });
}

/** Set a paying workspace's packs, keeping its plan and interval. */
export async function setPacks(stripe: Stripe, admin: Admin, ws: string, packs: Packs): Promise<Stripe.Subscription> {
  const { sub, from } = await paidSub(stripe, admin, ws);
  const plan = normPlan(sub.metadata?.plan);
  if (!isPaidPlan(plan)) throw new UserError("This workspace has no paid plan to change.");
  return changePlan(stripe, admin, ws, plan, from, packs);
}

/**
 * A webhook call. Anyone can post here, so only the event's id is read from the body. The event itself is
 * fetched from Stripe with the secret key, which proves it's real without a webhook signing secret.
 */
export async function handleWebhook(stripe: Stripe, admin: Admin, body: string) {
  let id: unknown;
  try {
    id = (JSON.parse(body) as { id?: unknown }).id;
  } catch {
    return { ok: false as const, reason: "Not JSON." };
  }
  if (typeof id !== "string" || !/^evt_[A-Za-z0-9]+$/.test(id)) return { ok: false as const, reason: "No event id." };
  const event = await stripe.events.retrieve(id);
  switch (event.type) {
    case "checkout.session.completed": {
      const s = event.data.object;
      if (s.mode !== "subscription" || !s.subscription) return { ok: true as const, skipped: true };
      // The subscription is read fresh, so an old event never undoes a newer change.
      return syncSubscription(stripe, admin, typeof s.subscription === "string" ? s.subscription : s.subscription.id);
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      return syncSubscription(stripe, admin, event.data.object.id);
    case "invoice.upcoming": {
      // Before a renewal is billed: the plan and packs are read again.
      const inv = event.data.object as Stripe.Invoice & { subscription?: string | Stripe.Subscription | null; parent?: { subscription_details?: { subscription?: string | Stripe.Subscription } | null } | null };
      const ref = inv.parent?.subscription_details?.subscription ?? inv.subscription;
      const subId = typeof ref === "string" ? ref : ref?.id;
      if (!subId) return { ok: true as const, skipped: true };
      return syncSubscription(stripe, admin, subId);
    }
    default:
      return { ok: true as const, skipped: true };
  }
}
