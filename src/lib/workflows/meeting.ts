import type { SupabaseClient } from "@supabase/supabase-js";
import { readToken } from "../email/track.ts";
import { reportsBooking } from "../studio/calendar.ts";

// The page an email's calendar link opens (docs/b2b-workflows.md): the team's own calendar, with the reader's name and
// email filled in. It knows who they are from a signed token, so nobody can book as someone else. Server only.

export type Meeting = { url: string; workspace_id: string; contact_id: string; email: string; first_name: string | null; last_name: string | null; team: string | null; logo: string | null };

/** What a token opens, or null: not ours, an email of another kind, or a workflow that no longer ends on a booking. */
export async function meetingOf(db: SupabaseClient, token: string): Promise<(Meeting & { message: string }) | null> {
  let t: ReturnType<typeof readToken> = null;
  try {
    t = readToken(token);
  } catch {
    t = null;
  }
  if (t?.kind !== "meet") return null;
  const { data, error } = await db.rpc("followup_meeting", { p_message: t.message, p_link: t.link });
  const m = data as Meeting | null;
  return !error && m && typeof m.url === "string" && reportsBooking(m.url) ? { ...m, message: t.message } : null;
}
