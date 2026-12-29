import { bodyOf } from "@/lib/body";
import { ensureWebhook, isPaidPlan, startCheckout, stripeClient } from "@/lib/billing";
import { cleanPacks, isInterval } from "@/lib/plans";
import { requireUser, roleIn } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { fail } from "@/lib/http";

/**
 * Start a Stripe checkout for a paid plan, monthly or yearly, with the plan line and any packs picked. Only the
 * workspace's owner can. Free days left in the trial stay free (freeUntil in src/lib/plans.ts). Returns the checkout
 * page's address. A workspace already paying changes plan with /api/billing/change instead.
 */
export async function POST(request: Request) {
  const auth = await requireUser(request, { fresh: true });
  if ("denied" in auth) return auth.denied;
  const { user } = auth;
  const body = (await bodyOf(request)) as { workspaceId?: unknown; plan?: unknown; interval?: unknown; packs?: unknown };
  if (typeof body.workspaceId !== "string" || !isPaidPlan(body.plan)) return Response.json({ error: "Select a plan." }, { status: 400 });
  const plan = body.plan;
  const interval = isInterval(body.interval) ? body.interval : "month";

  const stripe = stripeClient();
  const admin = serviceClient();
  if (!stripe || !admin) return Response.json({ error: "Billing isn't configured yet." }, { status: 503 });

  if ((await roleIn(auth, body.workspaceId, { fresh: true })) !== "owner") return Response.json({ error: "Only the workspace owner can change the plan." }, { status: 403 });
  try {
    await ensureWebhook(stripe);
    const session = await startCheckout(stripe, admin, { ws: body.workspaceId, email: user.email, plan, interval, packs: cleanPacks(body.packs) });
    if (!session) return Response.json({ error: "This workspace already has a plan. Change it from Billing." }, { status: 409 });
    return Response.json({ url: session.url });
  } catch (e) {
    return fail(e, 500);
  }
}
