import { stripeClient } from "@/lib/billing";
import { makeCoupon, stopCoupon, type CouponRow } from "@/lib/newsletters/paidServer";
import { accountFor } from "@/lib/newsletters/stripeAccount";
import { requireUser } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { isUuid } from "@/lib/uuid";
import { bad, fail } from "@/lib/http";

// Discount codes (docs/v4-ke.md, K15). POST { topicId, values: { code, kind, amount, months, ends_at, max_uses } }
// makes one: the owner saves it (coupon_save checks), then its coupon and promotion code are made on the team's own
// Stripe account; if Stripe fails it is removed again. POST { off: id } turns one off here and on Stripe.

const NOT_FOUND = 404;
const NOT_SET_UP = 503;
const STRIPE_DOWN = 502;

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const b = (await request.json().catch(() => ({}))) as { topicId?: unknown; values?: unknown; off?: unknown };
  const db = serviceClient();
  const stripe = stripeClient();
  if (!db || !stripe) return bad("Payments aren't set up on the server.", NOT_SET_UP);
  if (typeof b.off === "string" && isUuid(b.off)) {
    const off = await auth.sb.rpc("coupon_off", { p_id: b.off });
    if (off.error) return fail(off.error);
    const r = off.data as { stripe_promo: string | null; account: string | null };
    if (r.stripe_promo && r.account) {
      try {
        await stopCoupon(stripe, r.account, r.stripe_promo);
      } catch {
        return bad("Stripe didn't answer. Try again in a moment.", STRIPE_DOWN);
      }
    }
    return Response.json({ ok: true });
  }
  const topic = typeof b.topicId === "string" && isUuid(b.topicId) ? b.topicId : null;
  if (!topic || !b.values || typeof b.values !== "object") return bad("Newsletter not found.", NOT_FOUND);
  const acct = await accountFor(db, topic);
  if (!acct) return bad("Connect Stripe first.");
  const saved = await auth.sb.rpc("coupon_save", { p_topic: topic, p_values: b.values });
  if (saved.error) return fail(saved.error);
  const row = saved.data as CouponRow;
  try {
    const made = await makeCoupon(stripe, acct.account, row, acct.currency);
    await db.rpc("coupon_stripe", { p_id: row.id, p_coupon: made.coupon, p_promo: made.promo });
  } catch {
    await auth.sb.rpc("coupon_off", { p_id: row.id });
    return bad("Stripe didn't answer. Try again in a moment.", STRIPE_DOWN);
  }
  return Response.json({ ok: true, id: row.id });
}
