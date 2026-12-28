import { bodyOf } from "@/lib/body";
import { checkDoc, readDoc, slugProblem } from "@/lib/pages/blocks";
import { dbError } from "@/lib/errors";
import { requireUser, roleIn } from "@/lib/serverAuth";
import { isUuid } from "@/lib/uuid";
import { pageContext, republishBuilder } from "@/lib/pages/siteServer";
import { bad, fail } from "@/lib/http";

// Landing pages (docs/conversion-layout-plan.md Part 5): POST { workspaceId, action, ... } as the signed-in member.
//   save: { id?, name, slug?, doc } → { id, slug, updated_at }. The page is cleaned first (readDoc). No id makes a
//     new page; no slug keeps the page's address (or makes one from the name for a new page).
//   publish: { id } → { status, published_at, site? }. The page as saved becomes the public copy at /l/<slug>, once
//     checkDoc finds nothing missing. A page that lives in WordPress or Shopify gets the new copy there too
//     (docs/landing-sites-plan.md section 3): site is { error } with error null when that worked.
//   unpublish: { id } → { status }. The public page goes away.
//   delete: { id } → {}.
// Every write runs as the member (landing_page_save, _publish, _delete in 197 check membership).

const NOT_FOUND = 404;
const BAD_REQUEST = 400;
type Body = { workspaceId?: unknown; action?: unknown; id?: unknown; name?: unknown; slug?: unknown; doc?: unknown };

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const b = (await bodyOf(request)) as Body;
  const ws = typeof b.workspaceId === "string" && isUuid(b.workspaceId) ? b.workspaceId : null;
  if (!ws || !(await roleIn(auth, ws))) return bad("Workspace not found.", NOT_FOUND);
  const id = typeof b.id === "string" && isUuid(b.id) ? b.id : null;
  const rpc = async (fn: string, args: Record<string, unknown>) => {
    const { data, error } = await auth.sb.rpc(fn, args);
    if (error) throw dbError(error);
    return data as unknown;
  };
  try {
    if (b.action === "save") {
      const slug = typeof b.slug === "string" ? b.slug.trim().toLowerCase() : "";
      const wrong = slug ? slugProblem(slug) : "";
      if (wrong) return bad(wrong);
      const name = typeof b.name === "string" ? b.name : "";
      return Response.json(await rpc("landing_page_save", { p_ws: ws, p_id: id, p_name: name, p_slug: slug || null, p_doc: readDoc(b.doc) }));
    }
    if (!id) return bad("Page not found.", NOT_FOUND);
    if (b.action === "publish") {
      const { data, error } = await auth.sb.from("landing_pages").select("doc").eq("id", id).eq("workspace_id", ws).maybeSingle();
      if (error) throw dbError(error);
      if (!data) return bad("Page not found.", NOT_FOUND);
      const problems = checkDoc(readDoc((data as { doc: unknown }).doc));
      if (problems.length > 0) return Response.json({ error: problems[0].text, problems }, { status: BAD_REQUEST });
      const live = (await rpc("landing_page_publish", { p_id: id, p_live: true })) as Record<string, unknown>;
      const ctx = await pageContext(request, id, ws);
      const site = "denied" in ctx ? null : await republishBuilder(ctx);
      return Response.json(site ? { ...live, site } : live);
    }
    if (b.action === "unpublish") return Response.json(await rpc("landing_page_publish", { p_id: id, p_live: false }));
    if (b.action === "delete") {
      await rpc("landing_page_delete", { p_id: id });
      return Response.json({});
    }
    return bad("Unknown action.");
  } catch (e) {
    return fail(e);
  }
}
