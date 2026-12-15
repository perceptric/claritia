// The team's own Stripe account for a newsletter (Stripe Connect, docs/newsletter-v3-plan.md, Paid), read with the
// service client after the signed-in member's own call has passed its checks.

import type { SupabaseClient } from "@supabase/supabase-js";

export async function accountFor(db: SupabaseClient, topic: string): Promise<{ account: string; currency: string } | null> {
  const pub = (await db.from("publications").select("workspace_id").eq("topic_id", topic).maybeSingle()).data as { workspace_id: string } | null;
  if (!pub) return null;
  const acct = (await db.from("payment_accounts").select("stripe_account, ready").eq("workspace_id", pub.workspace_id).maybeSingle()).data as { stripe_account: string; ready: boolean } | null;
  const plan = (await db.from("publication_plans").select("currency").eq("topic_id", topic).maybeSingle()).data as { currency: string } | null;
  return acct?.ready ? { account: acct.stripe_account, currency: plan?.currency ?? "usd" } : null;
}
