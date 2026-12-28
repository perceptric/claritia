import { bodyOf } from "@/lib/body";
import { appBase, ensureProducts, ensureWebhook, isPaidPlan, linesFor, stripeClient } from "@/lib/billing";
import { cleanPacks, isInterval } from "@/lib/plans";
import { requireUser, roleIn } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { fail } from "@/lib/http";

/**
 * Start a Stripe checkout for a paid plan, monthly or yearly, with the plan line and any email packs picked. Only the
 * workspace's owner can. Returns the checkout page's address. A workspace already paying changes plan with
 * /api/billing/change instead.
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

  // One Stripe customer per workspace, made on the first checkout. Read with the role; used only for the owner.
  const [role, { data: billing }] = await Promise.all([
    roleIn(auth, body.workspaceId, { fresh: true }),
    admin.from("workspace_billing").select("stripe_customer_id, stripe_subscription_id, plan").eq("workspace_id", body.workspaceId).maybeSingle(),
  ]);
  if (role !== "owner") return Response.json({ error: "Only the workspace owner can change the plan." }, { status: 403 });
  if (billing?.stripe_subscription_id && billing.plan !== "trial") return Response.json({ error: "This workspace already has a plan. Change it from Billing." }, { status: 409 });
  let customer = billing?.stripe_customer_id as string | undefined;
  if (!customer) {
    const made = await stripe.customers.create({ email: user.email, metadata: { workspace_id: body.workspaceId } });
    customer = made.id;
    const { error } = await admin.from("workspace_billing").upsert({ workspace_id: body.workspaceId, stripe_customer_id: customer }, { onConflict: "workspace_id" });
    if (error) return fail(error, 500);
  }

  const [products] = await Promise.all([ensureProducts(stripe), ensureWebhook(stripe)]);
  const base = appBase();
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer,
    client_reference_id: body.workspaceId,
    line_items: linesFor(products, plan, interval, cleanPacks(body.packs)),
    subscription_data: { metadata: { workspace_id: body.workspaceId, plan, interval } },
    allow_promotion_codes: true,
    success_url: `${base}/settings/billing?billing=done`,
    cancel_url: `${base}/settings/billing`,
  });
  return Response.json({ url: session.url });
}
