import { bodyOf } from "@/lib/body";
import { signState } from "@/lib/github";
import { appSlug, githubConfig } from "@/lib/githubApp";
import { requireUser, roleIn } from "@/lib/serverAuth";
import { fail } from "@/lib/http";
import { tieTo } from "@/lib/sources/oauthTie";

/** The link that installs the Claritia GitHub App, carrying who's connecting which workspace. */
export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const key = process.env.SECRETS_KEY?.trim() ?? "";
  if (!githubConfig() || !key) return Response.json({ error: "GitHub isn't configured on the server." }, { status: 500 });
  const body = (await bodyOf(request)) as { workspaceId?: unknown };
  if (typeof body.workspaceId !== "string") return Response.json({ error: "Missing workspace." }, { status: 400 });
  if (!(await roleIn(auth, body.workspaceId))) return Response.json({ error: "Workspace not found." }, { status: 404 });
  try {
    const { tied, headers } = tieTo(request);
    const state = signState({ workspaceId: body.workspaceId, userId: auth.user.id, tied }, key);
    return Response.json({ url: `https://github.com/apps/${await appSlug()}/installations/new?state=${encodeURIComponent(state)}` }, { headers });
  } catch (e) {
    return fail(e, 502);
  }
}
