import { stripeClient } from "@/lib/billing";
import { giveFreeMonths } from "@/lib/newsletters/paidServer";
import { requireUser } from "@/lib/serverAuth";
import { isUuid } from "@/lib/uuid";
import { bad, fail } from "@/lib/http";

// Free months for a referrer who pays on Stripe (docs/v4-ke.md, K14): POST { topicId, contactId, step }. The member's
// own call reads what's due (referral_reward_stripe checks membership); the months go on the reader's plan on the
// team's own Stripe account, once per reward (idempotency key), then the reward is marked given.

const NOT_FOUND = 404;
const NOT_SET_UP = 503;
const STRIPE_DOWN = 502;
const STEP_MAX = 10_000;

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const b = (await request.json().catch(() => ({}))) as { topicId?: unknown; contactId?: unknown; step?: unknown };
  const step = Number(b.step);
  if (typeof b.topicId !== "string" || !isUuid(b.topicId) || typeof b.contactId !== "string" || !isUuid(b.contactId) || !Number.isInteger(step) || step < 1 || step > STEP_MAX) return bad("Reward not found.", NOT_FOUND);
  const stripe = stripeClient();
  if (!stripe) return bad("Payments aren't set up on the server.", NOT_SET_UP);
  const due = await auth.sb.rpc("referral_reward_stripe", { p_topic: b.topicId, p_contact: b.contactId, p_step: step });
  if (due.error) return fail(due.error);
  const r = due.data as { months: number; subscription: string; account: string | null } | null;
  if (!r?.account) return bad("This reward was given already.", NOT_FOUND);
  try {
    await giveFreeMonths(stripe, r.account, r.subscription, r.months, `${b.topicId}-${b.contactId}-${step}`);
  } catch {
    return bad("Stripe didn't answer. Try again in a moment.", STRIPE_DOWN);
  }
  const given = await auth.sb.rpc("referral_reward_given", { p_topic: b.topicId, p_contact: b.contactId, p_step: step, p_given: true });
  return given.error ? fail(given.error) : Response.json({ ok: true });
}
