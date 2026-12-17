import { bad, publicMessage } from "@/lib/http";
import { brandCaller, insights } from "@/lib/social/brandApi";
import { gate, NO_STORE } from "@/lib/social/gate";
import { INSIGHT_DAYS, type Insights } from "@/lib/social/shape";

// Social › Analytics (docs/social-plan.md): reach and engagement from Capybaroar, sign-ups from social from Claritia's
// own form fills.   GET ?workspaceId=&days=7|30|90 → Insights

export const dynamic = "force-dynamic";
const BAD_GATEWAY = 502;
const DEFAULT_DAYS: Insights["days"] = 30;

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const g = await gate(request, q.get("workspaceId"));
  if ("denied" in g) return g.denied;
  const asked = Number(q.get("days"));
  const days = INSIGHT_DAYS.find((d) => d === asked) ?? DEFAULT_DAYS;
  try {
    return Response.json(await insights(g.db, g.ws, await brandCaller(g.db, g.ws), days), { headers: NO_STORE });
  } catch (e) {
    return bad(publicMessage(e), BAD_GATEWAY);
  }
}
