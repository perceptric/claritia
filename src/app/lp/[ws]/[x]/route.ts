import { formByEnding } from "@/lib/forms/byEnding";
import { plainDocumentFor } from "@/lib/pages/plainCopy";
import { serviceClient } from "@/lib/serviceClient";

// <link domain>/<x> (src/lib/domains/hosts.ts linkPath, src/proxy.ts): the workspace's live landing page with address
// x (its plain copy, which counts its visit through its picture), else the form with link ending x, as before.
// <ws> is the workspace's link name. A lookup that fails falls back to the form, never to an error page.

export const dynamic = "force-dynamic";

// A landing page's address (197): "spring-sale" matches; "-sale" and "ab" don't.
// https://regex101.com/?regex=%5E%5Ba-z0-9%5D%5Ba-z0-9-%5D%7B1%2C58%7D%5Ba-z0-9%5D%24&testString=spring-sale
const PAGE = /^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$/;

async function pageHere(ws: string, x: string): Promise<string | null> {
  const db = serviceClient();
  if (!db || !PAGE.test(x)) return null;
  const { data, error } = await db.rpc("landing_page_on_host", { p_ws: ws, p_slug: x });
  return !error && typeof data === "string" && data ? data : null;
}

export async function GET(request: Request, { params }: { params: Promise<{ ws: string; x: string }> }) {
  const { ws, x } = await params;
  const slug = await pageHere(ws.toLowerCase(), x.toLowerCase());
  const html = slug ? await plainDocumentFor(slug) : null;
  if (html) return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
  return formByEnding(request, ws, x);
}
