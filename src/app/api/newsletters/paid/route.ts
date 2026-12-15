import { stripeClient } from "@/lib/billing";
import { ensurePrices, type Tier } from "@/lib/newsletters/paidServer";
import type { Plans } from "@/lib/newsletters/paid";
import { requireUser } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { isUuid } from "@/lib/uuid";
import { bad, fail } from "@/lib/http";

// Paid plans for a newsletter (docs/newsletter-v3-plan.md, Grow): POST { topicId, values: { paid_on, currency,
// monthly_cents, yearly_cents, founding_cents, tier, perks, trial_days }, tiers?: [{ id?, name, monthly_cents,
// yearly_cents, perks }] } (204: up to 3 tiers above the base plan). The owner saves (publication_plans_save checks that); then, with
// paid on and Stripe connected, the product and prices are made on the workspace's own Stripe account.

const NOT_FOUND = 404;
const NOT_SET_UP = 503;
const STRIPE_DOWN = 502;

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const b = (await request.json().catch(() => ({}))) as { topicId?: unknown; values?: unknown; tiers?: unknown };
  const topic = typeof b.topicId === "string" && isUuid(b.topicId) ? b.topicId : null;
  if (!topic || !b.values || typeof b.values !== "object") return bad("Newsletter not found.", NOT_FOUND);
  const saved = await auth.sb.rpc("publication_plans_save", { p_topic: topic, p_values: b.values });
  if (saved.error) return fail(saved.error);
  const plans = saved.data as Plans;
  const tiersSaved = Array.isArray(b.tiers) ? await auth.sb.rpc("publication_tiers_save", { p_topic: topic, p_tiers: b.tiers }) : null;
  if (tiersSaved?.error) return fail(tiersSaved.error);
  const tiers = (tiersSaved?.data ?? (await auth.sb.from("publication_tiers").select("*").eq("topic_id", topic).order("rank")).data ?? []) as Tier[];
  if (!plans.paid_on) return Response.json({ ok: true });
  const db = serviceClient();
  const stripe = stripeClient();
  if (!db || !stripe) return bad("Payments aren't set up on the server.", NOT_SET_UP);
  const pub = await db.from("publications").select("workspace_id, topics(name)").eq("topic_id", topic).maybeSingle();
  const row = pub.data as { workspace_id: string; topics: { name: string } | null } | null;
  if (!row) return bad("Newsletter not found.", NOT_FOUND);
  const acct = await db.from("payment_accounts").select("stripe_account, ready").eq("workspace_id", row.workspace_id).maybeSingle();
  const account = acct.data as { stripe_account: string; ready: boolean } | null;
  if (!account?.ready) return bad("Connect Stripe first.");
  try {
    await ensurePrices(stripe, (fn, args) => db.rpc(fn, args), topic, row.topics?.name ?? "Newsletter", account.stripe_account, plans, tiers);
  } catch {
    return bad("Stripe didn't answer. Try again in a moment.", STRIPE_DOWN);
  }
  return Response.json({ ok: true });
}
