import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readEmailDoc } from "../design/email/doc.ts";
import { neededData } from "../workflows/merge.ts";
import { isUuid } from "../uuid.ts";
import { buildForSend } from "./server.ts";
import { UserError } from "../errors.ts";

// Transactional sends (docs/audienceful-gaps-plan.md G6), shared by POST /api/v1/emails/send and the send_email MCP
// tool. The email is found by its ID (slug) or id; built from its saved draft when it changed since the last build;
// refused before anything is queued when a {{field}} it needs is missing; then transactional_send (187) queues one
// message per idempotency key. Each workspace sends up to 10 a second.

export type TxResult = { id: string; status: string; repeat: boolean };
export class TxError extends UserError {
  readonly status: number;
  readonly retryAfterS?: number;
  constructor(message: string, status = 400, retryAfterS?: number) {
    super(message);
    this.status = status;
    this.retryAfterS = retryAfterS;
  }
}

const PER_SECOND = 10;
const SECOND_MS = 1000;
const MAX_FIELDS = 50;
const MAX_VALUE = 2000;
const KEY_MAX = 200;
const DATA_KEY = /^[a-z_]{1,40}$/; // lowercase letters and underscores, as {{fields}} are written

const recent = new Map<string, number[]>();
/** Up to 10 sends a second for each workspace, in this process. */
export function underRate(ws: string, now = Date.now()): boolean {
  const kept = (recent.get(ws) ?? []).filter((t) => now - t < SECOND_MS);
  if (kept.length >= PER_SECOND) {
    recent.set(ws, kept);
    return false;
  }
  kept.push(now);
  recent.set(ws, kept);
  return true;
}

/** The call's data as merge values: lowercase keys, short text values. */
export function cleanData(raw: unknown): Record<string, string> | string {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== "object" || Array.isArray(raw)) return "data must be an object.";
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length > MAX_FIELDS) return `Send up to ${MAX_FIELDS} data fields.`;
  const out: Record<string, string> = {};
  for (const [k, v] of entries) {
    if (!DATA_KEY.test(k)) return `Data field "${k}" must be lowercase letters and underscores.`;
    if (v === null || v === undefined) continue;
    if (typeof v === "object") return `Data field "${k}" must be text or a number.`;
    out[k] = String(v).slice(0, MAX_VALUE);
  }
  return out;
}

type Row = { id: string; subject: string; doc: unknown; html: string; text: string; links: string[]; preheader: string | null; draft_rev: number; built_rev: number | null };

export async function sendTransactional(db: SupabaseClient, ws: string, input: { email: unknown; to: unknown; data: unknown; key: unknown }): Promise<TxResult> {
  const ref = typeof input.email === "string" ? input.email.trim() : "";
  if (!ref) throw new TxError("Pass email: the transactional email's ID.");
  const to = typeof input.to === "string" ? input.to.trim() : "";
  if (!to) throw new TxError("Pass to: the address to send to.");
  const data = cleanData(input.data);
  if (typeof data === "string") throw new TxError(data);
  const key = typeof input.key === "string" && input.key.trim() ? input.key.trim().slice(0, KEY_MAX) : null;
  if (!underRate(ws)) throw new TxError("Up to 10 sends a second. Try again in a second.", 429, 1);

  const q = db.from("emails").select("id, subject, doc, html, text, links, preheader, draft_rev, built_rev").eq("workspace_id", ws).eq("kind", "transactional").neq("status", "archived");
  const { data: found, error } = isUuid(ref) ? await q.eq("id", ref).maybeSingle() : await q.eq("slug", ref.toLowerCase()).maybeSingle();
  if (error) throw new TxError("Couldn't read the email. Try again.", 500);
  const row = found as Row | null;
  if (!row) throw new TxError(`Email ${ref} not found.`, 404);

  // Built from the saved draft when it changed since the last send; kept on the email by transactional_send.
  let built = { html: row.html, text: row.text, links: row.links, preheader: row.preheader ?? "" };
  let build: object | null = null;
  if (row.built_rev !== row.draft_rev || !row.html) {
    const made = await buildForSend(db, ws, readEmailDoc(row.doc ?? {}, { allowHtml: true }), { subject: row.subject });
    if ("error" in made) throw new TxError(made.error);
    built = made;
    build = { rev: row.draft_rev, ...made };
  }
  const missing = neededData(row.subject, built.preheader, built.html, built.text).filter((k) => !data[k]);
  if (missing.length) throw new TxError(`Missing data: ${missing.join(", ")}.`);

  const { data: r, error: sendError } = await db.rpc("transactional_send", { p_ws: ws, p_email: row.id, p_to: to, p_data: data, p_key: key, p_build: build });
  if (sendError) {
    const known = /Check the to address|data must be an object|Email not found/.exec(sendError.message);
    throw new TxError(known ? `${known[0]}.` : "Couldn't queue the email. Try again.", known ? 400 : 500);
  }
  return r as TxResult;
}

/** One send's state, for GET /api/v1/emails/<id>. */
export async function txStatus(db: SupabaseClient, ws: string, id: string) {
  if (!isUuid(id)) return null;
  const { data } = await db
    .from("email_messages")
    .select("id, to_email, status, skip_reason, error, created_at, sent_at, delivered_at, first_open_at, first_click_at, bounced, emails!inner(slug, kind)")
    .eq("workspace_id", ws)
    .eq("id", id)
    .eq("emails.kind", "transactional")
    .maybeSingle();
  if (!data) return null;
  const m = data as unknown as { id: string; to_email: string; status: string; skip_reason: string | null; error: string | null; created_at: string; sent_at: string | null; delivered_at: string | null; first_open_at: string | null; first_click_at: string | null; bounced: string | null; emails: { slug: string | null } };
  return {
    id: m.id,
    email: m.emails.slug,
    to: m.to_email,
    status: m.status,
    reason: m.skip_reason ?? m.error ?? null,
    created_at: m.created_at,
    sent_at: m.sent_at,
    delivered_at: m.delivered_at,
    opened_at: m.first_open_at,
    clicked_at: m.first_click_at,
  };
}
