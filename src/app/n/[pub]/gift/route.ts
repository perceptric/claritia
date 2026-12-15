import { serviceClient } from "@/lib/serviceClient";
import { stripeClient } from "@/lib/billing";
import { linkBase } from "@/lib/email/render";
import { money } from "@/components/app/emails/newsletter/data";
import { oneTimeCheckout } from "@/lib/newsletters/paidServer";
import { giftCents, GIFT_MONTHS } from "@/lib/newsletters/growth";
import { giftPage } from "@/lib/newsletters/growPages";
import { notePage } from "@/lib/newsletters/archive";
import { postedEmail, whoOf, PAY_DOWN } from "@/lib/newsletters/oneTime";
import { notice, readForm, seeOther, NO_STORE, NOT_FOUND, BAD } from "@/lib/newsletters/readerRoutes";
import type { Plans } from "@/lib/newsletters/paid";

// A gift (docs/v4-ke.md, K15): 1, 3, 6 or 12 months for someone else. The buyer pays once through Checkout on the
// team's own Stripe account; the webhook marks it paid (gift_paid) and the recipient gets a claim link by email.

type Info = { topic_id: string; slug: string; name: string; logo_url: string | null; account: string | null; plans: Plans | null };
const NOTE_MAX = 500;

async function load(slug: string) {
  const db = serviceClient();
  const info = db ? ((await db.rpc("paid_checkout_info", { p_slug: slug })).data as Info | null) : null;
  return db && info?.account && info.plans?.paid_on && giftCents(info.plans, 1) ? { db, info, plans: info.plans, account: info.account } : null;
}

const off = () => notice(NOT_FOUND, "Not available", "This newsletter doesn't sell gifts.");
const priceOf = (p: Plans) => (m: number) => money(giftCents(p, m) ?? 0, p.currency);

export async function GET(request: Request, { params }: { params: Promise<{ pub: string }> }) {
  const { pub } = await params;
  const found = await load(pub);
  if (!found) return off();
  if (new URL(request.url).searchParams.get("done")) return new Response(notePage("Gift sent", "They'll get an email to claim it."), { headers: NO_STORE });
  return new Response(giftPage(linkBase(), whoOf(found.info), { price: priceOf(found.plans) }), { headers: NO_STORE });
}

export async function POST(request: Request, { params }: { params: Promise<{ pub: string }> }) {
  const { pub } = await params;
  const found = await load(pub);
  const stripe = stripeClient();
  if (!found || !stripe) return off();
  const { db, info, plans, account } = found;
  const base = linkBase();
  const form = await readForm(request);
  const months = Number(form.get("months"));
  const again = (error: string) => new Response(giftPage(base, whoOf(info), { price: priceOf(plans), error }), { status: BAD, headers: NO_STORE });
  if (!(GIFT_MONTHS as readonly number[]).includes(months)) return again("Pick how long.");
  const buyer = postedEmail(request, form, "email", "nl-gift");
  const to = buyer ? postedEmail(request, form, "to", "nl-gift-to") : null;
  if (!buyer || !to) return again("Enter both email addresses.");
  const started = await db.rpc("gift_start", { p_slug: info.slug, p_months: months, p_buyer: buyer.clean, p_to: { email: to.email, email_clean: to.clean, email_class: to.class }, p_note: (form.get("note") ?? "").slice(0, NOTE_MAX) });
  const gift = started.data as { id: string; amount_cents: number; currency: string } | null;
  if (started.error || !gift) return again("That didn't work. Try again.");
  const back = `${base}/n/${info.slug}/gift`;
  try {
    const url = await oneTimeCheckout(stripe, account, { kind: "newsletter_gift", name: `${months === 1 ? "1 month" : `${months} months`} of ${info.name}`, cents: gift.amount_cents, currency: gift.currency, email: buyer.email, meta: { gift_id: gift.id, topic_id: info.topic_id }, successUrl: `${back}?done=1`, cancelUrl: back });
    return seeOther(url);
  } catch {
    return notice(PAY_DOWN, "Payments didn't answer", "Try again in a moment.");
  }
}
