// The request log (T7): every /api/v1 call, kept 30 days in api_requests (206). A route's handler is wrapped with
// logged(route, handler): the answer goes out first, then one row is written with next's after(), so logging never
// slows a call. The row has the method, the route's pattern (never its values), the status, the time taken, the key
// and the request id; for a 4xx or 5xx, the error's code and message. Bodies are never kept. Every answer carries
// X-Request-Id: the caller's own (up to 100 characters) or a new one.

import { after } from "next/server";
import { hashKey, keyFromHeader } from "../apiKeys.ts";
import { serviceClient } from "../serviceClient.ts";
import { apiError } from "./tbShim.ts";

const ID_MAX = 100;

/** The caller's X-Request-Id when it's usable, or a new req_ id. */
export function requestIdOf(request: Request): string {
  const raw = request.headers.get("x-request-id")?.trim() ?? "";
  return raw && raw.length <= ID_MAX && /^[\x21-\x7e]+$/.test(raw) ? raw : `req_${crypto.randomUUID().replace(/-/g, "")}`;
}

/** An error answer's code and message, from T-A's shape ({ error: { code, message } }) or the older { error: "..." }. */
export function errorOf(body: unknown): { code: string | null; message: string | null } {
  const e = body && typeof body === "object" ? (body as { error?: unknown }).error : null;
  if (typeof e === "string") return { code: null, message: e.slice(0, 300) };
  if (e && typeof e === "object") {
    const o = e as { code?: unknown; message?: unknown };
    return { code: typeof o.code === "string" ? o.code.slice(0, 60) : null, message: typeof o.message === "string" ? o.message.slice(0, 300) : null };
  }
  return { code: null, message: null };
}

export type LogRow = { hash: string; method: string; route: string; status: number; ms: number; requestId: string; code: string | null; message: string | null };
export type LogDeps = { write?: (row: LogRow) => Promise<void>; later?: (fn: () => Promise<void>) => void; now?: () => number };

const writeRow = async (r: LogRow) => {
  const sb = serviceClient();
  if (!sb) return;
  await sb.rpc("api_request_log", {
    p_hash: r.hash, p_method: r.method, p_route: r.route, p_status: r.status, p_ms: r.ms, p_request_id: r.requestId, p_code: r.code, p_message: r.message,
  });
};

/** Run after the answer went; outside a request (tests, scripts) run now. */
const afterAnswer = (fn: () => Promise<void>) => {
  try {
    after(fn);
  } catch {
    void fn().catch(() => {});
  }
};

/** Wrap a route handler so its calls are logged and answered with X-Request-Id. `route`: the path pattern. */
export function logged<A extends unknown[]>(route: string, handler: (request: Request, ...rest: A) => Promise<Response> | Response, d: LogDeps = {}) {
  return async (request: Request, ...rest: A): Promise<Response> => {
    const now = d.now ?? (() => performance.now());
    const start = now();
    const incoming = requestIdOf(request);
    let res: Response;
    try {
      res = await handler(request, ...rest);
    } catch {
      res = apiError(500, "server_error", "Something went wrong. Try again.");
    }
    const requestId = res.headers.get("x-request-id") ?? incoming;
    // Answers made with Response.json have open headers; a copy covers any that don't.
    try {
      res.headers.set("x-request-id", requestId);
    } catch {
      res = new Response(res.body, res);
      res.headers.set("x-request-id", requestId);
    }
    const key = keyFromHeader(request.headers.get("authorization"));
    if (key) {
      const copy = res.status >= 400 ? res.clone() : null;
      const ms = Math.round(now() - start);
      const status = res.status;
      (d.later ?? afterAnswer)(async () => {
        const err = copy ? errorOf(await copy.json().catch(() => null)) : { code: null, message: null };
        await (d.write ?? writeRow)({ hash: hashKey(key), method: request.method, route, status, ms, requestId, code: err.code, message: err.message }).catch(() => {});
      });
    }
    return res;
  };
}
