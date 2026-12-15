import { serviceClient } from "@/lib/serviceClient";
import { stripeClient } from "@/lib/billing";
import { linkBase } from "@/lib/email/render";
import { money } from "@/components/app/emails/newsletter/data";
import { oneTimeCheckout } from "@/lib/newsletters/paidServer";
import { productCents } from "@/lib/newsletters/growth";
import { shopPage, type ShopProduct } from "@/lib/newsletters/growPages";
import { notePage } from "@/lib/newsletters/archive";
import { postedEmail, PAY_DOWN } from "@/lib/newsletters/oneTime";
import { notice, readForm, seeOther, NO_STORE, NOT_FOUND, BAD } from "@/lib/newsletters/readerRoutes";

// A digital product's page (docs/v4-ke.md, K15): pay once through Checkout on the team's own Stripe account; the
// webhook records the sale (product_sold), tags the buyer bought:<product> and emails a download link.

type Found = { id: string; topic_id: string; slug: string; name: string; logo_url: string | null; product: ShopProduct; account: string | null };
const off = () => notice(NOT_FOUND, "Not found", "This product isn't here.");

async function load(pub: string, product: string) {
  const db = serviceClient();
  const f = db ? ((await db.rpc("product_public", { p_slug: pub, p_product: product })).data as Found | null) : null;
  return db && f?.account ? { db, f, account: f.account } : null;
}

export async function GET(request: Request, { params }: { params: Promise<{ pub: string; product: string }> }) {
  const { pub, product } = await params;
  const found = await load(pub, product);
  if (!found) return off();
  const { f } = found;
  if (new URL(request.url).searchParams.get("done")) return new Response(notePage("Thank you", "Your download link is on its way by email."), { headers: NO_STORE });
  return new Response(shopPage(linkBase(), f, f.product, { money: (c) => money(c, f.product.currency) }), { headers: NO_STORE });
}

export async function POST(request: Request, { params }: { params: Promise<{ pub: string; product: string }> }) {
  const { pub, product } = await params;
  const found = await load(pub, product);
  const stripe = stripeClient();
  if (!found || !stripe) return off();
  const { f, account } = found;
  const base = linkBase();
  const form = await readForm(request);
  const cents = productCents(f.product, form.get("amount"));
  const again = (error: string) => new Response(shopPage(base, f, f.product, { money: (c) => money(c, f.product.currency), error }), { status: BAD, headers: NO_STORE });
  if (!cents) return again(f.product.min_cents ? `Pay at least ${money(f.product.min_cents, f.product.currency)}.` : "Enter an amount.");
  const who = postedEmail(request, form, "email", "nl-shop");
  if (!who) return again("Enter a valid email address.");
  const back = `${base}/n/${f.slug}/shop/${f.product.slug}`;
  try {
    const url = await oneTimeCheckout(stripe, account, { kind: "newsletter_product", name: f.product.name, cents, currency: f.product.currency, email: who.email, meta: { product_id: f.id, topic_id: f.topic_id }, successUrl: `${back}?done=1`, cancelUrl: back });
    return seeOther(url);
  } catch {
    return notice(PAY_DOWN, "Payments didn't answer", "Try again in a moment.");
  }
}
