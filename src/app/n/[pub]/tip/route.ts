import { serviceClient } from "@/lib/serviceClient";
import { stripeClient } from "@/lib/billing";
import { linkBase } from "@/lib/email/render";
import { money } from "@/components/app/emails/newsletter/data";
import { oneTimeCheckout } from "@/lib/newsletters/paidServer";
import { centsFrom, MAX_TIP_CENTS, MIN_TIP_CENTS, TIP_CENTS } from "@/lib/newsletters/growth";
import { tipPage } from "@/lib/newsletters/growPages";
import { notePage } from "@/lib/newsletters/archive";
import { payInfo, postedEmail, whoOf, PAY_DOWN } from "@/lib/newsletters/oneTime";
import { notice, readForm, seeOther, NO_STORE, NOT_FOUND, BAD } from "@/lib/newsletters/readerRoutes";

// A tip (docs/v4-ke.md, K15): a set amount or any amount from $1 to $1,000, paid once through Checkout on the team's
// own Stripe account. The Connect webhook records it (paid.ts sessionValues, then tip_add).

const off = () => notice(NOT_FOUND, "Not available", "This newsletter doesn't take tips.");

export async function GET(request: Request, { params }: { params: Promise<{ pub: string }> }) {
  const { pub } = await params;
  const db = serviceClient();
  const info = db ? await payInfo(db, pub) : null;
  if (!info) return off();
  if (new URL(request.url).searchParams.get("done")) return new Response(notePage("Thank you", `Your tip keeps ${info.name} going.`), { headers: NO_STORE });
  return new Response(tipPage(linkBase(), whoOf(info), { money: (c) => money(c, info.currency) }), { headers: NO_STORE });
}

export async function POST(request: Request, { params }: { params: Promise<{ pub: string }> }) {
  const { pub } = await params;
  const db = serviceClient();
  const stripe = stripeClient();
  const info = db ? await payInfo(db, pub) : null;
  if (!info || !stripe || !info.account) return off();
  const base = linkBase();
  const form = await readForm(request);
  const picked = Number(form.get("cents"));
  const typed = centsFrom(form.get("other"));
  const cents = typed ?? ((TIP_CENTS as readonly number[]).includes(picked) ? picked : null);
  const who = postedEmail(request, form);
  const again = (error: string) => new Response(tipPage(base, whoOf(info), { money: (c) => money(c, info.currency), error }), { status: BAD, headers: NO_STORE });
  if (!cents || cents < MIN_TIP_CENTS || cents > MAX_TIP_CENTS) return again(`Pick an amount from ${money(MIN_TIP_CENTS, info.currency)} to ${money(MAX_TIP_CENTS, info.currency)}.`);
  if (!who) return again("Enter a valid email address.");
  const back = `${base}/n/${info.slug}/tip`;
  try {
    const url = await oneTimeCheckout(stripe, info.account, { kind: "newsletter_tip", name: `Tip for ${info.name}`, cents, currency: info.currency, email: who.email, meta: { topic_id: info.topic_id }, successUrl: `${back}?done=1`, cancelUrl: back });
    return seeOther(url);
  } catch {
    return notice(PAY_DOWN, "Payments didn't answer", "Try again in a moment.");
  }
}
