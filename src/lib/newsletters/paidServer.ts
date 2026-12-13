import "server-only";
import type Stripe from "stripe";
import type { Rpc } from "../jobs.ts";
import { UserError, dbError } from "../errors.ts";
import { centsOf, paidMeta, PLAN_EVERY, PLANS, priceOf, type Plan, type Plans } from "./paid.ts";

// The real Stripe behind paid newsletters (docs/newsletter-v3-plan.md, Paid), on the workspace's connected account
// (Connect Standard, as paid meetings): one product per newsletter, a price per plan, and Checkout as a subscription.

/** Make the product and any missing prices on the connected account, and keep their ids (a changed amount clears
 * its price in publication_plans_save, so a new one is made here). */
export async function ensurePrices(stripe: Stripe, rpc: Rpc, topic: string, name: string, account: string, plans: Plans): Promise<void> {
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
}

/** A Checkout page for one reader and one plan, as a subscription on the connected account. */
export async function upgradeCheckout(
  stripe: Stripe,
  account: string,
  p: { topic: string; contact: string; plan: Plan; price: string; email: string; successUrl: string; cancelUrl: string },
): Promise<string> {
  const meta = paidMeta(p.topic, p.contact, p.plan);
  const s = await stripe.checkout.sessions.create(
    {
      mode: "subscription",
      line_items: [{ price: p.price, quantity: 1 }],
      customer_email: p.email,
      metadata: meta,
      subscription_data: { metadata: meta },
      success_url: p.successUrl,
      cancel_url: p.cancelUrl,
      allow_promotion_codes: true,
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
