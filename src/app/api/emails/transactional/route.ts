import { requireUser, roleIn } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { isUuid } from "@/lib/uuid";
import { bad } from "@/lib/http";
import { sendTransactional, TxError } from "@/lib/emails/transactional";
import { runApproved, tokenHash } from "@/lib/emails/mcpSends";

// Email › Transactional, from the app (docs/transactional-newsletter-v4-plan.md T7, T12). POST { workspaceId, action }:
// - resend { id }: the send again, to the same address with the same data and a new idempotency key; answers { id }.
// - approval { token }: what an agent asked to send, for the approve page.
// - approve { token }: send it. Works once, within 15 minutes, for a workspace owner.

type Body = { workspaceId?: unknown; action?: unknown; id?: unknown; token?: unknown };
type Approval = { id: string; workspace_id: string; tool: string; args: Record<string, unknown>; preview: Record<string, unknown>; expires_at: string; used_at: string | null; expired: boolean; result: unknown; key_name: string | null };

const NOT_FOUND = 404;
const FORBIDDEN = 403;
const GONE = 410;
const FAILED = 500;
// A token from the approve link: "Ab3_x-…" (20 to 100 letters, digits, - and _) passes; "abc" or "a b" fails.
const TOKEN = /^[A-Za-z0-9_-]{20,100}$/;

const txFail = (e: unknown) => (e instanceof TxError ? bad(e.message, e.status) : bad("Couldn't send it. Try again.", FAILED));

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const b = (await request.json().catch(() => ({}))) as Body;
  const ws = typeof b.workspaceId === "string" && isUuid(b.workspaceId) ? b.workspaceId : null;
  if (!ws) return bad("Workspace not found.", NOT_FOUND);
  const role = await roleIn(auth, ws);
  if (!role) return bad("Workspace not found.", NOT_FOUND);
  const db = serviceClient();
  if (!db) return bad("The server is not set up for this.", FAILED);

  if (b.action === "resend") {
    const id = typeof b.id === "string" && isUuid(b.id) ? b.id : null;
    if (!id) return bad("Send not found.", NOT_FOUND);
    const { data: m } = await db.from("email_messages").select("id, to_email, vars, email_id, emails!inner(kind)").eq("workspace_id", ws).eq("id", id).eq("emails.kind", "transactional").maybeSingle();
    if (!m) return bad("Send not found.", NOT_FOUND);
    try {
      const r = await sendTransactional(db, ws, { email: m.email_id, to: m.to_email, data: m.vars ?? {}, key: `resend:${id}:${Date.now()}` });
      return Response.json({ id: r.id, status: r.status });
    } catch (e) {
      return txFail(e);
    }
  }

  const token = typeof b.token === "string" && TOKEN.test(b.token) ? b.token : null;
  if (!token) return bad("This link isn't valid.", NOT_FOUND);
  const hash = tokenHash(token);
  if (b.action === "approval") {
    const { data } = await db.rpc("mcp_approval_read", { p_hash: hash });
    const a = data as Approval | null;
    if (!a || a.workspace_id !== ws) return bad("This link isn't valid.", NOT_FOUND);
    return Response.json({ tool: a.tool, preview: a.preview, expires_at: a.expires_at, used_at: a.used_at, expired: a.expired, result: a.result, key_name: a.key_name });
  }
  if (b.action === "approve") {
    if (role !== "owner") return bad("Only a workspace owner can approve a send.", FORBIDDEN);
    const { data } = await db.rpc("mcp_approval_take", { p_hash: hash, p_user: auth.user.id });
    const a = data as { id: string; workspace_id: string; tool: string; args: Record<string, unknown> } | null;
    if (!a || a.workspace_id !== ws) return bad("This link was used or ran out. Ask again from Claude.", GONE);
    try {
      const sent = await runApproved(db, ws, a.tool, a.args);
      await db.rpc("mcp_approval_result", { p_id: a.id, p_result: { sent } });
      return Response.json({ sent });
    } catch (e) {
      await db.rpc("mcp_approval_result", { p_id: a.id, p_result: { error: e instanceof TxError ? e.message : "failed" } });
      return txFail(e);
    }
  }
  return bad("Unknown action.");
}
