import { serviceClient } from "@/lib/serviceClient";

// Caddy's question before it asks Let's Encrypt for a certificate (on_demand_tls ask, docs/v4-kd.md):
// GET /api/newsletters/domain-check?domain=news.acme.com is 200 only for a domain a newsletter has added (pending or
// verified), so nobody can make the server ask for certificates for names that aren't ours to serve.

const OK = 200;
const NO = 404;
const HOST_MAX = 253;

export async function GET(request: Request) {
  const domain = (new URL(request.url).searchParams.get("domain") ?? "").trim().toLowerCase();
  const db = serviceClient();
  if (!domain || domain.length > HOST_MAX || !db) return new Response("no", { status: NO });
  const { data } = await db.rpc("publication_by_domain", { p_host: domain, p_any: true });
  return new Response(data ? "ok" : "no", { status: data ? OK : NO, headers: { "Cache-Control": "no-store" } });
}
