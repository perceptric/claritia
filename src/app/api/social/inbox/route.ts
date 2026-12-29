import { bodyOf } from "@/lib/body";
import { bad, publicMessage } from "@/lib/http";
import { brandCaller, inboxAct, inboxThread, inboxView } from "@/lib/social/brandApi";
import { gate, NO_STORE } from "@/lib/social/gate";

// Social › Inbox (docs/social-plan.md): comments on the team's posts, from Capybaroar's v1 inbox.
//   GET ?workspaceId=&status=open|done             → InboxView ({ on: false } until the social service has the inbox)
//   GET ?workspaceId=&channel=&thread=             → { post, items }
//   POST { workspaceId, action: "reply", item, text, channel_id, thread_id, request_id } | "suggest" | "like" (on) | "status" (channel_id, thread_id, status)

export const dynamic = "force-dynamic";
const NOT_FOUND = 404;
const BAD_GATEWAY = 502;

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const g = await gate(request, q.get("workspaceId"));
  if ("denied" in g) return g.denied;
  try {
    const call = await brandCaller(g.db, g.ws);
    if (!call) return Response.json({ on: true, threads: [], open_count: 0, channels: [] }, { headers: NO_STORE });
    const channel = q.get("channel");
    if (channel) return Response.json(await inboxThread(call, channel, q.get("thread") ?? ""), { headers: NO_STORE });
    return Response.json(await inboxView(call, q.get("status") === "done" ? "done" : "open"), { headers: NO_STORE });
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
    if (!call) return bad("Connect a social account first.", NOT_FOUND);
    return Response.json((await inboxAct(g.db, g.ws, call, b)) ?? { ok: true });
  } catch (e) {
    return bad(publicMessage(e), BAD_GATEWAY);
  }
}
