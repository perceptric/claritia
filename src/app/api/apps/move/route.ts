import { bodyOf } from "@/lib/body";
import { isMember } from "@/lib/contacts/server";
import { deps } from "@/lib/sources/run";
import { isMoveKind, MOVERS, type Found } from "@/lib/sources/moves";
import { requireUser } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { isUuid } from "@/lib/uuid";
import { bad, fail, publicMessage } from "@/lib/http";

// Move from another tool (docs/audienceful-gaps-plan.md G7).
//   GET ?workspaceId=&sourceId= → { found: [{ id, name, size, kind }] }: the lists or publications, read live.
//   POST { workspaceId, sourceId, ids } → { id }: starts the move with the picked ones (move_start, owner only).
//   POST { workspaceId, moveId } → {}: Try again on a failed move, from where it stopped (move_resume).

const TIMEOUT_MS = 15_000;
const MAX_PICKS = 50;

async function found(ws: string, sourceId: string): Promise<{ found: Found[] } | { error: string; status: number }> {
  const db = serviceClient();
  if (!db) return { error: "The server is not set up for this.", status: 500 };
  const { data: src } = await db.from("sources").select("id, kind, status").eq("id", sourceId).eq("workspace_id", ws).maybeSingle();
  if (!src || src.status === "disconnected" || !isMoveKind(src.kind)) return { error: "Connect the tool first.", status: 404 };
  const d = await deps({ rpc: (fn, args) => db.rpc(fn, args), clean: async () => ({ custom: [] }), signal: AbortSignal.timeout(TIMEOUT_MS) }, src.id);
  if (!d) return { error: "Connect the tool again.", status: 409 };
  return { found: (await MOVERS[src.kind].found(d.ctx)).slice(0, MAX_PICKS * 4) };
}

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const url = new URL(request.url);
  const ws = url.searchParams.get("workspaceId") ?? "";
  const sourceId = url.searchParams.get("sourceId") ?? "";
  if (!(await isMember(auth, ws)) || !isUuid(sourceId)) return bad("Tool not found.", 404);
  try {
    const r = await found(ws, sourceId);
    if ("error" in r) return bad(r.error, r.status);
    return Response.json(r, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return bad(publicMessage(e), 502);
  }
}

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const b = (await bodyOf(request)) as { workspaceId?: unknown; sourceId?: unknown; ids?: unknown; moveId?: unknown };
  const ws = typeof b.workspaceId === "string" && isUuid(b.workspaceId) ? b.workspaceId : null;
  if (!ws || !(await isMember(auth, ws))) return bad("Workspace not found.", 404);
  if (typeof b.moveId === "string") {
    if (!isUuid(b.moveId)) return bad("Move not found.", 404);
    const { error } = await auth.sb.rpc("move_resume", { p_move: b.moveId });
    return error ? fail(error, 400) : Response.json({});
  }
  const sourceId = typeof b.sourceId === "string" && isUuid(b.sourceId) ? b.sourceId : null;
  const ids = Array.isArray(b.ids) ? new Set(b.ids.filter((x): x is string => typeof x === "string")) : new Set<string>();
  if (!sourceId) return bad("Tool not found.", 404);
  if (!ids.size) return bad("Select what to move.");
  try {
    const r = await found(ws, sourceId);
    if ("error" in r) return bad(r.error, r.status);
    const picks = r.found.filter((f) => ids.has(f.id));
    if (!picks.length) return bad("Select what to move.");
    const { data, error } = await auth.sb.rpc("move_start", { p_ws: ws, p_source: sourceId, p_picks: picks });
    if (error) return fail(error, 400);
    return Response.json({ id: data });
  } catch (e) {
    return bad(publicMessage(e), 502);
  }
}
