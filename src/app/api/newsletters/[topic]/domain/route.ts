import { pointsAt } from "@/lib/domains/check";
import { bad } from "@/lib/http";
import { NEWSLETTER_TARGET } from "@/lib/newsletters/site";
import { roleIn, requireUser } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { isUuid } from "@/lib/uuid";

// Website › Domain › Check now (docs/v4-kd.md): the same DNS check the worker runs every 10 minutes, at once. A
// member of the workspace; the answer is the domain's state.

const NOT_FOUND = 404;
const SERVER = 500;

export async function POST(request: Request, { params }: { params: Promise<{ topic: string }> }) {
  const { topic } = await params;
  if (!isUuid(topic)) return bad("Newsletter not found.", NOT_FOUND);
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const db = serviceClient();
  if (!db) return bad("The server is not set up for this.", SERVER);
  const { data } = await db.from("publications").select("workspace_id, domain").eq("topic_id", topic).maybeSingle();
  const p = data as { workspace_id: string; domain: string | null } | null;
  if (!p || !(await roleIn(auth, p.workspace_id))) return bad("Newsletter not found.", NOT_FOUND);
  if (!p.domain) return bad("Add a domain first.");
  const ok = await pointsAt(p.domain, process.env.NEWSLETTER_DOMAIN_TARGET?.trim() || NEWSLETTER_TARGET);
  const { data: status } = await db.rpc("publication_domain_mark", { p_topic: topic, p_domain: p.domain, p_ok: ok });
  return Response.json({ ok, status: status ?? "pending" });
}
