import "server-only";
import { rpcOr } from "../rpcCompat.ts";
import type { serviceClient } from "../serviceClient.ts";
import { dbError } from "../errors.ts";

// Whether a workspace can send right now: a From address on a verified domain, and sending not paused. Read fresh
// every time, so a pause or a new From address counts at once (Settings › Sender's test, Share's Email the link).

type Db = NonNullable<ReturnType<typeof serviceClient>>;
export type Ready = { from_email: string | null; paused: boolean; verified: boolean };

/** With `from`, the address one email goes from in place of the workspace's own (a campaign's or its test's). */
export async function sendReady(db: Db, ws: string, from = ""): Promise<Ready> {
  const r = await rpcOr<Ready>((fn, args) => db.rpc(fn, args), "email_test_ready", { p_ws: ws }, async () => {
    const { data: s, error } = await db.from("send_settings").select("from_email, from_name, address, paused").eq("workspace_id", ws).maybeSingle();
    if (error) return { data: null, error };
    if (!s?.from_email) return { data: { from_email: null, paused: false, verified: false }, error: null };
    const { data: domain } = await db.rpc("verified_domain_for", { p_ws: ws, p_email: s.from_email });
    return { data: { from_email: s.from_email as string, paused: !!s.paused, verified: !!(domain as { id?: string } | null)?.id }, error: null };
  }, { anyError: true });
  if (r.error) throw dbError(r.error);
  const ready = r.data ?? { from_email: null, paused: false, verified: false };
  if (!from) return ready;
  const domain = await db.rpc("verified_domain_for", { p_ws: ws, p_email: from });
  if (domain.error) throw dbError(domain.error);
  return { ...ready, from_email: from, verified: !!(domain.data as { id?: string } | null)?.id };
}

/** Why it can't send, in words; null when it can. */
export const readyProblem = (s: Ready): string | null =>
  !s.from_email ? "Add a From address first." : s.paused ? "Sending is paused." : !s.verified ? `${s.from_email.split("@")[1]} isn't a verified sending domain yet.` : null;

/** Why it can't send, as the answer to give; null when it can. */
export const notReady = (s: Ready): Response | null => {
  const why = readyProblem(s);
  return why ? Response.json({ error: why }, { status: 409 }) : null;
};
