import { fail } from "@/lib/http";
import { bodyOf, connectSite, failWithCode, listSites, removeSite, workspaceContext, type SiteInput } from "@/lib/pages/siteServer";

// A workspace's WordPress site and Shopify store for landing pages (docs/landing-sites-plan.md section 3), for any
// member. Keys are checked with the site first, then kept sealed; no answer ever carries them.
//   GET ?workspaceId=                         → { sites: [{ kind, site, username, created_at }] }
//   POST { workspaceId, kind: "wordpress", site, username, secret }
//        { workspaceId, kind: "shopify", site, secret }
//        { workspaceId, kind: "shopify", useApp: true }   the store and token of the Shopify app connection (Apps)
//                                            → { ok: true, site: { kind, site, username, created_at } }
//   DELETE ?workspaceId=&kind=               → { ok: true }
// Errors are { error } with a 4xx (with `code` for WordPress and Shopify's own refusals).

export async function GET(request: Request) {
  try {
    const c = await workspaceContext(request, new URL(request.url).searchParams.get("workspaceId"));
    if ("denied" in c) return c.denied;
    return Response.json({ sites: await listSites(c.db, c.ws) });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(request: Request) {
  const b = await bodyOf<SiteInput & { workspaceId: unknown }>(request);
  try {
    const c = await workspaceContext(request, b.workspaceId);
    if ("denied" in c) return c.denied;
    return Response.json({ ok: true, site: await connectSite(c.db, c.ws, b) });
  } catch (e) {
    return failWithCode(e);
  }
}

export async function DELETE(request: Request) {
  try {
    const q = new URL(request.url).searchParams;
    const c = await workspaceContext(request, q.get("workspaceId"));
    if ("denied" in c) return c.denied;
    await removeSite(c.db, c.ws, q.get("kind"));
    return Response.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
