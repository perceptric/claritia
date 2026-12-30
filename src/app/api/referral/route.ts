import { bodyOf } from "@/lib/body";
import { fail } from "@/lib/http";
import { refFrom, saveRef } from "@/lib/referral";
import { requireUser, roleIn } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";

/** Save the affiliate who sent this new workspace, from the cookie their link left. Only its owner can. */
export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const body = (await bodyOf(request)) as { workspaceId?: unknown };
  if (typeof body.workspaceId !== "string") return Response.json({ error: "Missing workspace." }, { status: 400 });
  const admin = serviceClient();
  if (!admin) return Response.json({ error: "Not set up." }, { status: 503 });
  try {
    if ((await roleIn(auth, body.workspaceId)) === "owner") await saveRef(admin, body.workspaceId, refFrom(request.headers.get("cookie")));
    return Response.json({ ok: true });
  } catch (e) {
    return fail(e, 500);
  }
}
