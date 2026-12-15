import { looksLikeScanner } from "@/lib/email/track";
import { allowed, clientIp, cors, json } from "@/lib/forms/server";
import { serviceClient } from "@/lib/serviceClient";
import { isUuid } from "@/lib/uuid";

// One view of a newsletter form: the forms script calls this when it shows the form (docs/v4-kd.md). 30 a minute
// from one address at most, so a loop can't fill the report.

const PER_IP = 30;

export function OPTIONS() {
  return new Response(null, { status: 204, headers: cors });
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = serviceClient();
  if (!db || !isUuid(id) || looksLikeScanner(request.method, request.headers.get("user-agent")) || !allowed(`nlf-seen:${clientIp(request)}`, PER_IP)) return json({ ok: true });
  await db.rpc("newsletter_form_seen", { p_id: id });
  return json({ ok: true });
}
