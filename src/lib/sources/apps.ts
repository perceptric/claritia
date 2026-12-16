// Ecommerce, sign-in and website tools (docs/audienceful-gaps-plan.md G3 to G5). Each turns its webhooks into Intake
// rows: the person, whether the tool says they agreed to marketing email or opted out, and the App event a workflow
// can start on. app_intake (186) saves them: the contact, the list picked on the connection, a suppression for an
// opt-out, and the event. Consent only ever comes from the tool's own marketing field: an order, a signup or a form
// fill alone never turns it on.

import type { Connector, Ctx, HookEvent, HookRequest, Intake } from "./types.ts";
import { hmac, same } from "../sign.ts";

/** Shopify's Admin API version these calls are written for. */
export const SHOPIFY_API = "2025-01";
/** Signatures older than this are refused (Stripe, Svix, Ghost). */
const MAX_AGE_S = 300;
const MS_PER_S = 1000;
const CENTS = 100;
const SHOPIFY_PAGE = 250;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/; // one @, a dot after it, no spaces

type Obj = Record<string, unknown>;
/** A row before its email is checked. */
type Draft = Omit<Partial<Intake>, "email"> & { email?: unknown };
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : typeof v === "number" ? String(v) : null);
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const isEmail = (v: unknown): v is string => typeof v === "string" && EMAIL_RE.test(v.trim());
const ageOk = (seconds: number) => Number.isFinite(seconds) && Math.abs(Date.now() / MS_PER_S - seconds) <= MAX_AGE_S;

/** One event, or none when there's no email to key it on. */
function one(dedupe: string, row: Draft): HookEvent[] {
  if (!isEmail(row.email)) return [];
  const email = row.email.trim();
  const intake: Intake = { ...row, email };
  return [{ dedupe, object: "contacts", id: email.toLowerCase(), intake }];
}

/** "Ada Lovelace" → first and last. */
function names(full: unknown): { first_name: string | null; last_name: string | null } {
  const s = str(full);
  if (!s) return { first_name: null, last_name: null };
  const [first, ...rest] = s.split(/\s+/); // words split on spaces
  return { first_name: first ?? null, last_name: rest.join(" ") || null };
}

const appOnly = { objects: ["contacts" as const], account: async () => ({ id: "", label: "" }), defaults: { contact: { email: "email" } } } satisfies Partial<Connector>;

// Shopify ---------------------------------------------------------------------------------------------------------

type ShopifyCustomer = { id?: number; email?: string; first_name?: string; last_name?: string; phone?: string; accepts_marketing?: boolean; email_marketing_consent?: { state?: string }; default_address?: { country_code?: string } };

/** Shopify's consent: subscribed is a yes, unsubscribed an opt-out; anything else doesn't say. */
export function shopifyConsent(c: ShopifyCustomer): { marketing: boolean | null; unsubscribed: boolean } {
  const state = c.email_marketing_consent?.state;
  if (state === "subscribed") return { marketing: true, unsubscribed: false };
  if (state === "unsubscribed") return { marketing: null, unsubscribed: true };
  if (state === undefined && c.accepts_marketing === true) return { marketing: true, unsubscribed: false };
  return { marketing: null, unsubscribed: false };
}

const shopifyPerson = (c: ShopifyCustomer): Draft => ({
  email: c.email,
  first_name: str(c.first_name),
  last_name: str(c.last_name),
  phone: str(c.phone),
  country: str(c.default_address?.country_code),
});

const shopDomain = (ctx: Ctx) => ctx.secret("shop").replace(/^https?:\/\//, "").replace(/\/.*$/, ""); // drop the scheme and any path
const shopApi = <T>(ctx: Ctx, path: string, init: RequestInit = {}) =>
  ctx.api<T>(`https://${shopDomain(ctx)}/admin/api/${SHOPIFY_API}/${path}`, { ...init, auth: false, headers: { "x-shopify-access-token": ctx.secret("token"), ...(init.headers ?? {}) } });

export const SHOPIFY_TOPICS = ["customers/create", "customers/update", "orders/create", "checkouts/create"] as const;

export const shopify: Connector = {
  ...appOnly,
  kind: "shopify",
  async account(ctx) {
    const d = await shopApi<{ shop?: { myshopify_domain?: string; name?: string } }>(ctx, "shop.json");
    return { id: d.shop?.myshopify_domain ?? shopDomain(ctx), label: d.shop?.name ?? shopDomain(ctx) };
  },
  /** The four webhooks, pointed at this connection's address. One already there is left as it is. */
  async setup(ctx, hookUrl) {
    for (const topic of SHOPIFY_TOPICS) {
      try {
        await shopApi(ctx, "webhooks.json", { method: "POST", body: JSON.stringify({ webhook: { topic, address: hookUrl, format: "json" } }) });
      } catch (e) {
        // 422: this address already has the topic.
        if ((e as { status?: number }).status !== 422) throw e;
      }
    }
  },
  verify: (req: HookRequest, secret: string) => same(req.headers.get("x-shopify-hmac-sha256") ?? "", hmac(secret, req.body, "base64")),
  parse(body, headers) {
    const b = obj(body);
    const topic = headers.get("x-shopify-topic") ?? "";
    const dedupe = `shopify:${headers.get("x-shopify-webhook-id") ?? `${topic}:${str(b.id)}:${str(b.updated_at)}`}`;
    if (topic === "customers/create" || topic === "customers/update") {
      const c = b as ShopifyCustomer;
      return one(dedupe, { ...shopifyPerson(c), ...shopifyConsent(c), event: topic === "customers/create" ? "shopify.customer" : undefined });
    }
    const customer = obj(b.customer) as ShopifyCustomer;
    const total = { total: Number(b.total_price ?? 0), currency: str(b.currency) };
    if (topic === "orders/create") {
      // An order says nothing about marketing email, so it never turns consent on.
      const data = { ...total, order: str(b.name), checkout: str(b.checkout_token) };
      return one(dedupe, { ...shopifyPerson(customer), email: b.email ?? customer.email, event: "shopify.order", data });
    }
    if (topic === "checkouts/create") {
      const token = str(b.token);
      if (!token) return [];
      return one(dedupe, { ...shopifyPerson(customer), email: b.email ?? customer.email, checkout: token, data: { ...total, url: str(b.abandoned_checkout_url) } });
    }
    return [];
  },
  /** Existing customers, oldest first, by id. */
  async backfill(ctx, cursor) {
    const since = cursor ?? "0";
    const d = await shopApi<{ customers?: ShopifyCustomer[] }>(ctx, `customers.json?limit=${SHOPIFY_PAGE}&since_id=${encodeURIComponent(since)}&order=id+asc`);
    const list = d.customers ?? [];
    const rows = list.filter((c) => isEmail(c.email)).map((c) => ({ ...shopifyPerson(c), ...shopifyConsent(c), email: String(c.email).trim(), backfill: true }));
    const last = list[list.length - 1]?.id;
    return { rows, cursor: list.length === SHOPIFY_PAGE && last ? String(last) : null };
  },
};

// Stripe customers (the Stripe connection's webhooks) -----------------------------------------------------------------

export function stripeVerify(req: HookRequest, secret: string): boolean {
  const parts = (req.headers.get("stripe-signature") ?? "").split(",").map((p) => p.split("=") as [string, string]);
  const t = parts.find(([k]) => k === "t")?.[1] ?? "";
  if (!ageOk(Number(t))) return false;
  const want = hmac(secret, `${t}.${req.body}`, "hex");
  return parts.some(([k, v]) => k === "v1" && same(v ?? "", want));
}

export function stripeParse(body: unknown): HookEvent[] {
  const b = obj(body);
  const o = obj(obj(b.data).object);
  const dedupe = `stripe:${str(b.id) ?? ""}`;
  if (b.type === "customer.created") return one(dedupe, { email: o.email, ...names(o.name), phone: str(o.phone), event: "stripe.customer" });
  if (b.type === "checkout.session.completed") {
    const c = obj(o.customer_details);
    const data = { total: Number(o.amount_total ?? 0) / CENTS, currency: str(o.currency) };
    return one(dedupe, { email: c.email ?? o.customer_email, ...names(c.name), phone: str(c.phone), event: "stripe.payment", data });
  }
  return [];
}

/** The webhook endpoint, made with the pasted key when it may; its signing secret comes back for the hook. */
export async function stripeSetup(ctx: Ctx, hookUrl: string): Promise<Record<string, string> | void> {
  const form = new URLSearchParams({ url: hookUrl, description: "Claritia" });
  for (const e of ["customer.created", "checkout.session.completed"]) form.append("enabled_events[]", e);
  try {
    const d = await ctx.api<{ secret?: string }>("https://api.stripe.com/v1/webhook_endpoints", { method: "POST", body: form.toString(), headers: { "content-type": "application/x-www-form-urlencoded" } });
    if (d.secret) return { hook_secret: d.secret };
  } catch {
    // A read-only key can't make endpoints: customers still come in on the scheduled pull.
  }
}

// Sign-in tools ----------------------------------------------------------------------------------------------------

/** Svix (Clerk): "v1,<base64>" entries, signed over id.timestamp.body with the whsec_ key. */
export function svixVerify(req: HookRequest, secret: string): boolean {
  const id = req.headers.get("svix-id") ?? "";
  const ts = req.headers.get("svix-timestamp") ?? "";
  if (!id || !ageOk(Number(ts))) return false;
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64"); // the key after the whsec_ prefix
  const want = hmac(key, `${id}.${ts}.${req.body}`, "base64");
  return (req.headers.get("svix-signature") ?? "").split(" ").some((s) => same(s.split(",")[1] ?? "", want));
}

export const clerk: Connector = {
  ...appOnly,
  kind: "clerk",
  verify: svixVerify,
  parse(body, headers) {
    const b = obj(body);
    if (b.type !== "user.created") return [];
    const u = obj(b.data);
    const emails = (Array.isArray(u.email_addresses) ? u.email_addresses : []).map(obj);
    const primary = emails.find((e) => e.id === u.primary_email_address_id) ?? emails[0];
    return one(`clerk:${headers.get("svix-id") ?? str(u.id)}`, { email: primary?.email_address, first_name: str(u.first_name), last_name: str(u.last_name), event: "signup", data: { app: "clerk" } });
  },
};

export const auth0: Connector = {
  ...appOnly,
  kind: "auth0",
  parse(body) {
    // A log stream sends a list of log entries; "ss" is a successful signup. An Action posts { user } itself.
    if (Array.isArray(body)) {
      return body.map(obj).flatMap((l) => {
        const d = obj(l.data);
        if (d.type !== "ss") return [];
        return one(`auth0:${str(l.log_id) ?? str(d.log_id) ?? str(d.user_id)}`, { email: d.user_name ?? obj(d.details).email, event: "signup", data: { app: "auth0" } });
      });
    }
    const u = obj(obj(body).user ?? body);
    return one(`auth0:${str(u.user_id) ?? str(u.email)}`, { email: u.email, first_name: str(u.given_name), last_name: str(u.family_name), event: "signup", data: { app: "auth0" } });
  },
};

export const supabaseAuth: Connector = {
  ...appOnly,
  kind: "supabase_auth",
  parse(body) {
    const b = obj(body);
    if (b.type !== "INSERT" || b.table !== "users") return [];
    const r = obj(b.record);
    const meta = obj(r.raw_user_meta_data);
    const split = names(meta.full_name ?? meta.name);
    return one(`supabase_auth:${str(r.id)}`, { email: r.email, first_name: str(meta.first_name) ?? split.first_name, last_name: str(meta.last_name) ?? split.last_name, event: "signup", data: { app: "supabase" } });
  },
};

// Website tools ----------------------------------------------------------------------------------------------------

/** A form fill from a site builder: the email field, a name if there is one, the rest kept as answers. */
function siteFill(site: string, dedupe: string, data: Obj): HookEvent[] {
  const entries = Object.entries(data);
  const email = entries.find(([k, v]) => /e-?mail/i.test(k) && isEmail(v))?.[1] ?? entries.find(([, v]) => isEmail(v))?.[1]; // a field named email first
  const name = entries.find(([k]) => /^(full ?)?name$/i.test(k))?.[1]; // "name" or "full name"
  const answers = Object.fromEntries(entries.filter(([, v]) => typeof v === "string" || typeof v === "number").slice(0, 40));
  return one(dedupe, { email, ...names(name), event: "website.form", data: { site, answers } });
}

const fillId = (site: string, b: Obj, data: Obj) => `${site}:${str(b.submissionId) ?? str(data.submissionId) ?? str(b.id) ?? JSON.stringify(data).slice(0, 200)}`;

export const framer: Connector = {
  ...appOnly,
  kind: "framer",
  parse(body) {
    const b = obj(body);
    const data = Object.keys(obj(b.data)).length ? obj(b.data) : b;
    return siteFill("framer", fillId("framer", b, data), data);
  },
};

export const wix: Connector = {
  ...appOnly,
  kind: "wix",
  parse(body) {
    const b = obj(body);
    const data = obj(b.data);
    const fields = Object.keys(data).length ? data : b;
    return siteFill("wix", fillId("wix", b, fields), fields);
  },
};

/** Ghost: "sha256=<hex>, t=<ms>", signed over body + t. */
export function ghostVerify(req: HookRequest, secret: string): boolean {
  const parts = Object.fromEntries((req.headers.get("x-ghost-signature") ?? "").split(",").map((p) => p.trim().split("=") as [string, string]));
  const t = parts.t ?? "";
  if (!parts.sha256 || !ageOk(Number(t) / MS_PER_S)) return false;
  return same(parts.sha256, hmac(secret, `${req.body}${t}`, "hex"));
}

export const ghost: Connector = {
  ...appOnly,
  kind: "ghost",
  verify: ghostVerify,
  parse(body) {
    const m = obj(obj(obj(body).member).current);
    const newsletters = Array.isArray(m.newsletters) ? m.newsletters : [];
    // A member on one of the site's newsletters asked for its email.
    return one(`ghost:${str(m.id) ?? str(m.email)}`, { email: m.email, ...names(m.name), marketing: newsletters.length > 0 ? true : null, event: "signup", data: { app: "ghost" } });
  },
};

export const APP_CONNECTORS: Connector[] = [shopify, clerk, auth0, supabaseAuth, framer, wix, ghost];
