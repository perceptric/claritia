import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { checkEndpoint, newSecret, openEndpoint, sealEndpoint, WEBHOOK_EVENTS } from "../meetings/webhooks.ts";
import { isUuid } from "../uuid.ts";

// The webhook endpoints through the API (T4): GET/POST /api/v1/webhooks, PATCH/DELETE /api/v1/webhooks/<id>. The same
// endpoints Settings › Webhooks shows (via 'app'); the hooks Zapier and Make make stay at /api/v1/hooks.

export class HookError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

type Row = { id: string; host: string; secret_hint: string; events: string[]; description: string | null; active: boolean; tx_only: boolean; off_reason: string | null; off_at: string | null; failures_in_row: number; last_ok_at: string | null; last_fail_at: string | null; last_error: string | null; created_at: string };

const shape = (r: Row, url: string | null) => ({
  id: r.id, url, description: r.description, events: r.events, transactional_only: r.tx_only, active: r.active, off_reason: r.off_reason,
  failures_in_row: r.failures_in_row, secret_hint: `whsec_…${r.secret_hint}`, last_ok_at: r.last_ok_at, last_fail_at: r.last_fail_at, last_error: r.last_error, created_at: r.created_at,
});

async function rpc<T>(sb: SupabaseClient, fn: string, args: object): Promise<T> {
  const { data, error } = await sb.rpc(fn, args);
  if (error) {
    if (/too_many/.test(error.message)) throw new HookError(409, "too_many_endpoints", "A workspace can have 10 endpoints.");
    if (/not_found/.test(error.message)) throw new HookError(404, "not_found", "Endpoint not found.");
    throw new HookError(500, "server_error", "Something went wrong. Try again.");
  }
  return data as T;
}

const urlOf = async (sb: SupabaseClient, ws: string, id: string) => {
  const sealed = await rpc<string | null>(sb, "webhook_sealed", { p_ws: ws, p_id: id });
  if (!sealed) return null;
  try {
    return openEndpoint(sealed).url;
  } catch {
    return null;
  }
};

export async function listHooks(sb: SupabaseClient, ws: string) {
  const rows = await rpc<Row[]>(sb, "webhooks_list", { p_ws: ws });
  return Promise.all(rows.map(async (r) => shape(r, await urlOf(sb, ws, r.id))));
}

export async function getHook(sb: SupabaseClient, ws: string, id: string) {
  if (!isUuid(id)) throw new HookError(404, "not_found", "Endpoint not found.");
  const r = (await rpc<Row[]>(sb, "webhooks_list", { p_ws: ws })).find((x) => x.id === id);
  if (!r) throw new HookError(404, "not_found", "Endpoint not found.");
  return shape(r, await urlOf(sb, ws, id));
}

const checked = (raw: Record<string, unknown>) => {
  const r = checkEndpoint(raw);
  if ("error" in r) throw new HookError(400, "invalid_endpoint", r.error);
  if (Array.isArray(raw.events)) {
    const unknown = raw.events.filter((e) => !(WEBHOOK_EVENTS as readonly unknown[]).includes(e));
    if (unknown.length) throw new HookError(400, "unknown_event", `Unknown event: ${unknown.map(String).join(", ")}.`);
  }
  if (raw.transactional_only !== undefined && typeof raw.transactional_only !== "boolean") throw new HookError(400, "invalid_endpoint", "transactional_only must be true or false.");
  return r;
};

/** Add an endpoint. The secret comes back once, here. */
export async function addHook(sb: SupabaseClient, ws: string, raw: Record<string, unknown>) {
  const r = checked(raw);
  if (!r.url) throw new HookError(400, "missing_url", "Send the endpoint's url.");
  if (!r.events) throw new HookError(400, "missing_events", "Send the events it gets.");
  const secret = newSecret();
  const s = sealEndpoint(r.url, secret);
  const id = await rpc<string>(sb, "webhook_save", { p_ws: ws, p_id: null, p_host: s.host, p_sealed: s.sealed, p_hint: s.hint, p_events: r.events, p_description: r.description ?? "", p_active: r.active ?? true, p_by: null });
  if (raw.transactional_only === false) await rpc(sb, "webhook_tx_only", { p_ws: ws, p_id: id, p_on: false });
  return { ...(await getHook(sb, ws, id)), secret };
}

/** Change an endpoint. roll_secret: true makes a new secret, shown once in the answer. */
export async function changeHook(sb: SupabaseClient, ws: string, id: string, raw: Record<string, unknown>) {
  const was = await getHook(sb, ws, id);
  const r = checked(raw);
  const roll = raw.roll_secret === true;
  let sealed: ReturnType<typeof sealEndpoint> | null = null;
  let secret: string | null = null;
  if (r.url || roll) {
    const old = await rpc<string | null>(sb, "webhook_sealed", { p_ws: ws, p_id: id });
    if (!old) throw new HookError(404, "not_found", "Endpoint not found.");
    const open = openEndpoint(old);
    secret = roll ? newSecret() : null;
    sealed = sealEndpoint(r.url ?? open.url, secret ?? open.secret);
  }
  await rpc(sb, "webhook_save", {
    p_ws: ws, p_id: id, p_host: sealed?.host ?? null, p_sealed: sealed?.sealed ?? null, p_hint: sealed?.hint ?? null,
    p_events: r.events, p_description: r.description, p_active: r.active, p_by: null,
  });
  if (typeof raw.transactional_only === "boolean" && raw.transactional_only !== was.transactional_only) await rpc(sb, "webhook_tx_only", { p_ws: ws, p_id: id, p_on: raw.transactional_only });
  return { ...(await getHook(sb, ws, id)), ...(secret ? { secret } : {}) };
}

export async function deleteHook(sb: SupabaseClient, ws: string, id: string) {
  await getHook(sb, ws, id);
  await rpc(sb, "webhook_delete", { p_ws: ws, p_id: id });
  return { id, deleted: true };
}

/** GET /api/v1/webhook-events: every endpoint's sends, newest first. */
export async function hookEvents(sb: SupabaseClient, ws: string, o: { endpoint: string | null; status: string | null; before: string | null; limit: number }) {
  if (o.endpoint && !isUuid(o.endpoint)) throw new HookError(404, "not_found", "Endpoint not found.");
  if (o.status && !["pending", "retrying", "done", "failed"].includes(o.status)) throw new HookError(400, "invalid_status", "status is pending, retrying, done or failed.");
  const rows = await rpc<{ created_at: string }[]>(sb, "webhook_events_page", { p_ws: ws, p_endpoint: o.endpoint, p_status: o.status, p_before: o.before, p_limit: o.limit });
  return { data: rows, next_cursor: rows.length === o.limit ? rows[rows.length - 1]!.created_at : null };
}
