// Settings › Webhooks on the server (206, T4): list, add, change, roll the secret, delete, the last sends, a test send
// and Send again. Each takes the jobs queue's Rpc (the service client in the route, Postgres in tests) and the caller;
// owners change things, everyone in the workspace can look. Server only. It lived with Scheduling's routes until
// Scheduling was removed; the person events stay.

import type { Rpc } from "../jobs.ts";
import { dbError, UserError } from "../errors.ts";
import { roles } from "../roleCache.ts";
import { rpcOr } from "../rpcCompat.ts";
import { isUuid } from "../uuid.ts";
import { checkEndpoint, isEvent, newSecret, openEndpoint, sampleBody, sealEndpoint, sendWebhook, WEBHOOK_EVENTS } from "./endpoints.ts";

export type Actor = { ws: string; user: string };
type Role = "owner" | "member";

const BAD_REQUEST = 400;
const FORBIDDEN = 403;
const NOT_FOUND = 404;
const CONFLICT = 409;
const LAST_SENDS = 50;

/** A refusal the route sends back as is: a status and a line for the person. */
export class Refused extends UserError {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// Errors the database functions raise, in plain words.
const WORDS: Record<string, [number, string]> = {
  not_member: [NOT_FOUND, "Workspace not found."],
  not_found: [NOT_FOUND, "Not found."],
  too_many: [CONFLICT, "A workspace can have up to 10 webhooks."],
  no_address: [BAD_REQUEST, "Add the address."],
};

async function call<T>(rpc: Rpc, fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await rpc(fn, args);
  if (error) {
    const code = Object.keys(WORDS).find((k) => error.message.includes(k));
    if (code) throw new Refused(WORDS[code]![0], WORDS[code]![1]);
    throw dbError(error);
  }
  return data as T;
}

/**
 * The caller's role, or a refusal when they aren't in the workspace: one row (meetings_role, 088; the name stayed),
 * kept up to 60 s in this process (src/lib/roleCache.ts).
 */
export async function roleOf(rpc: Rpc, a: Actor): Promise<{ role: Role }> {
  if (!isUuid(a.ws) || !isUuid(a.user)) throw new Refused(NOT_FOUND, "Workspace not found.");
  const role = await roles.get(a.ws, a.user, async () => {
    const r = await rpcOr<string | null>(rpc, "meetings_role", { p_ws: a.ws, p_user: a.user }, async () => {
      const all = await rpc("meetings_members", { p_ws: a.ws });
      if (all.error) return { data: null, error: all.error };
      return { data: ((all.data as { id: string; role: Role }[] | null) ?? []).find((m) => m.id === a.user)?.role ?? null, error: null };
    });
    if (r.error) throw dbError(r.error);
    return r.data ?? null;
  });
  if (!role) throw new Refused(NOT_FOUND, "Workspace not found.");
  return { role: role === "owner" ? "owner" : "member" };
}

async function owner(rpc: Rpc, a: Actor) {
  const { role } = await roleOf(rpc, a);
  if (role !== "owner") throw new Refused(FORBIDDEN, "Only workspace owners can change this.");
}

const idOf = (id: unknown): string => {
  if (typeof id !== "string" || !isUuid(id)) throw new Refused(NOT_FOUND, "Not found.");
  return id;
};

async function sealedOf(rpc: Rpc, a: Actor, id: string): Promise<string> {
  const was = await call<string | null>(rpc, "webhook_sealed", { p_ws: a.ws, p_id: id });
  if (!was) throw new Refused(NOT_FOUND, "Not found.");
  return was;
}

export async function listWebhooks(rpc: Rpc, a: Actor) {
  const { role } = await roleOf(rpc, a);
  return { owner: role === "owner", endpoints: await call<unknown[]>(rpc, "webhooks_list", { p_ws: a.ws }), events: WEBHOOK_EVENTS };
}

/** Add an endpoint. The secret comes back once, here. */
export async function addWebhook(rpc: Rpc, a: Actor, raw: unknown, key?: string): Promise<{ id: string; secret: string }> {
  await owner(rpc, a);
  const r = checkEndpoint(raw);
  if ("error" in r) throw new Refused(BAD_REQUEST, r.error);
  if (!r.url) throw new Refused(BAD_REQUEST, "Add the address.");
  const secret = newSecret();
  const s = sealEndpoint(r.url, secret, key);
  const id = await call<string>(rpc, "webhook_save", {
    p_ws: a.ws, p_id: null, p_host: s.host, p_sealed: s.sealed, p_hint: s.hint,
    p_events: r.events ?? [...WEBHOOK_EVENTS], p_description: r.description ?? "", p_active: true, p_by: a.user,
  });
  return { id, secret };
}

/** Change an endpoint's address, events, note or pause. A new address keeps the secret. */
export async function changeWebhook(rpc: Rpc, a: Actor, rawId: unknown, raw: unknown, key?: string): Promise<{ ok: true }> {
  await owner(rpc, a);
  const id = idOf(rawId);
  const r = checkEndpoint(raw);
  if ("error" in r) throw new Refused(BAD_REQUEST, r.error);
  const sealed = r.url ? sealEndpoint(r.url, openEndpoint(await sealedOf(rpc, a, id), key).secret, key) : null;
  await call(rpc, "webhook_save", {
    p_ws: a.ws, p_id: id, p_host: sealed?.host ?? null, p_sealed: sealed?.sealed ?? null, p_hint: sealed?.hint ?? null,
    p_events: r.events, p_description: r.description, p_active: r.active, p_by: a.user,
  });
  return { ok: true };
}

/** A new secret for an endpoint, shown once. The old one stops working at once. */
export async function rollSecret(rpc: Rpc, a: Actor, rawId: unknown, key?: string): Promise<{ secret: string }> {
  await owner(rpc, a);
  const id = idOf(rawId);
  const was = await sealedOf(rpc, a, id);
  const secret = newSecret();
  const s = sealEndpoint(openEndpoint(was, key).url, secret, key);
  await call(rpc, "webhook_save", { p_ws: a.ws, p_id: id, p_host: s.host, p_sealed: s.sealed, p_hint: s.hint, p_events: null, p_description: null, p_active: null, p_by: a.user });
  return { secret };
}

export async function deleteWebhook(rpc: Rpc, a: Actor, rawId: unknown): Promise<{ ok: true }> {
  await owner(rpc, a);
  await call(rpc, "webhook_delete", { p_ws: a.ws, p_id: idOf(rawId) });
  return { ok: true };
}

export async function webhookSends(rpc: Rpc, a: Actor, rawId: unknown) {
  await owner(rpc, a);
  return { sends: await call<unknown[]>(rpc, "webhook_deliveries_list", { p_ws: a.ws, p_endpoint: idOf(rawId), p_limit: LAST_SENDS }) };
}

/** Send a sample right away and say how it went. It shows with the endpoint's other sends. */
export async function testWebhook(rpc: Rpc, a: Actor, rawId: unknown, event: unknown, key?: string) {
  await owner(rpc, a);
  const id = idOf(rawId);
  const was = await sealedOf(rpc, a, id);
  const ev = isEvent(event) ? event : WEBHOOK_EVENTS[0];
  const body = sampleBody(ev, a.ws);
  const sendId = await call<string>(rpc, "webhook_test_add", { p_ws: a.ws, p_endpoint: id, p_event: ev, p_body: body });
  const ep = openEndpoint(was, key);
  const r = await sendWebhook({ url: ep.url, secret: ep.secret, delivery: sendId, body });
  const status = r.status === "done" ? "done" : "failed";
  const error = r.status === "done" ? null : r.error;
  await call(rpc, "webhook_done", { p_id: sendId, p_status: status, p_code: r.code, p_error: error, p_head: r.head ?? null, p_next_s: null });
  return { status, code: r.code, error };
}

export async function resendWebhook(rpc: Rpc, a: Actor, send: unknown) {
  await owner(rpc, a);
  await call(rpc, "webhook_resend", { p_ws: a.ws, p_id: idOf(send) });
  return { ok: true };
}
