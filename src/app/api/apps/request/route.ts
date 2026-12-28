import { bodyOf } from "@/lib/body";
import { requireUser } from "@/lib/serverAuth";
import { isUuid } from "@/lib/uuid";
import { bad, fail } from "@/lib/http";

// Request app (docs/audienceful-gaps-plan.md G2): POST { workspaceId, name, note }. Any member. The request is kept
// (app_requests, 185) and, when APP_REQUESTS_SLACK_URL is set, posted to our own Slack channel so we see it the same day.
// A Slack failure never fails the request: the row is what counts.

const slackText = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const b = (await bodyOf(request)) as { workspaceId?: unknown; name?: unknown; note?: unknown };
  const ws = typeof b.workspaceId === "string" && isUuid(b.workspaceId) ? b.workspaceId : null;
  const name = typeof b.name === "string" ? b.name.trim().slice(0, 80) : "";
  const note = typeof b.note === "string" ? b.note.trim().slice(0, 1000) : "";
  if (!ws) return bad("Workspace not found.", 404);
  if (!name) return bad("Enter a name for the tool.");
  const { data, error } = await auth.sb.rpc("app_request_save", { p_ws: ws, p_name: name, p_note: note });
  if (error) return fail(error, 400);
  const hook = process.env.APP_REQUESTS_SLACK_URL?.trim();
  if (hook?.startsWith("https://hooks.slack.com/")) {
    const text = `*App request:* ${slackText(name)}${note ? `\n${slackText(note)}` : ""}\nWorkspace ${ws}`;
    await fetch(hook, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }), signal: AbortSignal.timeout(5000) }).catch(() => undefined);
  }
  return Response.json({ id: data });
}
