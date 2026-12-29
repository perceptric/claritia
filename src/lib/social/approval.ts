// Whether a social post on a campaign may go out: a piece with an approver waits for their OK. Asked before the social
// service is, since the database can only refuse the piece after the post is already scheduled there.

import type { SupabaseClient } from "@supabase/supabase-js";
import { dbError, UserError } from "../errors.ts";

export type Approval = { approver: string | null; approved_at: string | null };
/** Whether this post's campaign piece has an approver, and their OK. Null when the post isn't on a campaign. */
export async function approvalOf(db: SupabaseClient, ws: string, ref: string): Promise<Approval | null> {
  const { data, error } = await db.from("campaign_items").select("approver, approved_at").eq("workspace_id", ws).eq("app", "capybaroar").eq("ref", ref);
  if (error) throw dbError(error);
  const rows = (data ?? []) as Approval[];
  return rows.find((r) => r.approver && !r.approved_at) ?? rows[0] ?? null;
}
/** Throws while the approver hasn't said yes. */
export function mustBeApproved(a: Approval | null): void {
  if (a?.approver && !a.approved_at) throw new UserError("This piece needs approval first.");
}
