import { checkDoc, readDoc } from "@/lib/pages/blocks";
import { bodyOf, failWithCode, pageContext, publishTo } from "@/lib/pages/siteServer";
import { dbError } from "@/lib/errors";

// POST /api/pages/<id>/publish { workspaceId, target?, url? } (docs/landing-sites-plan.md section 3): publish the page
// and put it in its place: claritia (/l/<slug> only), domain (the workspace's live link domain, <host>/<slug>), path
// (the address the team typed; the answer carries the four snippets), wordpress or shopify (a real page made or
// updated there), embed (the address it's on, if given; the answer carries the snippet). No target keeps the place
// the page has. Answer: { id, status, target, target_url, remote_id, link, snippets?, snippet? }, or { error } with a
// 4xx (with `problems` when the page has something missing). Membership as the other /api/pages routes.

const BAD_REQUEST = 400;
type Body = { workspaceId: unknown; target: unknown; url: unknown };

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const b = await bodyOf<Body>(request);
  try {
    const ctx = await pageContext(request, (await params).id, b.workspaceId);
    if ("denied" in ctx) return ctx.denied;
    const { data, error } = await ctx.auth.sb.from("landing_pages").select("doc").eq("id", ctx.page.id).maybeSingle();
    if (error) throw dbError(error);
    const problems = checkDoc(readDoc((data as { doc: unknown } | null)?.doc));
    if (problems.length > 0) return Response.json({ error: problems[0].text, problems }, { status: BAD_REQUEST });
    return Response.json(await publishTo(ctx, { target: b.target, url: b.url }));
  } catch (e) {
    return failWithCode(e);
  }
}
