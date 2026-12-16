import { bodyOf, checkTarget, failWithCode, pageContext } from "@/lib/pages/siteServer";

// POST /api/pages/<id>/check { workspaceId } (docs/landing-sites-plan.md section 3): fetch the page's place and look
// for the page there (src/lib/pages/check.ts), and save the answer on the page (target_ok, target_error,
// target_checked_at). Answer: { ok, error, checked_at, target, target_url }, or { error } with a 4xx.

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const b = await bodyOf<{ workspaceId: unknown }>(request);
  try {
    const ctx = await pageContext(request, (await params).id, b.workspaceId);
    if ("denied" in ctx) return ctx.denied;
    return Response.json(await checkTarget(ctx));
  } catch (e) {
    return failWithCode(e);
  }
}
