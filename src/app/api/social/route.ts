import { bodyOf } from "@/lib/body";
import type { SupabaseClient } from "@supabase/supabase-js";
import { bad, publicMessage } from "@/lib/http";
import { APP_URL } from "@/lib/site";
import { connectSource } from "@/lib/sources/server";
import { brandOf, ensureBrand, partnerCall, socialView } from "@/lib/social/partner";
import { beganCookie, beganElsewhere, returnUrl, type PickOption } from "@/lib/social/shape";
import { gate, NO_STORE } from "@/lib/social/gate";

// Social accounts, built in (docs/tia-campaigns-plan.md Part 6), through Capybaroar's partner API. Nobody sees
// Capybaroar: Claritia makes the workspace's brand on the first connect and keeps its key.
//   GET ?workspaceId=              → { on, networks, channels }
//   GET ?workspaceId=&pick=<token> → { network, options }: the Pages or accounts a sign-in shared
//   POST { workspaceId, action: "connect", network }    → { url }: the network's own sign-in
//   POST { workspaceId, action: "pick", token, ids }     → { channels }
//   POST { workspaceId, action: "disconnect", channelId } → { ok }

export const dynamic = "force-dynamic";
const NOT_FOUND = 404;
const MAX_IDS = 20;
const PAYMENT_REQUIRED = 402;

/** The social accounts the plan may connect (plan_socials in 225), or null before 225. */
async function socialCap(db: SupabaseClient, ws: string): Promise<number | null> {
  const { data, error } = await db.rpc("plan_status", { p_ws: ws });
  const cap = (data as { socials_cap?: unknown } | null)?.socials_cap;
  return !error && typeof cap === "number" ? cap : null;
}
const ELSEWHERE = "This sign-in began in another workspace. Switch to it to finish.";
const capLine = (cap: number) => `Your plan connects up to ${cap} social account${cap === 1 ? "" : "s"}. Select a bigger plan in Settings › Billing.`;
/** Capybaroar's ids: letters, digits, dashes and underscores. */
const SAFE_ID = /^[A-Za-z0-9_-]{1,200}$/;
const safe = (v: unknown): v is string => typeof v === "string" && SAFE_ID.test(v);

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const g = await gate(request, q.get("workspaceId"));
  if ("denied" in g) return g.denied;
  try {
    const pick = q.get("pick");
    if (pick) {
      if (!safe(pick)) return bad("This session has expired. Connect again.");
      if (beganElsewhere(request.headers.get("cookie"), g.ws)) return bad(ELSEWHERE);
      return Response.json(await partnerCall<{ network: string; options: PickOption[] }>(`/connect/pick/${pick}`), { headers: NO_STORE });
    }
    return Response.json(await socialView(g.db, g.ws), { headers: NO_STORE });
  } catch (e) {
    return bad(publicMessage(e), 502);
  }
}

export async function POST(request: Request) {
  const b = (await bodyOf(request)) as { workspaceId?: unknown; action?: unknown; network?: unknown; token?: unknown; ids?: unknown; channelId?: unknown };
  const g = await gate(request, b.workspaceId);
  if ("denied" in g) return g.denied;
  try {
    if (b.action === "connect") {
      if (!safe(b.network)) return bad("Select a network.");
      const cap = await socialCap(g.db, g.ws);
      if (cap !== null && (await socialView(g.db, g.ws)).channels.length >= cap) return bad(capLine(cap), PAYMENT_REQUIRED);
      const { data } = await g.db.from("workspaces").select("name").eq("id", g.ws).maybeSingle();
      const brand = await ensureBrand(g.db, { ws: g.ws, wsName: (data as { name?: string } | null)?.name ?? "", user: g.auth.user.id, owner: g.role === "owner", save: (creds) => connectSource(g.db, { ws: g.ws, user: g.auth.user.id, kind: "capybaroar", creds }) });
      const r = await partnerCall<{ url: string }>(`/brands/${brand.brandId}/connect/start`, { method: "POST", body: { network: b.network, return_url: returnUrl(APP_URL) } });
      return Response.json({ url: r.url }, { headers: { "set-cookie": beganCookie(g.ws) } });
    }
    if (b.action === "pick") {
      const ids = Array.isArray(b.ids) ? b.ids.filter(safe).slice(0, MAX_IDS) : [];
      if (!safe(b.token) || !ids.length) return bad("Select at least one account.");
      if (beganElsewhere(request.headers.get("cookie"), g.ws)) return bad(ELSEWHERE);
      const cap = await socialCap(g.db, g.ws);
      if (cap !== null && (await socialView(g.db, g.ws)).channels.length + ids.length > cap) return bad(capLine(cap), PAYMENT_REQUIRED);
      return Response.json(await partnerCall(`/connect/pick/${b.token}`, { method: "POST", body: { ids } }));
    }
    if (b.action === "disconnect") {
      const brand = await brandOf(g.db, g.ws);
      if (!brand || !safe(b.channelId)) return bad("That account isn't connected.", NOT_FOUND);
      await partnerCall(`/brands/${brand.brandId}/channels/${b.channelId}`, { method: "DELETE" });
      return Response.json({ ok: true });
    }
    return bad("Unknown action.");
  } catch (e) {
    return bad(publicMessage(e), 502);
  }
}
