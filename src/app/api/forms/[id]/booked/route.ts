import { jsonBody } from "@/lib/body";
import { allowed, clientIp, cors, json } from "@/lib/forms/server";
import { serviceClient } from "@/lib/serviceClient";
import { isUuid } from "@/lib/uuid";

// A time booked on a form's thank-you (docs/b2b-workflows.md): <claritia-form> heard it from the team's calendar. The
// answer just sent says who booked, and the workflows that end on a booking end for them. 204 when it's kept, 409 while
// the answer has no contact yet (the form asks again), and nothing about the person ever comes back.

const PER_MINUTE = 20;

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = (await jsonBody(request)) as { submission?: unknown } | null;
  if (!isUuid(id) || typeof b?.submission !== "string" || !isUuid(b.submission)) return json({}, 404);
  if (!allowed(`booked:ip:${clientIp(request)}`, PER_MINUTE)) return json({}, 429);
  const db = serviceClient();
  if (!db) return json({}, 503);
  const { data, error } = await db.rpc("followup_booked_answer", { p_form: id, p_submission: b.submission });
  if (error) return json({}, 503);
  return data === null ? json({}, 409) : new Response(null, { status: 204, headers: cors });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: cors });
}
