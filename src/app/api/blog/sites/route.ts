import { bodyOf } from "@/lib/body";
import { fail } from "@/lib/http";
import {
  blogContext,
  connect,
  disconnect,
  listConns,
  type ConnInput,
} from "@/lib/blog/server";

// A workspace's CMS connections for Blog (docs/blog-plan.md), for any member. Keys are checked with the CMS first,
// then kept sealed; no answer ever carries them.
//   GET ?workspaceId=                                          → { sites: [{ kind, site, username, config, created_at }] }
//   POST { workspaceId, kind, site, username?, secret, collectionId?, blogId? } → { site }
//   DELETE ?workspaceId=&kind=                                 → { ok: true }

export async function GET(request: Request) {
  try {
    const c = await blogContext(
      request,
      new URL(request.url).searchParams.get("workspaceId"),
    );
    if ("denied" in c) return c.denied;
    return Response.json({ sites: await listConns(c.db, c.ws) });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(request: Request) {
  const b = (await bodyOf(request)) as ConnInput & {
    workspaceId?: unknown;
  };
  try {
    const c = await blogContext(request, b.workspaceId);
    if ("denied" in c) return c.denied;
    return Response.json({ site: await connect(c.db, c.ws, b) });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(request: Request) {
  try {
    const q = new URL(request.url).searchParams;
    const c = await blogContext(request, q.get("workspaceId"));
    if ("denied" in c) return c.denied;
    await disconnect(c.db, c.ws, q.get("kind"));
    return Response.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
