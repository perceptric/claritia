import { bodyOf } from "@/lib/body";
import { fail } from "@/lib/http";
import {
  blogContext,
  createPost,
  listPosts,
  type PostPatch,
} from "@/lib/blog/server";

// A workspace's blog posts (docs/blog-plan.md), for any member.
//   GET ?workspaceId=                    → { posts: [post without body] }
//   POST { workspaceId, ...fields }      → { post }   a new post, its author the member

export async function GET(request: Request) {
  try {
    const c = await blogContext(
      request,
      new URL(request.url).searchParams.get("workspaceId"),
    );
    if ("denied" in c) return c.denied;
    return Response.json({ posts: await listPosts(c.db, c.ws) });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(request: Request) {
  const b = (await bodyOf(request)) as PostPatch & {
    workspaceId?: unknown;
  };
  try {
    const c = await blogContext(request, b.workspaceId);
    if ("denied" in c) return c.denied;
    const { workspaceId: _, ...fields } = b;
    void _;
    return Response.json({
      post: await createPost(c.db, c.ws, c.auth.user.id, fields),
    });
  } catch (e) {
    return fail(e);
  }
}
