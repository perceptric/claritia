// Paid newsletters on the team's own Stripe account (docs/newsletter-v3-plan.md, Paid): a reader picks a plan on
// /n/<slug>/upgrade and pays on Stripe Checkout as a subscription; Stripe's subscription and invoice events come back
// through the Connect webhook and move the reader to paid and back (194: paid_apply, paid_event_add). This file reads
// Stripe's objects into what the database takes; it calls nothing, so it's tested without Stripe.

import type { Rpc } from "../jobs.ts";
import { cleanEmail } from "../email/address.ts";

export type Plan = "monthly" | "yearly" | "founding";
export const PLANS: Plan[] = ["monthly", "yearly", "founding"];
export const PLAN_WORDS: Record<Plan, string> = { monthly: "Monthly", yearly: "Yearly", founding: "Founding member" };
export const PLAN_EVERY: Record<Plan, "month" | "year"> = { monthly: "month", yearly: "year", founding: "year" };

export type Plans = {
  paid_on: boolean;
  currency: string;
  monthly_cents: number | null;
  yearly_cents: number | null;
  founding_cents: number | null;
  stripe_product: string | null;
  stripe_monthly: string | null;
  stripe_yearly: string | null;
  stripe_founding: string | null;
};

export const centsOf = (plans: Plans, plan: Plan): number | null => ({ monthly: plans.monthly_cents, yearly: plans.yearly_cents, founding: plans.founding_cents })[plan];
export const priceOf = (plans: Plans, plan: Plan): string | null => ({ monthly: plans.stripe_monthly, yearly: plans.stripe_yearly, founding: plans.stripe_founding })[plan];
/** The plans a reader can pick now: priced, in order. */
export const offered = (plans: Plans | null): Plan[] => (plans?.paid_on ? PLANS.filter((p) => !!centsOf(plans, p)) : []);
export const isPlan = (v: unknown): v is Plan => typeof v === "string" && (PLANS as string[]).includes(v);

/** What the Checkout session and the subscription carry, so its events find the reader again. A tier above the base
 * plan (204) and a discount code ride along when there is one. */
export const paidMeta = (topic: string, contact: string, plan: Plan, extra: { tier?: string | null; code?: string | null } = {}) => ({
  topic_id: topic,
  contact_id: contact,
  plan,
  kind: "newsletter",
  ...(extra.tier ? { tier_id: extra.tier } : {}),
  ...(extra.code ? { code: extra.code } : {}),
});

type Meta = Record<string, string> | null | undefined;
type SubLike = {
  id: string;
  status: string;
  customer: string | { id: string } | null;
  metadata?: Meta;
  canceled_at?: number | null;
  ended_at?: number | null;
  trial_end?: number | null;
  current_period_end?: number | null;
  items?: { data?: { current_period_end?: number | null; price?: { unit_amount?: number | null } | null }[] } | null;
};
type InvoiceLike = {
  id: string;
  amount_paid: number;
  currency: string;
  created: number;
  metadata?: Meta;
  subscription_details?: { metadata?: Meta } | null;
  parent?: { subscription_details?: { metadata?: Meta } | null } | null;
};
type EventLike = { type: string; data: { object: unknown } };

const SECOND_MS = 1000;
const iso = (s: number | null | undefined) => (s ? new Date(s * SECOND_MS).toISOString() : null);
const isNewsletter = (m: Meta): m is Record<string, string> => !!m && m.kind === "newsletter" && !!m.topic_id && !!m.contact_id;

/** The subscription as paid_apply takes it, or null when it isn't a newsletter's. */
export function subscriptionValues(s: SubLike): Record<string, unknown> | null {
  if (!isNewsletter(s.metadata)) return null;
  const item = s.items?.data?.[0];
  return {
    topic_id: s.metadata.topic_id,
    contact_id: s.metadata.contact_id,
    plan: isPlan(s.metadata.plan) ? s.metadata.plan : "monthly",
    status: s.status,
    amount_cents: item?.price?.unit_amount ?? 0,
    stripe_subscription: s.id,
    stripe_customer: typeof s.customer === "string" ? s.customer : (s.customer?.id ?? null),
    current_period_end: iso(item?.current_period_end ?? s.current_period_end),
    canceled_at: iso(s.canceled_at ?? s.ended_at),
    ...(s.metadata.tier_id ? { tier_id: s.metadata.tier_id } : {}),
    ...(s.metadata.code ? { code: s.metadata.code } : {}),
  };
}

/** A paid invoice as paid_event_add takes it, or null when it isn't a newsletter's or paid nothing. */
export function invoiceValues(i: InvoiceLike): Record<string, unknown> | null {
  const meta = i.parent?.subscription_details?.metadata ?? i.subscription_details?.metadata ?? i.metadata;
  if (!isNewsletter(meta) || !i.amount_paid) return null;
  return { stripe_id: i.id, topic_id: meta.topic_id, contact_id: meta.contact_id, amount_cents: i.amount_paid, currency: i.currency, at: iso(i.created) };
}

/** A failed invoice as paid_failed takes it, or null when it isn't a newsletter's. */
export function failedValues(i: InvoiceLike): Record<string, unknown> | null {
  const meta = i.parent?.subscription_details?.metadata ?? i.subscription_details?.metadata ?? i.metadata;
  return isNewsletter(meta) ? { topic_id: meta.topic_id, contact_id: meta.contact_id, at: iso(i.created) } : null;
}

// One-time payments on Checkout (204): a gift, a tip or a digital product. Their session carries what was bought.
type SessionLike = {
  id: string;
  mode?: string | null;
  payment_status?: string | null;
  amount_total?: number | null;
  currency?: string | null;
  customer_details?: { email?: string | null; name?: string | null } | null;
  customer_email?: string | null;
  metadata?: Meta;
};
export const ONE_TIME_KINDS = ["newsletter_gift", "newsletter_tip", "newsletter_product"] as const;
export type OneTimeKind = (typeof ONE_TIME_KINDS)[number];
const isOneTime = (m: Meta): m is Record<string, string> => !!m && (ONE_TIME_KINDS as readonly string[]).includes(m.kind ?? "");

/** A paid one-time session as the database takes it: which function and its values, or null when it isn't one of a
 * newsletter's or hasn't been paid. */
export function sessionValues(s: SessionLike): { fn: "gift_paid" | "tip_add" | "product_sold"; values: Record<string, unknown> } | null {
  if (!isOneTime(s.metadata) || s.mode !== "payment" || s.payment_status !== "paid") return null;
  const m = s.metadata;
  const amount = s.amount_total ?? 0;
  const currency = s.currency ?? "usd";
  const typed = s.customer_details?.email ?? s.customer_email ?? "";
  const email = typed ? cleanEmail(typed) : null;
  const buyer = email && !("rejected" in email) ? { email: email.raw, email_clean: email.clean, email_class: email.class, first_name: s.customer_details?.name?.split(" ")[0] ?? null } : null;
  if (m.kind === "newsletter_gift" && m.gift_id) return { fn: "gift_paid", values: { gift_id: m.gift_id, stripe_id: s.id, amount_cents: amount } };
  if (m.kind === "newsletter_tip" && m.topic_id) return { fn: "tip_add", values: { topic_id: m.topic_id, stripe_id: s.id, amount_cents: amount, currency, email: buyer?.email_clean ?? null } };
  if (m.kind === "newsletter_product" && m.product_id && buyer) return { fn: "product_sold", values: { product_id: m.product_id, stripe_id: s.id, amount_cents: amount, currency, buyer } };
  return null;
}

export const PAID_EVENTS = [
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.trial_will_end",
  "invoice.paid",
  "invoice.payment_failed",
] as const;
export type PaidDid = "applied" | "counted" | "skipped";

async function run(rpc: Rpc, fn: string, args: Record<string, unknown>, did: PaidDid): Promise<PaidDid> {
  const { error } = await rpc(fn, args);
  if (error) throw new Error(error.message);
  return did;
}

const HANDLERS: Record<string, (rpc: Rpc, account: string, object: unknown) => Promise<PaidDid>> = {
  "customer.subscription.trial_will_end": async (rpc, account, o) => {
    const s = o as SubLike;
    const v = subscriptionValues(s);
    return v ? run(rpc, "paid_trial_ending", { p_account: account, p_values: { ...v, trial_end: iso(s.trial_end) } }, "counted") : "skipped";
  },
  "invoice.payment_failed": async (rpc, account, o) => {
    const v = failedValues(o as InvoiceLike);
    return v ? run(rpc, "paid_failed", { p_account: account, p_values: v }, "applied") : "skipped";
  },
  "checkout.session.completed": async (rpc, account, o) => {
    const v = sessionValues(o as SessionLike);
    return v ? run(rpc, v.fn, { p_account: account, p_values: v.values }, "counted") : "skipped";
  },
  "customer.subscription.created": (rpc, account, o) => applySub(rpc, account, o as SubLike),
  "customer.subscription.updated": (rpc, account, o) => applySub(rpc, account, o as SubLike),
  "customer.subscription.deleted": (rpc, account, o) => applySub(rpc, account, o as SubLike),
  "invoice.paid": async (rpc, account, o) => {
    const v = invoiceValues(o as InvoiceLike);
    if (!v) return "skipped";
    const { error } = await rpc("paid_event_add", { p_account: account, p_values: v });
    if (error) throw new Error(error.message);
    return "counted";
  },
};

async function applySub(rpc: Rpc, account: string, s: SubLike): Promise<PaidDid> {
  const v = subscriptionValues(s);
  if (!v) return "skipped";
  const { error } = await rpc("paid_apply", { p_account: account, p_values: v });
  if (error) throw new Error(error.message);
  return "applied";
}

/** Whether an event is one of a paid newsletter's (the webhook sends the rest to meetings and forms). */
export function isPaidEvent(e: EventLike): boolean {
  if (e.type === "checkout.session.completed") return isOneTime((e.data.object as SessionLike).metadata);
  if (!(PAID_EVENTS as readonly string[]).includes(e.type)) return false;
  const o = e.data.object as SubLike & InvoiceLike;
  return e.type.startsWith("invoice.") ? !!invoiceValues({ ...o, amount_paid: 1 }) : !!subscriptionValues(o);
}

/** Apply one fetched, real Stripe event from a connected account. Throws on a database error so Stripe sends it again. */
export async function handlePaidEvent(rpc: Rpc, account: string, e: EventLike): Promise<PaidDid> {
  const run = HANDLERS[e.type];
  return run ? run(rpc, account, e.data.object) : "skipped";
}
