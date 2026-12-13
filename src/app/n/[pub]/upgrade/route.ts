import { serviceClient } from "@/lib/serviceClient";
import { stripeClient } from "@/lib/billing";
import { linkBase } from "@/lib/email/render";
import { money } from "@/components/app/emails/newsletter/data";
import { isPlan, offered, PLAN_EVERY, PLAN_WORDS, priceOf, centsOf, type Plans } from "@/lib/newsletters/paid";
import { manageLink, upgradeCheckout } from "@/lib/newsletters/paidServer";
import { paidAlreadyPage, upgradePage } from "@/lib/newsletters/postPage";
import { esc } from "@/lib/newsletters/archive";
import { formKey, safeNext } from "@/lib/newsletters/reader";
import { currentReader, formSession, notice, readForm, seeOther, sendConfirm, withNote, NO_STORE, NOT_FOUND, type SignupInfo, type SubscribeAnswer } from "@/lib/newsletters/readerRoutes";
import { cleanEmail } from "@/lib/email/address";
import { allowed, clientIp } from "@/lib/forms/server";

type Db = NonNullable<ReturnType<typeof serviceClient>>;

// Paying for a newsletter (docs/newsletter-v3-plan.md, Paid): /n/<slug>/upgrade lists the plans; a signed-in reader
// pays as themselves, anyone else types their address first. Each plan's button opens Stripe Checkout on the team's
// own account, and the webhook moves the reader to paid. A paying reader gets Stripe's page to manage their plan.

const STRIPE_DOWN = 502;
type Info = { topic_id: string; workspace_id: string; slug: string; name: string; logo_url: string | null; account: string | null; plans: Plans | null };

async function load(slug: string) {
  const db = serviceClient();
  const info = db ? ((await db.rpc("paid_checkout_info", { p_slug: slug })).data as Info | null) : null;
  return db && info ? { db, info } : null;
}

const pubOf = (i: Info) => ({ slug: i.slug, name: i.name, description: null, logo_url: i.logo_url });
const off = () => notice(NOT_FOUND, "Not available", "This newsletter doesn't take paid subscriptions.");

export async function GET(request: Request, { params }: { params: Promise<{ pub: string }> }) {
  const { pub } = await params;
  const found = await load(pub);
  const plans = offered(found?.info.plans ?? null);
  if (!found || !found.info.account || !plans.length) return off();
  const { db, info } = found;
  const base = linkBase();
  const next = safeNext(info.slug, new URL(request.url).searchParams.get("next"));
  const signed = await currentReader(db, info.slug, request);
  const key = signed ? formKey(signed.session) : "";
  if (signed?.reader.paid) {
    const sub = await db.from("paid_subscriptions").select("stripe_customer").eq("topic_id", info.topic_id).eq("contact_id", signed.reader.contact_id).maybeSingle();
    const canManage = !!(sub.data as { stripe_customer: string | null } | null)?.stripe_customer;
    return new Response(paidAlreadyPage(base, pubOf(info), { key, next, canManage }), { headers: NO_STORE });
  }
  const p = info.plans!;
  const list = plans.map((plan) => ({ plan, label: PLAN_WORDS[plan], price: money(centsOf(p, plan) ?? 0, p.currency), every: PLAN_EVERY[plan] }));
  return new Response(upgradePage(base, pubOf(info), { plans: list, key, next, askEmail: !signed }), { headers: NO_STORE });
}

type Who = { email: string; contact_id: string };
const PER_IP = 5;

async function signedIn(db: Db, slug: string, session: string): Promise<Who | null> {
  return (await db.rpc("reader_email", { p_slug: slug, p_session: session })).data as Who | null;
}

/** Someone not signed in types their address: they join the newsletter (as from its site) and pay as that reader.
 * Paying makes them subscribed; with double opt-in they also get the confirm email. */
async function byEmail(db: Db, slug: string, request: Request, form: URLSearchParams): Promise<Who | null> {
  if (form.get("website") || !allowed(`nl-pay:${clientIp(request)}`, PER_IP)) return null;
  const email = cleanEmail((form.get("email") ?? "").trim().toLowerCase());
  if ("rejected" in email) return null;
  const { data } = await db.rpc("newsletter_subscribe", { p_slug: slug, p_email: { email: email.raw, email_clean: email.clean, email_class: email.class }, p_source: "archive", p_from: {} });
  const r = data as SubscribeAnswer | null;
  if (!r?.contact_id) return null;
  const words = (await db.rpc("newsletter_signup_info", { p_slug: slug })).data as SignupInfo | null;
  if (words) await sendConfirm(db, linkBase(), r, words);
  return { email: email.raw, contact_id: r.contact_id };
}

export async function POST(request: Request, { params }: { params: Promise<{ pub: string }> }) {
  const { pub } = await params;
  const found = await load(pub);
  const stripe = stripeClient();
  if (!found || !found.info.account || !found.info.plans || !stripe) return off();
  const { db, info } = found;
  const account = found.info.account;
  const prices = found.info.plans;
  const base = linkBase();
  const form = await readForm(request);
  const next = safeNext(info.slug, form.get("next"));
  const session = formSession(request, form);
  const back = `${base}/n/${info.slug}/upgrade?next=${encodeURIComponent(next)}`;
  const who = session ? await signedIn(db, info.slug, session) : await byEmail(db, info.slug, request, form);
  if (!who) return seeOther(back);
  try {
    if (form.get("manage")) {
      const sub = await db.from("paid_subscriptions").select("stripe_customer").eq("topic_id", info.topic_id).eq("contact_id", who.contact_id).maybeSingle();
      const customer = (sub.data as { stripe_customer: string | null } | null)?.stripe_customer;
      return customer ? seeOther(await manageLink(stripe, account, customer, `${base}${next}`)) : seeOther(back);
    }
    const plan = form.get("plan");
    const price = isPlan(plan) ? priceOf(prices, plan) : null;
    if (!isPlan(plan) || !price) return seeOther(back);
    const url = await upgradeCheckout(stripe, account, { topic: info.topic_id, contact: who.contact_id, plan, price, email: who.email, successUrl: `${base}${withNote(next, "paid")}`, cancelUrl: back });
    return seeOther(url);
  } catch {
    return notice(STRIPE_DOWN, "Payments didn't answer", "Try again in a moment.", `<a class="btn" href="${esc(back)}">Back</a>`);
  }
}
