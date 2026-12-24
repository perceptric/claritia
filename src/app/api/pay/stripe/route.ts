import { stripeClient } from "@/lib/billing";
import { connectLink, disconnectStripe, refreshAccount } from "@/lib/pay/stripe";
import { requireUser, roleIn } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { isUuid } from "@/lib/uuid";
import { bad } from "@/lib/http";

// A workspace's Stripe account for payment blocks on forms (Connect Standard), for owners:
//   POST { workspaceId, action: "connect" } → { url }: Stripe's page to connect or finish connecting the account.
//   POST { workspaceId, action: "refresh" } → { ready }: read the account again after Stripe sends them back.
//   POST { workspaceId, action: "disconnect" } → { ok }: forget the account. Safe to repeat.

const UNAVAILABLE = 503;
const NOT_FOUND = 404;
const FORBIDDEN = 403;
const BAD_GATEWAY = 502;

type Body = { workspaceId?: unknown; action?: unknown };

async function readBody(request: Request): Promise<Body> {
  try {
    return (await request.json()) as Body;
  } catch {
    return {};
  }
}

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const body = await readBody(request);
  const ws = typeof body.workspaceId === "string" && isUuid(body.workspaceId) ? body.workspaceId : null;
  if (!ws) return bad("Workspace not found.", NOT_FOUND);
  const role = await roleIn(auth, ws, { fresh: true });
  if (!role) return bad("Workspace not found.", NOT_FOUND);
  if (role !== "owner") return bad("Only workspace owners can connect payments.", FORBIDDEN);
  const db = serviceClient();
  if (!db) return bad("Payments aren't available on the server.", UNAVAILABLE);
  const rpc = (fn: string, args: Record<string, unknown>) => db.rpc(fn, args);
  if (body.action === "disconnect") {
    try {
      await disconnectStripe(rpc, ws);
    } catch {
      return bad("Couldn't disconnect Stripe. Try again in a moment.", UNAVAILABLE);
    }
    return Response.json({ ok: true });
  }
  const stripe = stripeClient();
  if (!stripe) return bad("Payments aren't available on the server.", UNAVAILABLE);
  const { data: acct } = await db.from("payment_accounts").select("stripe_account").eq("workspace_id", ws).maybeSingle();
  const account = (acct as { stripe_account: string } | null)?.stripe_account ?? null;
  try {
    if (body.action === "connect") return Response.json({ url: await connectLink(rpc, stripe, ws, account) });
    if (body.action === "refresh") return Response.json({ ready: account ? await refreshAccount(rpc, stripe, ws, account) : false });
    return bad("Bad request.");
  } catch {
    return bad("Stripe didn't respond. Try again in a moment.", BAD_GATEWAY);
  }
}
