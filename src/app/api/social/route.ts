import { isMember } from "@/lib/contacts/server";
import { bad, publicMessage } from "@/lib/http";
import { requireUser } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { APP_URL } from "@/lib/site";
import { connectSource } from "@/lib/sources/server";
import { brandOf, ensureBrand, partnerCall, socialView } from "@/lib/social/partner";
import { returnUrl, type PickOption } from "@/lib/social/shape";
import { isUuid } from "@/lib/uuid";

// Social accounts, built in (docs/tia-campaigns-plan.md Part 6), through Capybaroar's partner API. Nobody sees
// Capybaroar: Claritia makes the workspace's brand on the first connect and keeps its key.
//   GET ?workspaceId=              → { on, networks, channels }
//   GET ?workspaceId=&pick=<token> → { network, options }: the Pages or accounts a sign-in shared
//   POST { workspaceId, action: "connect", network }    → { url }: the network's own sign-in
//   POST { workspaceId, action: "pick", token, ids }     → { channels }
//   POST { workspaceId, action: "disconnect", channelId } → { ok }

export const dynamic = "force-dynamic";
const NOT_FOUND = 404;
const FORBIDDEN = 403;
const NO_STORE = { "cache-control": "no-store" };
const MAX_IDS = 20;
/** Capybaroar's ids: letters, digits, dashes and underscores. */
const SAFE_ID = /^[A-Za-z0-9_-]{1,200}$/;
const safe = (v: unknown): v is string => typeof v === "string" && SAFE_ID.test(v);

async function gate(request: Request, wsRaw: unknown) {
  const auth = await requireUser(request);
  if ("denied" in auth) return { denied: auth.denied };
  const ws = typeof wsRaw === "string" && isUuid(wsRaw) ? wsRaw : "";
  const role = ws ? await isMember(auth, ws) : null;
  if (!role) return { denied: bad("Workspace not found.", NOT_FOUND) };
  const db = serviceClient();
  if (!db) return { denied: bad("The server is not set up for this.", 500) };
  return { auth, ws, role, db };
}

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const g = await gate(request, q.get("workspaceId"));
  if ("denied" in g) return g.denied;
  try {
    const pick = q.get("pick");
    if (pick) {
      if (!safe(pick)) return bad("That pick has ended. Connect again.");
      return Response.json(await partnerCall<{ network: string; options: PickOption[] }>(`/connect/pick/${pick}`), { headers: NO_STORE });
    }
    return Response.json(await socialView(g.db, g.ws), { headers: NO_STORE });
  } catch (e) {
    return bad(publicMessage(e), 502);
  }
}

export async function POST(request: Request) {
  const b = (await request.json().catch(() => ({}))) as { workspaceId?: unknown; action?: unknown; network?: unknown; token?: unknown; ids?: unknown; channelId?: unknown };
  const g = await gate(request, b.workspaceId);
  if ("denied" in g) return g.denied;
  try {
    if (b.action === "connect") {
      if (!safe(b.network)) return bad("Pick a network.");
      let brand = await brandOf(g.db, g.ws);
      if (!brand) {
        // The first connect makes the brand and saves its key, which only an owner may do (source_connect).
        if (g.role !== "owner") return bad("Ask an owner of this workspace to connect the first account.", FORBIDDEN);
        const { data } = await g.db.from("workspaces").select("name").eq("id", g.ws).maybeSingle();
        brand = await ensureBrand(g.db, { ws: g.ws, wsName: (data as { name?: string } | null)?.name ?? "", user: g.auth.user.id, save: (creds) => connectSource(g.db, { ws: g.ws, user: g.auth.user.id, kind: "capybaroar", creds }) });
      }
      const r = await partnerCall<{ url: string }>(`/brands/${brand.brandId}/connect/start`, { method: "POST", body: { network: b.network, return_url: returnUrl(APP_URL) } });
      return Response.json({ url: r.url });
    }
    if (b.action === "pick") {
      const ids = Array.isArray(b.ids) ? b.ids.filter(safe).slice(0, MAX_IDS) : [];
      if (!safe(b.token) || !ids.length) return bad("Pick at least one account.");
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
