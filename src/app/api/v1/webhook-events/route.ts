import { logged } from "@/lib/api/log";
import { apiError } from "@/lib/api/tbShim";
import { cursorOf, keyed, limitOf } from "@/lib/api/v1";
import { HookError, hookEvents } from "@/lib/webhooks/api";

// Every endpoint's sends of the last 30 days, newest first (T4): GET ?endpoint=&status=&cursor=&limit=. webhooks:read.
async function get(request: Request) {
  const c = await keyed(request, "webhooks:read");
  if ("denied" in c) return c.denied;
  const q = new URL(request.url).searchParams;
  const before = cursorOf(q);
  if (before === false) return apiError(400, "invalid_cursor", "Use the next_cursor of the page before.");
  try {
    return Response.json(await hookEvents(c.sb, c.workspaceId, { endpoint: q.get("endpoint"), status: q.get("status"), before, limit: limitOf(q) }));
  } catch (e) {
    return e instanceof HookError ? apiError(e.status, e.code, e.message) : apiError(500, "server_error", "Something went wrong. Try again.");
  }
}

export const GET = logged("/api/v1/webhook-events", get);
