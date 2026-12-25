import { allowed, clientIp } from "@/lib/forms/server";
import { serviceClient } from "@/lib/serviceClient";
import { meetingOf } from "@/lib/workflows/meeting";

// A time booked on the page an email's calendar link opens (docs/b2b-workflows.md): the follow-ups end for its reader.

const PER_MINUTE = 20;

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  if (!allowed(`meeting:ip:${clientIp(request)}`, PER_MINUTE)) return new Response(null, { status: 429 });
  const db = serviceClient();
  if (!db) return new Response(null, { status: 503 });
  const m = await meetingOf(db, (await params).token);
  if (!m) return new Response(null, { status: 404 });
  const { error } = await db.rpc("followup_stop", { p_ws: m.workspace_id, p_contact: m.contact_id, p_why: "booked", p_via: "email" });
  return new Response(null, { status: error ? 503 : 204 });
}
