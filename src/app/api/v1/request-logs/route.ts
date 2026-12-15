import { logged } from "@/lib/api/log";
import { apiError } from "@/lib/api/tbShim";
import { cursorOf, keyed, limitOf } from "@/lib/api/v1";
import { isUuid } from "@/lib/uuid";

// The request log (T7): every /api/v1 call of the last 30 days, newest first. GET ?status=2xx|4xx|5xx&key=&cursor=&limit=.
// reports:read. Bodies are never kept; a 4xx or 5xx has its error's code and message.
async function get(request: Request) {
  const c = await keyed(request, "reports:read");
  if ("denied" in c) return c.denied;
  const q = new URL(request.url).searchParams;
  const before = cursorOf(q);
  if (before === false) return apiError(400, "invalid_cursor", "Use the next_cursor of the page before.");
  const status = q.get("status");
  if (status && !["2xx", "4xx", "5xx"].includes(status)) return apiError(400, "invalid_status", "status is 2xx, 4xx or 5xx.");
  const key = q.get("key");
  if (key && !isUuid(key)) return apiError(404, "not_found", "Key not found.");
  const limit = limitOf(q, 100);
  const { data, error } = await c.sb.rpc("api_requests_page", { p_ws: c.workspaceId, p_class: status, p_key: key, p_before: before, p_limit: limit });
  if (error) return apiError(500, "server_error", "Couldn't read the log. Try again.");
  const rows = (data ?? []) as { created_at: string }[];
  return Response.json({ data: rows, next_cursor: rows.length === limit ? rows[rows.length - 1]!.created_at : null });
}

export const GET = logged("/api/v1/request-logs", get);
