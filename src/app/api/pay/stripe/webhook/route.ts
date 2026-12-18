import { stripeClient } from "@/lib/billing";
import { handleConnectWebhook } from "@/lib/pay/stripe";
import { serviceClient } from "@/lib/serviceClient";

const BAD_REQUEST = 400;
const UNAVAILABLE = 503;
const TRY_AGAIN = 500;

/**
 * Stripe tells us about form payments on the workspaces' connected accounts: checkout paid, expired or failed, and
 * accounts that can now take payments. Each event is checked by fetching it back from Stripe on its account. A 500
 * makes Stripe send it again later.
 */
export async function POST(request: Request) {
  const stripe = stripeClient();
  const db = serviceClient();
  if (!stripe || !db) return Response.json({ error: "Payments aren't set up." }, { status: UNAVAILABLE });
  let body: string;
  try {
    body = await request.text();
  } catch {
    return Response.json({ error: "Bad request." }, { status: BAD_REQUEST });
  }
  try {
    const result = await handleConnectWebhook(stripe, (fn, args) => db.rpc(fn, args), body);
    return Response.json(result, { status: result.ok ? 200 : BAD_REQUEST });
  } catch {
    return Response.json({ error: "Try again." }, { status: TRY_AGAIN });
  }
}
