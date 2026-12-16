import "server-only";
import { appBase } from "../billing.ts";
import { hostedFormHtml } from "./hosted.ts";
import { formsScriptPath } from "./script.ts";
import { serviceClient } from "../serviceClient.ts";
import { formPage } from "./formPage.ts";

// A form by its link ending: /f/<workspace>/<ending> (supabase/migrations/117_form_links.sql), and <domain>/<ending> on
// the workspace's own link host (src/proxy.ts, through src/app/lp). An old ending within its 90 days redirects to the
// current link; one that opens no form is a plain "Form not found" page.

// A workspace name or link ending: "demo-request" matches; "-x" and "a b" don't.
// https://regex101.com/?regex=%5E%5Ba-z0-9%5D%5Ba-z0-9-%5D%7B0%2C49%7D%24&testString=demo-request
const PART = /^[a-z0-9][a-z0-9-]{0,49}$/i;
const NOT_FOUND = 404;
const MOVED = 301;

export async function formByEnding(request: Request, ws: string, slug: string): Promise<Response> {
  const db = serviceClient();
  const missing = async () => new Response(hostedFormHtml("", { framed: false, script: await formsScriptPath() }), { status: NOT_FOUND, headers: { "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex" } });
  if (!db || !PART.test(ws) || !PART.test(slug)) return missing();
  const { data, error } = await db.rpc("form_by_slug", { p_ws: ws, p_slug: slug });
  const hit = !error && data && typeof data === "object" ? (data as { id: string; slug: string | null; moved?: boolean }) : null;
  if (!hit) return missing();
  const u = new URL(request.url);
  if (hit.moved) {
    // To the current ending (on a workspace's own domain, its short form), or to the id link once the form has none.
    const linkHost = request.headers.get("x-claritia-link-host") === "1";
    if (!hit.slug) return Response.redirect(`${appBase()}/f/${hit.id}${u.search}`, MOVED);
    return Response.redirect(new URL(`${linkHost ? `/${hit.slug}` : `/f/${ws.toLowerCase()}/${hit.slug}`}${u.search}`, u.origin), MOVED);
  }
  return formPage(request, hit.id);
}
