// Ecommerce, sign-in and website tools (docs/audienceful-gaps-plan.md G3 to G5, src/lib/sources/apps.ts): saved
// webhook bodies from each tool turn into the right person, consent and App event; each signature check passes for
// the real signature and fails for a changed body or an old one; an order never says yes to marketing email.
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { auth0, clerk, framer, ghost, ghostVerify, shopify, stripeParse, stripeVerify, supabaseAuth, svixVerify, wix } from "../src/lib/sources/apps.ts";
import { takesHooks } from "../src/lib/sources/hookKinds.ts";
import type { HookRequest } from "../src/lib/sources/types.ts";

const body = (name: string) => readFileSync(new URL(`./fixtures/apps/${name}.json`, import.meta.url), "utf8");
const json = (name: string) => JSON.parse(body(name)) as unknown;
const req = (raw: string, headers: Record<string, string>): HookRequest => ({ headers: new Headers(headers), body: raw, url: "https://app.test/api/hooks/x/y?t=1", method: "POST" });
const SECRET = "shpss_0123456789abcdef";
const now = () => Math.floor(Date.now() / 1000);
const OLD_S = 3600;

test("Shopify: a new customer with marketing consent, then an opt-out", () => {
  const created = shopify.parse!(json("shopify_customer_create"), new Headers({ "x-shopify-topic": "customers/create", "x-shopify-webhook-id": "w1" }));
  assert.equal(created.length, 1);
  assert.equal(created[0]!.dedupe, "shopify:w1");
  assert.deepEqual({ ...created[0]!.intake, data: undefined }, { email: "bob@biller.com", first_name: "Bob", last_name: "Biller", phone: null, country: "CA", marketing: true, unsubscribed: false, event: "shopify.customer", data: undefined });
  const left = shopify.parse!(json("shopify_customer_update_unsub"), new Headers({ "x-shopify-topic": "customers/update", "x-shopify-webhook-id": "w2" }));
  assert.equal(left[0]!.intake!.unsubscribed, true);
  assert.equal(left[0]!.intake!.marketing, null);
  assert.equal(left[0]!.intake!.event, undefined);
});

test("Shopify: an order never turns marketing on, even when the buyer ticked the box", () => {
  const [o] = shopify.parse!(json("shopify_order_create"), new Headers({ "x-shopify-topic": "orders/create", "x-shopify-webhook-id": "w3" }));
  assert.equal(o!.intake!.event, "shopify.order");
  assert.equal(o!.intake!.marketing, undefined);
  assert.deepEqual(o!.intake!.data, { total: 403, currency: "USD", order: "#9999", checkout: "cfd3c1a1b2" });
});

test("Shopify: a checkout carries its token for the hour check, and no event yet", () => {
  const [c] = shopify.parse!(json("shopify_checkout_create"), new Headers({ "x-shopify-topic": "checkouts/create", "x-shopify-webhook-id": "w4" }));
  assert.equal(c!.intake!.checkout, "cfd3c1a1b2");
  assert.equal(c!.intake!.event, undefined);
  assert.equal(c!.intake!.data!.url, "https://shop.example.com/checkouts/cfd3c1a1b2/recover");
});

test("Shopify: the signature is checked against the exact body", () => {
  const raw = body("shopify_order_create");
  const sig = createHmac("sha256", SECRET).update(raw).digest("base64");
  assert.equal(shopify.verify!(req(raw, { "x-shopify-hmac-sha256": sig }), SECRET), true);
  assert.equal(shopify.verify!(req(raw.replace("403.00", "1.00"), { "x-shopify-hmac-sha256": sig }), SECRET), false);
  assert.equal(shopify.verify!(req(raw, {}), SECRET), false);
});

test("Stripe: a new customer and a payment, signed; an old signature is refused", () => {
  const [c] = stripeParse(json("stripe_customer_created"));
  assert.deepEqual([c!.dedupe, c!.intake!.email, c!.intake!.first_name, c!.intake!.last_name, c!.intake!.event], ["stripe:evt_1NG8Du2eZvKYlo2CUI79vXWy", "jenny.rosen@example.com", "Jenny", "Rosen", "stripe.customer"]);
  const [p] = stripeParse(json("stripe_checkout_completed"));
  assert.deepEqual(p!.intake!.data, { total: 49, currency: "usd" });
  assert.equal(p!.intake!.marketing, undefined);
  const raw = body("stripe_customer_created");
  const sign = (t: number) => `t=${t},v1=${createHmac("sha256", "whsec_x").update(`${t}.${raw}`).digest("hex")}`;
  assert.equal(stripeVerify(req(raw, { "stripe-signature": sign(now()) }), "whsec_x"), true);
  assert.equal(stripeVerify(req(raw, { "stripe-signature": sign(now() - OLD_S) }), "whsec_x"), false);
  assert.equal(stripeVerify(req(`${raw} `, { "stripe-signature": sign(now()) }), "whsec_x"), false);
});

test("Clerk: user.created through Svix, with the primary email", () => {
  const raw = body("clerk_user_created");
  const key = Buffer.from("clerk-signing-key-0123456789").toString("base64");
  const ts = String(now());
  const sig = createHmac("sha256", Buffer.from(key, "base64")).update(`msg_1.${ts}.${raw}`).digest("base64");
  const headers = { "svix-id": "msg_1", "svix-timestamp": ts, "svix-signature": `v1,bad v1,${sig}` };
  assert.equal(svixVerify(req(raw, headers), `whsec_${key}`), true);
  assert.equal(svixVerify(req(raw, { ...headers, "svix-timestamp": String(now() - OLD_S) }), `whsec_${key}`), false);
  const [e] = clerk.parse!(JSON.parse(raw), new Headers(headers));
  assert.deepEqual([e!.dedupe, e!.intake!.email, e!.intake!.event], ["clerk:msg_1", "example@example.org", "signup"]);
});

test("Auth0: only successful signups from a log stream, and an Action's user", () => {
  const events = auth0.parse!(json("auth0_log_stream"), new Headers());
  assert.equal(events.length, 1);
  assert.equal(events[0]!.intake!.email, "ada@lovelace.dev");
  const [a] = auth0.parse!({ user: { user_id: "auth0|1", email: "kay@alan.dev", given_name: "Kay" } }, new Headers());
  assert.deepEqual([a!.dedupe, a!.intake!.first_name], ["auth0:auth0|1", "Kay"]);
});

test("Supabase Auth: an insert on auth.users, the name split", () => {
  const [e] = supabaseAuth.parse!(json("supabase_auth_insert"), new Headers());
  assert.deepEqual([e!.intake!.email, e!.intake!.first_name, e!.intake!.last_name, e!.intake!.event], ["grace@hopper.dev", "Grace", "Hopper", "signup"]);
  assert.deepEqual(supabaseAuth.parse!({ type: "UPDATE", table: "users", record: { email: "x@y.dev" } }, new Headers()), []);
});

test("Framer and Wix: a form submission with no consent; Ghost: a newsletter member is a yes", () => {
  const [f] = framer.parse!(json("framer_form"), new Headers());
  assert.deepEqual([f!.intake!.email, f!.intake!.first_name, f!.intake!.event, f!.intake!.marketing], ["alan@bletchley.dev", "Alan", "website.form", undefined]);
  const [w] = wix.parse!(json("wix_automation"), new Headers());
  assert.deepEqual([w!.dedupe, w!.intake!.email, w!.intake!.first_name], ["wix:0b6e1c5e-1", "linus@kernel.dev", "Linus"]);
  const [g] = ghost.parse!(json("ghost_member_added"), new Headers());
  assert.equal(g!.intake!.marketing, true);
  const raw = body("ghost_member_added");
  const t = String(Date.now());
  const sig = createHmac("sha256", "gsecret").update(`${raw}${t}`).digest("hex");
  assert.equal(ghostVerify(req(raw, { "x-ghost-signature": `sha256=${sig}, t=${t}` }), "gsecret"), true);
  assert.equal(ghostVerify(req(raw, { "x-ghost-signature": `sha256=${sig}, t=${Number(t) - OLD_S * 1000}` }), "gsecret"), false);
});

test("a body with no email is dropped", () => {
  assert.deepEqual(framer.parse!({ Name: "No Email" }, new Headers()), []);
  assert.deepEqual(stripeParse({ id: "evt_x", type: "customer.created", data: { object: { email: null } } }), []);
});

test("the new tools take webhooks; the guide-only ones don't", () => {
  for (const k of ["shopify", "stripe", "clerk", "auth0", "supabase_auth", "framer", "wix", "ghost"]) assert.equal(takesHooks(k), true, k);
  for (const k of ["wordpress", "squarespace", "hubspot"]) assert.equal(takesHooks(k), false, k);
});
