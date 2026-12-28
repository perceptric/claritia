import { bodyOf } from "@/lib/body";
import { fail } from "@/lib/http";
import {
  blogContext,
  deletePost,
  getPost,
  savePost,
  type PostPatch,
} from "@/lib/blog/server";

// One blog post (docs/blog-plan.md), for any member.
//   GET ?workspaceId=                          → { post }
//   PATCH { workspaceId, rev, ...fields }      → { post }   409 when someone saved since rev
//   DELETE ?workspaceId=                       → { ok: true }   (the copy in the CMS stays)

type Params = { params: Promise<{ id: string }> };
const statusOf = (e: unknown) =>
  (e as { status?: number }).status === 409 ? 409 : 400;

export async function GET(request: Request, { params }: Params) {
  try {
    const c = await blogContext(
      request,
      new URL(request.url).searchParams.get("workspaceId"),
    );
    if ("denied" in c) return c.denied;
    return Response.json({
      post: await getPost(c.db, c.ws, (await params).id),
    });
  } catch (e) {
    return fail(e, 404);
  }
}

export async function PATCH(request: Request, { params }: Params) {
  const b = (await bodyOf(request)) as PostPatch & {
    workspaceId?: unknown;
    rev?: unknown;
  };
  try {
    const c = await blogContext(request, b.workspaceId);
    if ("denied" in c) return c.denied;
    const { workspaceId: _w, rev, ...fields } = b;
    void _w;
    return Response.json({
      post: await savePost(c.db, c.ws, (await params).id, fields, rev),
    });
  } catch (e) {
    return fail(e, statusOf(e));
  }
}

export async function DELETE(request: Request, { params }: Params) {
  try {
    const c = await blogContext(
      request,
      new URL(request.url).searchParams.get("workspaceId"),
    );
    if ("denied" in c) return c.denied;
    await deletePost(c.db, c.ws, (await params).id);
    return Response.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
