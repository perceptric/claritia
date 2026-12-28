import { bodyOf } from "@/lib/body";
import { fail } from "@/lib/http";
import { blogContext, publishPost } from "@/lib/blog/server";

// Publish a post to a connected CMS (docs/blog-plan.md), for any member: made there the first time, updated after.
//   POST { workspaceId, cms: "wordpress" | "shopify" | "webflow" | "hubspot" | "ghost", live } → { post }
// Errors are { error }: the CMS's refusal as a plain line.

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  const b = (await bodyOf(request)) as {
    workspaceId?: unknown;
    cms?: unknown;
    live?: unknown;
  };
  try {
    const c = await blogContext(request, b.workspaceId);
    if ("denied" in c) return c.denied;
    return Response.json({
      post: await publishPost(c.db, c.ws, (await params).id, b.cms, b.live),
    });
  } catch (e) {
    return fail(e, 502);
  }
}
