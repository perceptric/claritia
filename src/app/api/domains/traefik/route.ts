import { keyMatches, traefikConfig } from "@/lib/domains/traefik";
import { serviceClient } from "@/lib/serviceClient";

// GET /api/domains/traefik?key=<TRAEFIK_PROVIDER_KEY>: Traefik's HTTP provider polls this every 30 seconds
// (docs/landing-sites-plan.md section 6) and gets one router per custom domain whose DNS points at us, link domains
// (118) and tracking domains (205), so Traefik gets each a certificate. Without the key set on this server, or with
// a wrong key, it's a plain 404. A database error is a 500, so Traefik keeps the last configuration it had (check:
// Traefik's HTTP provider keeps its last good answer on an error).

export const dynamic = "force-dynamic";

const NOT_FOUND = 404;
const SERVER = 500;
const MAX_HOSTS = 5000;

const notFound = () => new Response("Not found", { status: NOT_FOUND });

export async function GET(request: Request) {
  const expected = process.env.TRAEFIK_PROVIDER_KEY?.trim();
  if (!expected || !keyMatches(new URL(request.url).searchParams.get("key"), expected)) return notFound();
  const db = serviceClient();
  if (!db) return new Response("Not set up", { status: SERVER });
  const [links, tracking] = await Promise.all([
    db.from("link_domains").select("hostname").eq("dns_ok", true).limit(MAX_HOSTS),
    db.from("tracking_domains").select("hostname").eq("dns_ok", true).limit(MAX_HOSTS),
  ]);
  if (links.error) return new Response("Database error", { status: SERVER });
  // Tracking domains came later (205): a server without the table still serves link domains.
  const hosts = [...(links.data ?? []), ...(tracking.error ? [] : (tracking.data ?? []))].map((r) => String((r as { hostname: string }).hostname));
  const config = traefikConfig(hosts, { resolver: process.env.TRAEFIK_RESOLVER?.trim(), service: process.env.TRAEFIK_SERVICE?.trim() });
  return Response.json(config, { headers: { "cache-control": "no-store" } });
}
