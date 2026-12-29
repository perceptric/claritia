import { bodyOf } from "@/lib/body";
import { appBase } from "@/lib/billing";
import { bad } from "@/lib/http";
import { requireUser, roleIn } from "@/lib/serverAuth";
import { slackInstallUrl, slackReady } from "@/lib/slack/app";
import { signState } from "@/lib/sources/oauth";
import { tieTo } from "@/lib/sources/oauthTie";
import { isUuid } from "@/lib/uuid";

// Connect Slack from a workflow's setup (docs/b2b-workflows.md): POST { workspaceId, workflowId } answers { url }, the
// sign-in link, for a workspace owner. The callback comes back to that workflow.

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const b = (await bodyOf(request)) as { workspaceId?: unknown; workflowId?: unknown };
  const ws = typeof b.workspaceId === "string" && isUuid(b.workspaceId) ? b.workspaceId : null;
  const role = ws ? await roleIn(auth, ws) : null;
  if (!ws || !role) return bad("Workspace not found.", 404);
  if (role !== "owner") return bad("Only a workspace owner can connect Slack.", 403);
  if (!slackReady()) return bad("Slack isn't available yet. Lead alerts are sent by email.", 409);
  // Only an id goes into the address to come back to.
  const back = typeof b.workflowId === "string" && isUuid(b.workflowId) ? `/emails/automations/${b.workflowId}` : undefined;
  const { tied, headers } = tieTo(request);
  return Response.json({ url: slackInstallUrl(`${appBase()}/api/slack/callback`, signState({ ws, user: auth.user.id, kind: "slack", tied, ...(back ? { back } : {}) })) }, { headers });
}
