import { bodyOf } from "@/lib/body";
import { isMember } from "@/lib/contacts/server";
import { dbError } from "@/lib/errors";
import { sendReady } from "@/lib/email/ready";
import { bad, fail } from "@/lib/http";
import { requireUser } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { slackReady } from "@/lib/slack/app";

// What a workflow's checklist asks of the workspace (docs/b2b-workflows.md): POST { workspaceId } answers { from,
// verified, paused, slack: the connected Slack's name or null, slackOffered: whether Slack can be connected at all }.

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const b = (await bodyOf(request)) as { workspaceId?: unknown };
  if (!(await isMember(auth, b.workspaceId))) return bad("Workspace not found.", 404);
  const db = serviceClient();
  if (!db) return bad("The server is not set up for this.", 500);
  const ws = b.workspaceId as string;
  try {
    const [s, slack] = await Promise.all([sendReady(db, ws), db.from("slack_installs").select("team_name").eq("workspace_id", ws).maybeSingle()]);
    if (slack.error) throw dbError(slack.error);
    return Response.json({ from: s.from_email, verified: s.verified, paused: s.paused, slack: slack.data ? (slack.data.team_name as string | null) || "Slack" : null, slackOffered: slackReady() });
  } catch (e) {
    return fail(e, 500);
  }
}
