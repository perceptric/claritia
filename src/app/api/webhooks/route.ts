import { bodyOf } from "@/lib/body";
import type { Rpc } from "@/lib/jobs";
import { publicMessage } from "@/lib/http";
import { requireUser } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { addWebhook, changeWebhook, deleteWebhook, listWebhooks, Refused, resendWebhook, rollSecret, testWebhook, webhookSends, type Actor } from "@/lib/webhooks/manage";

// Settings › Webhooks (206, T4). POST { workspaceId, action, ... }; owners change things:
//   list     the endpoints and the events there are
//   add      { endpoint: { url, events, description } }: the new id and the secret, shown once
//   change   { id, endpoint: { url?, events?, description?, active? } }
//   roll     { id }: a new secret, shown once
//   delete   { id }
//   sends    { id }: its last 50 sends
//   test     { id, event }: send a sample now and say how it went
//   resend   { send }: send one again

const NOT_FOUND = 404;
const SERVER_ERROR = 500;

const ACTIONS: Record<string, (rpc: Rpc, a: Actor, b: Record<string, unknown>) => Promise<object>> = {
  list: (rpc, a) => listWebhooks(rpc, a),
  add: (rpc, a, b) => addWebhook(rpc, a, b.endpoint),
  change: (rpc, a, b) => changeWebhook(rpc, a, b.id, b.endpoint),
  roll: (rpc, a, b) => rollSecret(rpc, a, b.id),
  delete: (rpc, a, b) => deleteWebhook(rpc, a, b.id),
  sends: (rpc, a, b) => webhookSends(rpc, a, b.id),
  test: (rpc, a, b) => testWebhook(rpc, a, b.id, b.event),
  resend: (rpc, a, b) => resendWebhook(rpc, a, b.send),
};

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const body = (await bodyOf(request)) as Record<string, unknown>;
  if (typeof body.workspaceId !== "string") return Response.json({ error: "Workspace not found." }, { status: NOT_FOUND });
  const db = serviceClient();
  if (!db) return Response.json({ error: "The server is not set up for this." }, { status: SERVER_ERROR });
  const run = ACTIONS[String(body.action)];
  if (!run) return Response.json({ error: "Unknown action." }, { status: SERVER_ERROR });
  const rpc: Rpc = (fn, args) => db.rpc(fn, args);
  try {
    return Response.json(await run(rpc, { ws: body.workspaceId, user: auth.user.id }, body));
  } catch (e) {
    if (e instanceof Refused) return Response.json({ error: e.message }, { status: e.status });
    return Response.json({ error: publicMessage(e) }, { status: SERVER_ERROR });
  }
}
