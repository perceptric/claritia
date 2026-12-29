import { bodyOf } from "@/lib/body";
import { bad, publicMessage } from "@/lib/http";
import { approvePosts, brandCaller, createPost, draftPosts, movePost, onePost, postsView, removePost, removePosts, retryPost, updatePost } from "@/lib/social/brandApi";
import { gate, NO_STORE } from "@/lib/social/gate";

// Social's posts (docs/social-plan.md), in Capybaroar through the workspace's brand key.
//   GET ?workspaceId=&from=&to=  → PostsView: the accounts, the posts in that time, each one's campaign piece, the next free slot
//   GET ?workspaceId=&id=        → { post, channels, piece }
//   POST { workspaceId, action: "create", post }        → { post }   (post.request_id joins a try whose answer was lost)
//   POST { workspaceId, action: "update", id, post }    → { post }
//   POST { workspaceId, action: "approve", ids }        → { done, failed }
//   POST { workspaceId, action: "draft", ids }          → { done, failed }   (Undo after Approve)
//   POST { workspaceId, action: "deleteMany", ids }     → { done, failed }
//   POST { workspaceId, action: "move", id, at }        → { post }
//   POST { workspaceId, action: "delete" | "retry", id } → { ok } | { post }

export const dynamic = "force-dynamic";
const DAY_MS = 86_400_000;
/** The widest time one GET reads. */
const MAX_SPAN_DAYS = 120;
const DEFAULT_SPAN_DAYS = 30;
const NOT_FOUND = 404;
const BAD_GATEWAY = 502;
const NO_ACCOUNTS = "Connect a social account first.";

const timeOf = (v: string | null) => {
  const d = v ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const g = await gate(request, q.get("workspaceId"));
  if ("denied" in g) return g.denied;
  try {
    const call = await brandCaller(g.db, g.ws);
    const id = q.get("id");
    if (id) {
      if (!call) return bad(NO_ACCOUNTS, NOT_FOUND);
      return Response.json(await onePost(g.db, g.ws, call, id), { headers: NO_STORE });
    }
    if (!call) return Response.json({ channels: [], posts: [], planned: [], pieces: {}, slot: null, media: {} }, { headers: NO_STORE });
    const from = timeOf(q.get("from")) ?? new Date();
    const to = timeOf(q.get("to")) ?? new Date(from.getTime() + DEFAULT_SPAN_DAYS * DAY_MS);
    if (to <= from || to.getTime() - from.getTime() > MAX_SPAN_DAYS * DAY_MS) return bad("Select a shorter time.");
    return Response.json(await postsView(g.db, g.ws, call, from, to), { headers: NO_STORE });
  } catch (e) {
    return bad(publicMessage(e), BAD_GATEWAY);
  }
}

export async function POST(request: Request) {
  const b = (await bodyOf(request)) as Record<string, unknown>;
  const g = await gate(request, b.workspaceId);
  if ("denied" in g) return g.denied;
  try {
    const call = await brandCaller(g.db, g.ws);
    if (!call) return bad(NO_ACCOUNTS, NOT_FOUND);
    const id = typeof b.id === "string" ? b.id : "";
    if (b.action === "create") return Response.json({ post: await createPost(g.db, g.ws, call, b.post) });
    if (b.action === "update") return Response.json({ post: await updatePost(g.db, g.ws, call, id, b.post) });
    if (b.action === "approve") return Response.json(await approvePosts(g.db, g.ws, call, b.ids));
    if (b.action === "draft") return Response.json(await draftPosts(g.db, g.ws, call, b.ids));
    if (b.action === "deleteMany") return Response.json(await removePosts(g.db, g.ws, call, b.ids));
    if (b.action === "move") return Response.json({ post: await movePost(g.db, g.ws, call, id, b.at) });
    if (b.action === "retry") return Response.json({ post: await retryPost(g.db, g.ws, call, id) });
    if (b.action === "delete") {
      await removePost(g.db, g.ws, call, id);
      return Response.json({ ok: true });
    }
    return bad("Unknown action.");
  } catch (e) {
    return bad(publicMessage(e), BAD_GATEWAY);
  }
}
