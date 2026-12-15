import "server-only";
import type Stripe from "stripe";
import type { Rpc } from "../jobs.ts";
import { UserError, dbError } from "../errors.ts";
import { centsOf, paidMeta, PLAN_EVERY, PLANS, priceOf, type OneTimeKind, type Plan, type Plans } from "./paid.ts";

/** A tier above the base plan, as publication_paid_read and paid_checkout_info give it (204). */
export type Tier = { id: string; rank: number; name: string; monthly_cents: number | null; yearly_cents: number | null; perks: string[]; stripe_monthly: string | null; stripe_yearly: string | null };

// The real Stripe behind paid newsletters (docs/newsletter-v3-plan.md, Paid), on the workspace's connected account
// (Connect Standard, as paid meetings): one product per newsletter, a price per plan, and Checkout as a subscription.

/** Make the product and any missing prices on the connected account, and keep their ids (a changed amount clears
 * its price in publication_plans_save, so a new one is made here). */
export async function ensurePrices(stripe: Stripe, rpc: Rpc, topic: string, name: string, account: string, plans: Plans, tiers: Tier[] = []): Promise<void> {
  const product =
    plans.stripe_product ??
    (await stripe.products.create({ name, metadata: { topic_id: topic, kind: "newsletter" } }, { stripeAccount: account, idempotencyKey: `nl-product-${topic}` })).id;
  const made: Partial<Record<Plan | "product" | "account", string>> = { product, account };
  for (const plan of PLANS) {
    const cents = centsOf(plans, plan);
    if (!cents || priceOf(plans, plan)) continue;
    const price = await stripe.prices.create(
      { product, currency: plans.currency, unit_amount: cents, recurring: { interval: PLAN_EVERY[plan] }, nickname: plan, metadata: { topic_id: topic, plan } },
      { stripeAccount: account, idempotencyKey: `nl-price-${topic}-${plan}-${plans.currency}-${cents}` },
    );
    made[plan] = price.id;
  }
  const { error } = await rpc("publication_plans_stripe", { p_topic: topic, p_values: made });
  if (error) throw dbError(error);
  // Tiers above the base plan (204): a price for each priced period that has none yet.
  const tierPrices: { id: string; monthly?: string; yearly?: string }[] = [];
  for (const t of tiers) {
    const row: { id: string; monthly?: string; yearly?: string } = { id: t.id };
    for (const every of ["monthly", "yearly"] as const) {
      const cents = every === "monthly" ? t.monthly_cents : t.yearly_cents;
      if (!cents || (every === "monthly" ? t.stripe_monthly : t.stripe_yearly)) continue;
      const price = await stripe.prices.create(
        { product, currency: plans.currency, unit_amount: cents, recurring: { interval: every === "monthly" ? "month" : "year" }, nickname: `${t.name} ${every}`, metadata: { topic_id: topic, tier_id: t.id } },
        { stripeAccount: account, idempotencyKey: `nl-tier-${t.id}-${every}-${plans.currency}-${cents}` },
      );
      row[every] = price.id;
    }
    if (row.monthly || row.yearly) tierPrices.push(row);
  }
  if (tierPrices.length) {
    const r = await rpc("publication_tiers_stripe", { p_topic: topic, p_values: tierPrices });
    if (r.error) throw dbError(r.error);
  }
}

/** A Checkout page for one reader and one plan, as a subscription on the connected account. */
export async function upgradeCheckout(
  stripe: Stripe,
  account: string,
  p: { topic: string; contact: string; plan: Plan; price: string; email: string; successUrl: string; cancelUrl: string; tier?: string | null; trialDays?: number; promo?: { id: string; code: string } | null },
): Promise<string> {
  const meta = paidMeta(p.topic, p.contact, p.plan, { tier: p.tier, code: p.promo?.code });
  // A code from the link is filled in; without one the reader can type one on Stripe's page (Stripe takes one or the other).
  const discount = p.promo ? { discounts: [{ promotion_code: p.promo.id }] } : { allow_promotion_codes: true };
  const s = await stripe.checkout.sessions.create(
    {
      mode: "subscription",
      line_items: [{ price: p.price, quantity: 1 }],
      customer_email: p.email,
      metadata: meta,
      subscription_data: { metadata: meta, ...(p.trialDays ? { trial_period_days: p.trialDays } : {}) },
      success_url: p.successUrl,
      cancel_url: p.cancelUrl,
      ...discount,
    },
    { stripeAccount: account },
  );
  if (!s.url) throw new UserError("No checkout page.");
  return s.url;
}

/** Where a paying reader manages or cancels their plan: Stripe's customer portal on the connected account. */
export async function manageLink(stripe: Stripe, account: string, customer: string, back: string): Promise<string> {
  const s = await stripe.billingPortal.sessions.create({ customer, return_url: back }, { stripeAccount: account });
  return s.url;
}

/** A one-time Checkout page on the connected account: a gift, a tip or a digital product. The webhook reads the
 * metadata back (paid.ts sessionValues). */
export async function oneTimeCheckout(
  stripe: Stripe,
  account: string,
  p: { kind: OneTimeKind; name: string; cents: number; currency: string; email?: string | null; meta: Record<string, string>; successUrl: string; cancelUrl: string },
): Promise<string> {
  const metadata = { ...p.meta, kind: p.kind };
  const s = await stripe.checkout.sessions.create(
    {
      mode: "payment",
      line_items: [{ quantity: 1, price_data: { currency: p.currency, unit_amount: p.cents, product_data: { name: p.name } } }],
      ...(p.email ? { customer_email: p.email } : {}),
      metadata,
      payment_intent_data: { metadata },
      success_url: p.successUrl,
      cancel_url: p.cancelUrl,
    },
    { stripeAccount: account },
  );
  if (!s.url) throw new UserError("No checkout page.");
  return s.url;
}

export type CouponRow = { id: string; code: string; kind: "percent" | "amount"; amount: number; months: number | null; ends_at: string | null; max_uses: number | null };

/** A discount as a Stripe coupon and promotion code on the connected account (204's publication_coupons). */
export async function makeCoupon(stripe: Stripe, account: string, c: CouponRow, currency: string): Promise<{ coupon: string; promo: string }> {
  const duration = c.months === null ? { duration: "forever" as const } : { duration: "repeating" as const, duration_in_months: c.months };
  const off = c.kind === "percent" ? { percent_off: c.amount } : { amount_off: c.amount, currency };
  const coupon = await stripe.coupons.create({ ...duration, ...off, name: c.code, metadata: { coupon_id: c.id } }, { stripeAccount: account, idempotencyKey: `nl-coupon-${c.id}` });
  const promo = await stripe.promotionCodes.create(
    {
      promotion: { type: "coupon", coupon: coupon.id },
      code: c.code,
      ...(c.max_uses ? { max_redemptions: c.max_uses } : {}),
      ...(c.ends_at ? { expires_at: Math.floor(Date.parse(c.ends_at) / SECOND_MS) } : {}),
    },
    { stripeAccount: account, idempotencyKey: `nl-promo-${c.id}` },
  );
  return { coupon: coupon.id, promo: promo.id };
}

/** Turn a promotion code off on Stripe. */
export async function stopCoupon(stripe: Stripe, account: string, promo: string): Promise<void> {
  await stripe.promotionCodes.update(promo, { active: false }, { stripeAccount: account });
}

/** Free months on a reader's Stripe plan (a referral reward): a 100% coupon for those months on their subscription. */
export async function giveFreeMonths(stripe: Stripe, account: string, subscription: string, months: number, key: string): Promise<void> {
  const coupon = await stripe.coupons.create({ percent_off: 100, duration: "repeating", duration_in_months: months, name: `${months} free months` }, { stripeAccount: account, idempotencyKey: `nl-free-${key}` });
  await stripe.subscriptions.update(subscription, { discounts: [{ coupon: coupon.id }] }, { stripeAccount: account, idempotencyKey: `nl-free-sub-${key}` });
}

const SECOND_MS = 1000;
