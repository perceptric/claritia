import { bodyOf } from "@/lib/body";
import { bad, publicMessage } from "@/lib/http";
import { addMedia, brandCaller, mediaList } from "@/lib/social/brandApi";
import { gate, NO_STORE } from "@/lib/social/gate";

// Pictures and videos for social posts (docs/social-plan.md), in the brand's library in Capybaroar.
//   GET ?workspaceId=                     → { media }: the latest 200, newest first
//   POST { workspaceId, url, alt }        → { media }: a picture added from its public link (uploaded to /api/assets first)

export const dynamic = "force-dynamic";
const NOT_FOUND = 404;
const BAD_GATEWAY = 502;

export async function GET(request: Request) {
  const g = await gate(request, new URL(request.url).searchParams.get("workspaceId"));
  if ("denied" in g) return g.denied;
  try {
    const call = await brandCaller(g.db, g.ws);
    return Response.json({ media: call ? await mediaList(call) : [] }, { headers: NO_STORE });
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
    return Response.json({ media: await addMedia(call, b) });
  } catch (e) {
    return bad(publicMessage(e), BAD_GATEWAY);
  }
}
