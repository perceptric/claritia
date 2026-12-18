import "server-only";
import type Stripe from "stripe";
import { setTimeout as pause } from "node:timers/promises";
import { appBase } from "../billing.ts";
import type { Rpc } from "../jobs.ts";
import { serviceClient } from "../serviceClient.ts";
import { handleFormPayEvent, type FormPayStripe } from "../forms/pay.ts";
import { TRANSIENT } from "../planGate.ts";
import { UserError, dbError } from "../errors.ts";

// The workspace's own Stripe account (Connect Standard) for payment blocks on forms: Checkout on the connected
// account, the onboarding link, Disconnect and the webhook. Guests pay the team directly; Claritia never holds the
// money. Apps › Stripe connects it (POST /api/pay/stripe).

const CONNECT_EVENTS: Stripe.WebhookEndpointCreateParams.EnabledEvent[] = [
  "checkout.session.completed",
  "checkout.session.expired",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "account.updated",
];

/** Where Stripe sends connected accounts' events now. */
const HOOK_PATH = "/api/pay/stripe/webhook";
/** Where it sent them while Scheduling took paid meetings; the endpoint is moved off it. */
const OLD_HOOK_PATH = "/api/book/pay/webhook";
/** Stripe lists at most this many webhook endpoints a page. */
const ENDPOINTS_PAGE = 100;
/** Disconnect: tries on a hiccup, and the first wait (tripled each try). */
const DISCONNECT_TRIES = 4;
const DISCONNECT_WAIT_MS = 250;
const WAIT_GROWTH = 3;
/** A Stripe event id: matches "evt_1AbC", rejects "evt_1 x" and "ch_1AbC" (https://regex101.com/?regex=%5Eevt_%5BA-Za-z0-9%5D%2B%24). */
const EVENT_ID = /^evt_[A-Za-z0-9]+$/;
/** A connected account id: matches "acct_1AbC", rejects "acct_" and "cus_1AbC" (https://regex101.com/?regex=%5Eacct_%5BA-Za-z0-9%5D%2B%24). */
const ACCOUNT_ID = /^acct_[A-Za-z0-9]+$/;

/** Checkout for a form's fill (src/lib/forms/pay.ts), on the workspace's connected account. */
export function formPayStripe(stripe: Stripe): FormPayStripe {
  // The first checkout after a deploy also makes sure the webhook is in place.
  void quietly(() => ensureConnectWebhook(stripe));
  return {
    async checkout(account, p) {
      const meta = { submission_id: p.submissionId, workspace_id: p.workspaceId, form_id: p.formId };
      const s = await stripe.checkout.sessions.create(
        {
          mode: "payment",
          allowed_payment_method_types: ["card", "link"],
          line_items: [{ quantity: 1, price_data: { currency: p.currency, unit_amount: p.amount, product_data: { name: p.name } } }],
          ...(p.email ? { customer_email: p.email } : {}),
          metadata: meta,
          payment_intent_data: { metadata: meta },
          success_url: p.successUrl,
          cancel_url: p.cancelUrl,
          ...(p.coupons ? { allow_promotion_codes: true } : {}),
        },
        { stripeAccount: account, idempotencyKey: `form-checkout-${p.submissionId}` },
      );
      if (!s.url) throw new UserError("No checkout page.");
      return { id: s.id, url: s.url };
    },
  };
}

/** Make sure Stripe sends connected accounts' checkout events here, and no longer to the old address. Once per server start. */
let hookReady: Promise<void> | null = null;
export function ensureConnectWebhook(stripe: Stripe) {
  hookReady ??= placeWebhook(stripe);
  return hookReady;
}

/** A hiccup is left for the next call to try again. */
async function quietly(fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
  } catch {
    hookReady = null;
  }
}

async function placeWebhook(stripe: Stripe): Promise<void> {
  try {
    const url = `${appBase()}${HOOK_PATH}`;
    if (!url.startsWith("https://")) return;
    const all = await stripe.webhookEndpoints.list({ limit: ENDPOINTS_PAGE });
    const found = all.data.find((w) => w.url === url && w.status === "enabled");
    if (found && !CONNECT_EVENTS.every((e) => found.enabled_events.includes(e))) await stripe.webhookEndpoints.update(found.id, { enabled_events: CONNECT_EVENTS });
    if (!found) await stripe.webhookEndpoints.create({ url, enabled_events: CONNECT_EVENTS, connect: true, description: "Claritia form payments" });
    const old = all.data.find((w) => w.url === `${appBase()}${OLD_HOOK_PATH}`);
    if (old) await stripe.webhookEndpoints.del(old.id);
  } catch (e) {
    hookReady = null;
    throw e;
  }
}

/** Where an owner goes to connect (or finish connecting) the workspace's Stripe account; Stripe sends them back to Apps. */
export async function connectLink(rpc: Rpc, stripe: Stripe, ws: string, existing: string | null): Promise<string> {
  await quietly(() => ensureConnectWebhook(stripe));
  let account = existing;
  if (!account) {
    const a = await stripe.accounts.create({ type: "standard", metadata: { workspace_id: ws } }, { idempotencyKey: `connect-${ws}` });
    account = a.id;
    const { error } = await rpc("payment_account_set", { p_ws: ws, p_account: account, p_ready: !!a.charges_enabled });
    if (error) throw dbError(error);
  }
  const back = `${appBase()}/settings/sources`;
  const link = await stripe.accountLinks.create({ account, type: "account_onboarding", refresh_url: `${back}?stripe=retry`, return_url: `${back}?stripe=done` });
  return link.url;
}

/** Read the account's state from Stripe again (after onboarding) and keep whether it takes payments. */
export async function refreshAccount(rpc: Rpc, stripe: Stripe, ws: string, account: string): Promise<boolean> {
  const a = await stripe.accounts.retrieve(account);
  const { error } = await rpc("payment_account_set", { p_ws: ws, p_account: account, p_ready: !!a.charges_enabled });
  if (error) throw dbError(error);
  return !!a.charges_enabled;
}

export type HookResult = { ok: true; did: string } | { ok: false; reason: string };

/**
 * A webhook call. Anyone can post here, so only the event's id and account are read from the body; the event is
 * fetched back from Stripe on that account, which proves it's real. Only a form's payment (its submission in the
 * metadata) does anything; anything else, a paid meeting from before Scheduling was removed included, is skipped.
 */
export async function handleConnectWebhook(stripe: Stripe, rpc: Rpc, body: string): Promise<HookResult> {
  let raw: { id?: unknown; account?: unknown };
  try {
    raw = JSON.parse(body) as typeof raw;
  } catch {
    return { ok: false, reason: "Not JSON." };
  }
  if (typeof raw.id !== "string" || !EVENT_ID.test(raw.id)) return { ok: false, reason: "No event id." };
  if (typeof raw.account !== "string" || !ACCOUNT_ID.test(raw.account)) return { ok: true, did: "skipped" };
  const event = await stripe.events.retrieve(raw.id, {}, { stripeAccount: raw.account });
  const meta = (event.data.object as { metadata?: Record<string, string> | null }).metadata;
  if (!event.type.startsWith("checkout.session.") || !meta?.submission_id) return { ok: true, did: "skipped" };
  const db = serviceClient();
  const accountOf = async (ws: string) => ((await db?.from("payment_accounts").select("stripe_account").eq("workspace_id", ws).maybeSingle())?.data as { stripe_account?: string } | null)?.stripe_account ?? null;
  const did = await handleFormPayEvent(rpc, { type: event.type, account: raw.account, data: event.data as never }, accountOf);
  return { ok: true, did };
}

/**
 * Stripe › Disconnect: the workspace forgets its Stripe account (payment_account_disconnect, 171). There's no OAuth
 * grant to revoke: the account stays the team's own on Stripe. A hiccup is tried again with growing waits; the call
 * is safe to repeat. `wait` is for tests.
 */
export async function disconnectStripe(rpc: Rpc, ws: string, wait: (ms: number) => Promise<unknown> = pause, attempt = 0): Promise<void> {
  let message: string;
  try {
    const { error } = await rpc("payment_account_disconnect", { p_ws: ws });
    if (!error) return;
    message = error.message;
  } catch (e) {
    message = e instanceof Error ? e.message : String(e);
  }
  if (!TRANSIENT.test(message) || attempt >= DISCONNECT_TRIES - 1) throw new Error(message);
  await wait(DISCONNECT_WAIT_MS * WAIT_GROWTH ** attempt);
  return disconnectStripe(rpc, ws, wait, attempt + 1);
}
