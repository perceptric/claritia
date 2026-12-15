// What the tip, gift and shop routes share (docs/v4-ke.md, K15): who the newsletter is, a posted email made safe,
// rate limits per address, and Checkout on the team's own Stripe account. Stripe is reached only through
// paidServer.ts, so tests mock it there.

import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanEmail } from "../email/address.ts";
import { allowed, clientIp } from "../forms/server.ts";

export type PayInfo = { topic_id: string; slug: string; name: string; logo_url: string | null; archive_on: boolean; currency: string; account: string | null };
export const PAY_DOWN = 502;
const PER_IP = 8;

/** The newsletter as the pay pages need it, or null when it can't take money now. */
export async function payInfo(db: SupabaseClient, slug: string): Promise<PayInfo | null> {
  const info = (await db.rpc("tip_info", { p_slug: slug })).data as PayInfo | null;
  return info?.account ? info : null;
}

/** A posted address, cleaned, or null for a bot, a bad address or too many tries from one place. */
export function postedEmail(request: Request, form: URLSearchParams, field = "email", bucket = "nl-pay"): { email: string; clean: string; class: string | null } | null {
  if (form.get("website") || !allowed(`${bucket}:${clientIp(request)}`, PER_IP)) return null;
  const e = cleanEmail((form.get(field) ?? "").trim().toLowerCase());
  return "rejected" in e ? null : { email: e.raw, clean: e.clean, class: e.class };
}

export const whoOf = (i: { name: string; logo_url: string | null; slug: string }) => ({ name: i.name, logo_url: i.logo_url, slug: i.slug });
