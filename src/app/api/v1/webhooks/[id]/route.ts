import { logged } from "@/lib/api/log";
import { apiError, jsonBody, keyed } from "@/lib/api/v1";
import { changeHook, deleteHook, getHook, HookError } from "@/lib/webhooks/api";

// One webhook endpoint (T4). GET (webhooks:read); PATCH { url?, events?, description?, active?, transactional_only?,
// roll_secret? } and DELETE (webhooks:write). Turning an endpoint back on (active: true) starts its failure count again.

type Ctx = { params: Promise<{ id: string }> };
const fail = (e: unknown, rid: string) => (e instanceof HookError ? apiError(rid, e.status, e.code, e.message) : apiError(rid, 500, "server_error", "Something went wrong. Try again."));

async function get(request: Request, { params }: Ctx) {
  const c = await keyed(request, "webhooks:read");
  if ("denied" in c) return c.denied;
  try {
    return Response.json(await getHook(c.sb, c.workspaceId, (await params).id));
  } catch (e) {
    return fail(e, c.rid);
  }
}

async function patch(request: Request, { params }: Ctx) {
  const c = await keyed(request, "webhooks:write");
  if ("denied" in c) return c.denied;
  const b = await jsonBody(request);
  if (!b) return apiError(c.rid, 400, "invalid_json", "Send a JSON object.");
  try {
    return Response.json(await changeHook(c.sb, c.workspaceId, (await params).id, b));
  } catch (e) {
    return fail(e, c.rid);
  }
}

async function del(request: Request, { params }: Ctx) {
  const c = await keyed(request, "webhooks:write");
  if ("denied" in c) return c.denied;
  try {
    return Response.json(await deleteHook(c.sb, c.workspaceId, (await params).id));
  } catch (e) {
    return fail(e, c.rid);
  }
}

export const GET = logged("/api/v1/webhooks/{id}", get);
export const PATCH = logged("/api/v1/webhooks/{id}", patch);
export const DELETE = logged("/api/v1/webhooks/{id}", del);
