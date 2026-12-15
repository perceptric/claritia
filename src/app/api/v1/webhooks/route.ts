import { logged } from "@/lib/api/log";
import { apiError } from "@/lib/api/tbShim";
import { jsonBody, keyed } from "@/lib/api/v1";
import { addHook, HookError, listHooks } from "@/lib/webhooks/api";

// Webhook endpoints (docs/transactional-newsletter-v4-plan.md T4). GET lists them (webhooks:read). POST adds one
// (webhooks:write): { url, events, description?, transactional_only? }; the signing secret is in the answer once.

const fail = (e: unknown) => (e instanceof HookError ? apiError(e.status, e.code, e.message) : apiError(500, "server_error", "Something went wrong. Try again."));

async function get(request: Request) {
  const c = await keyed(request, "webhooks:read");
  if ("denied" in c) return c.denied;
  try {
    return Response.json({ data: await listHooks(c.sb, c.workspaceId) });
  } catch (e) {
    return fail(e);
  }
}

async function post(request: Request) {
  const c = await keyed(request, "webhooks:write");
  if ("denied" in c) return c.denied;
  const b = await jsonBody(request);
  if (!b) return apiError(400, "invalid_json", "Send a JSON object.");
  try {
    return Response.json(await addHook(c.sb, c.workspaceId, b), { status: 201 });
  } catch (e) {
    return fail(e);
  }
}

export const GET = logged("/api/v1/webhooks", get);
export const POST = logged("/api/v1/webhooks", post);
