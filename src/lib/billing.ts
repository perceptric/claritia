import "server-only";
import Stripe from "stripe";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cents, freeUntil, isInterval, isPaidPlan, normPlan, packCents, PACKS, packSends, planById, type Interval, type PackId, type PlanId } from "./plans.ts";
import { APP_URL } from "./site.ts";
import { UserError, dbError } from "./errors.ts";

// Billing needs one setting: STRIPE_SECRET_KEY. Prices come from src/lib/plans.ts (docs/pricing.md), and the app makes
// its own products, webhook and billing page in Stripe the first time they're needed.
//
// A subscription has one plan line (quantity 1, the plan's flat price) and a line for each email pack bought, with a
// quantity of how many. Lines are priced from plans.ts on the way in, so there are no price ids to copy. The plan and
// interval live in the subscription's metadata (only this server sets it), and a line only counts when its price
// matches: the plan line by the plan's price, a pack line by a pack's price.
//
// Before package pricing (December 2026), a plan was priced per seat (starter, pro and business). Those seat lines
// still read as their new plan (OLD_SEAT) until the owner changes plan, so no one paying loses their plan.

type Paid = "growth" | "pro" | "scale";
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

/** Each plan's product in Stripe and each email pack's. */
export type Products = Record<`${Paid}:plan`, string> & Record<`pack:${PackId}`, string>;
const PAID_IDS: Paid[] = ["growth", "pro", "scale"];

/** The per-seat prices in cents before package pricing, by old plan id and interval, so a seat line still reads. */
export const OLD_SEAT: Record<"starter" | "pro" | "business", Record<Interval, number>> = {
  starter: { month: 1500, year: 14400 },
  pro: { month: 3900, year: 37200 },
  business: { month: 7900, year: 75600 },
};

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
      ...PACKS.map((p) => ({ key: `pack:${p.id}`, name: `Claritia email pack, ${p.sends.toLocaleString("en-US")} emails a month` })),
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
const packPrice = (products: Products, pack: PackId, interval: Interval) => ({ currency: "usd", product: products[`pack:${pack}`], unit_amount: packCents(PACKS.find((p) => p.id === pack)!, interval), recurring: { interval } });

export type Packs = Partial<Record<PackId, number>>;

/** The checkout lines for a plan, an interval and the email packs picked. */
export function linesFor(products: Products, plan: Paid, interval: Interval, packs: Packs = {}): Stripe.Checkout.SessionCreateParams.LineItem[] {
  return [
    { quantity: 1, price_data: planPrice(products, plan, interval) },
    ...PACKS.filter((p) => (packs[p.id] ?? 0) > 0).map((p) => ({ quantity: packs[p.id]!, price_data: packPrice(products, p.id, interval) })),
  ];
}

/** What a new subscription starts with: its workspace, plan and interval, and the free days left in the trial. */
export function subscriptionStart(ws: string, plan: Paid, interval: Interval, trialEnd: string | null, status: string | null | undefined, now = Date.now()): Stripe.Checkout.SessionCreateParams.SubscriptionData {
  const free = freeUntil(trialEnd, status, now);
  return { metadata: { workspace_id: ws, plan, interval }, ...(free ? { trial_end: Math.floor(free.getTime() / 1000) } : {}) };
}

/**
 * A subscription's plan line and email pack lines, matched by price. `asked` is the plan id in its metadata, old ids
 * included: an old seat line reads as its new plan.
 */
export function linesOf(sub: Stripe.Subscription, asked: string, interval: Interval) {
  const right = (i: Stripe.SubscriptionItem) => i.price.recurring?.interval === interval && (i.price.recurring?.interval_count ?? 1) === 1;
  const items = sub.items.data.filter(right);
  const plan = normPlan(asked);
  const old = OLD_SEAT[(asked === "team" ? "pro" : asked) as keyof typeof OLD_SEAT]?.[interval]; // old Team was billed as Pro
  const line = isPaidPlan(plan) ? items.find((i) => i.price.unit_amount === cents(planById(plan), interval) || (old !== undefined && i.price.unit_amount === old)) : undefined;
  const packs: Packs = {};
  const packLines: Stripe.SubscriptionItem[] = [];
  for (const i of items) {
    if (i === line) continue;
    const p = PACKS.find((x) => i.price.unit_amount === packCents(x, interval));
    if (!p) continue;
    packs[p.id] = (packs[p.id] ?? 0) + (i.quantity ?? 1);
    packLines.push(i);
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

/**
 * Copy a subscription onto its workspace's plan. The workspace, plan and interval come from the subscription's
 * metadata, which only this server sets. The plan only counts when its plan line is priced right; email packs add
 * their emails. A canceled or unpaid subscription puts the workspace back on the trial, which has usually ended.
 */
export async function applySubscription(admin: Admin, sub: Stripe.Subscription) {
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  let workspaceId = sub.metadata?.workspace_id || null;
  if (!workspaceId) {
    const { data } = await admin.from("workspace_billing").select("workspace_id").eq("stripe_customer_id", customerId).maybeSingle();
    workspaceId = (data as { workspace_id: string } | null)?.workspace_id ?? null;
  }
  if (!workspaceId) return { ok: false as const, reason: "No workspace for this subscription." };

  const asked = sub.metadata?.plan ?? "";
  const interval: Interval = isInterval(sub.metadata?.interval) ? sub.metadata.interval : "month";
  const lines = linesOf(sub, asked, interval);
  const plan: PlanId = PAYING.has(sub.status) && lines.plan ? normPlan(asked) : "trial";
  const item = lines.plan ?? sub.items.data[0];
  const { error } = await admin.from("workspace_billing").upsert(
    {
      workspace_id: workspaceId,
      plan,
      billing_interval: plan === "trial" ? "month" : interval,
      extra_sends: plan === "trial" ? 0 : packSends(lines.packs),
      packs: plan === "trial" ? {} : lines.packs,
      status: sub.status,
      stripe_customer_id: customerId,
      stripe_subscription_id: sub.status === "canceled" ? null : sub.id,
      period_start: at(item?.current_period_start),
      period_end: at(item?.current_period_end),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "workspace_id" },
  );
  if (error) throw dbError(error);
  return { ok: true as const, workspaceId, plan, packs: lines.packs };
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
 * Move a paying workspace to another paid plan or interval, and set its email packs (kept as they are when `packs`
 * is left out). Our lines are swapped for new ones in one update, prorated; every other line stays, and so do free
 * days left from the trial.
 */
export async function changePlan(stripe: Stripe, admin: Admin, ws: string, plan: Paid, interval: Interval, packs?: Packs): Promise<Stripe.Subscription> {
  const [{ sub, lines }, products] = await Promise.all([paidSub(stripe, admin, ws), ensureProducts(stripe)]);
  const keep = packs ?? lines.packs;
  const ours = [lines.plan?.id, ...lines.packLines.map((i) => i.id)].filter((id): id is string => !!id);
  const items: Stripe.SubscriptionUpdateParams.Item[] = [
    ...ours.map((id) => ({ id, deleted: true })),
    ...linesFor(products, plan, interval, keep).map((l) => ({ price_data: l.price_data as Stripe.SubscriptionUpdateParams.Item.PriceData, quantity: l.quantity })),
  ];
  return stripe.subscriptions.update(sub.id, {
    items,
    proration_behavior: "create_prorations",
    ...(sub.status === "trialing" && sub.trial_end ? { trial_end: sub.trial_end } : {}),
    metadata: { ...sub.metadata, workspace_id: ws, plan, interval },
  });
}

/** Set a paying workspace's email packs, keeping its plan and interval. */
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
      // Fetch the subscription fresh, so an old event never undoes a newer change.
      return applySubscription(admin, await stripe.subscriptions.retrieve(typeof s.subscription === "string" ? s.subscription : s.subscription.id));
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      return applySubscription(admin, await stripe.subscriptions.retrieve(event.data.object.id));
    case "invoice.upcoming": {
      // Before a renewal is billed: the plan and packs are read again.
      const inv = event.data.object as Stripe.Invoice & { subscription?: string | Stripe.Subscription | null; parent?: { subscription_details?: { subscription?: string | Stripe.Subscription } | null } | null };
      const ref = inv.parent?.subscription_details?.subscription ?? inv.subscription;
      const subId = typeof ref === "string" ? ref : ref?.id;
      if (!subId) return { ok: true as const, skipped: true };
      return applySubscription(admin, await stripe.subscriptions.retrieve(subId));
    }
    default:
      return { ok: true as const, skipped: true };
  }
}
