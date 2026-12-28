import { refFrom, saveRef } from "@/lib/referral";
import { requireUser } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";

/** Save the affiliate who sent this new workspace, from the cookie their link left. Only its owner can. */
export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const body = (await request.json().catch(() => ({}))) as { workspaceId?: unknown };
  if (typeof body.workspaceId !== "string") return Response.json({ error: "Missing workspace." }, { status: 400 });
  const admin = serviceClient();
  if (!admin) return Response.json({ error: "Supabase is not set up on the server." }, { status: 500 });
  const { data: me } = await auth.sb.from("workspace_members").select("role").eq("workspace_id", body.workspaceId).eq("user_id", auth.user.id).maybeSingle();
  if (me?.role === "owner") await saveRef(admin, body.workspaceId, refFrom(request.headers.get("cookie")));
  return Response.json({ ok: true });
}
