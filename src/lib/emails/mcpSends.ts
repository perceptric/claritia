import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readEmailDoc } from "../design/email/doc.ts";
import { fillData, neededData } from "../workflows/merge.ts";
import { isUuid } from "../uuid.ts";
import { buildForSend } from "./server.ts";
import { sendTransactional, txStatus, TxError, type TxResult } from "./transactional.ts";

// Transactional emails on the MCP server (docs/transactional-newsletter-v4-plan.md T12): preview one, list and read
// sends, and send a test. A send from an agent with no person behind it waits for approval: the answer holds a preview
// and a link to the app that works once, for 15 minutes. A person there approves it and it runs as asked.

export type ApprovalTool = "send_email" | "send_test_email";
export type Preview = { email: string; name: string; to: string[]; subject: string; preheader: string; text: string; missing: string[] };

const TOKEN_BYTES = 24;
const MAX_TESTS = 5;
const TEXT_MAX = 4000;
const SENDS_DEFAULT = 20;
const SENDS_MAX = 100;
export const APPROVAL_MINUTES = 15;
const NOT_FOUND = 404;
const TOO_MANY = 429;
const FAILED = 500;
const BASE36 = 36;

/** The stored form of an approval token: its SHA-256, in hex. */
export const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");
export const newToken = () => randomBytes(TOKEN_BYTES).toString("base64url");
// Drops one slash at the end: "https://a.com/" becomes "https://a.com"; "https://a.com" stays.
export const approveUrl = (base: string, token: string) => `${base.replace(/\/$/, "")}/emails/transactional/approve/${token}`;

type Row = { id: string; name: string; slug: string | null; subject: string; doc: unknown; html: string; text: string; preheader: string | null; draft_rev: number; built_rev: number | null; sample_data: Record<string, unknown> | null };

async function findTx(db: SupabaseClient, ws: string, ref: unknown): Promise<Row> {
  const id = typeof ref === "string" ? ref.trim() : "";
  if (!id) throw new TxError("Pass email: the transactional email's ID.");
  const q = db.from("emails").select("id, name, slug, subject, doc, html, text, preheader, draft_rev, built_rev, sample_data").eq("workspace_id", ws).eq("kind", "transactional").neq("status", "archived");
  const { data } = isUuid(id) ? await q.eq("id", id).maybeSingle() : await q.eq("slug", id.toLowerCase()).maybeSingle();
  if (!data) throw new TxError(`Email ${id} not found.`, NOT_FOUND);
  return data as Row;
}

/** The data as text values; the email's sample event when none is passed. */
function dataOf(raw: unknown, sample: Record<string, unknown> | null): Record<string, string> {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : (sample ?? {});
  return Object.fromEntries(Object.entries(src).flatMap(([k, v]) => (v === null || v === undefined || typeof v === "object" ? [] : [[k, String(v)]])));
}

/** The email as it would go with this data: subject, preview text, plain text and the fields it lacks. */
export async function previewTx(db: SupabaseClient, ws: string, ref: unknown, data: unknown, to: string[] = []): Promise<Preview & { html: string }> {
  const row = await findTx(db, ws, ref);
  let built = { html: row.html, text: row.text, preheader: row.preheader ?? "" };
  if (row.built_rev !== row.draft_rev || !row.html) {
    const made = await buildForSend(db, ws, readEmailDoc(row.doc ?? {}, { allowHtml: true }), { subject: row.subject });
    if ("error" in made) throw new TxError(made.error);
    built = made;
  }
  const vars = dataOf(data, row.sample_data);
  return {
    email: row.slug ?? row.id,
    name: row.name,
    to,
    subject: fillData(row.subject, vars),
    preheader: fillData(built.preheader, vars),
    text: fillData(built.text, vars).slice(0, TEXT_MAX),
    html: fillData(built.html, vars),
    missing: neededData(row.subject, built.preheader, built.html, built.text).filter((k) => !vars[k]),
  };
}

/** The addresses for a test: one or a list, up to 5. */
export function testAddresses(raw: unknown): string[] {
  const list = (Array.isArray(raw) ? raw : [raw]).filter((x): x is string => typeof x === "string").map((x) => x.trim()).filter(Boolean);
  if (!list.length) throw new TxError("Pass to: one address or a list of up to 5.");
  if (list.length > MAX_TESTS) throw new TxError(`Send a test to up to ${MAX_TESTS} addresses.`);
  return [...new Set(list.map((x) => x.toLowerCase()))];
}

/** A test send: the email with the data passed (or its sample event) to each address, each a new send. */
export async function sendTestTx(db: SupabaseClient, ws: string, args: { email: unknown; to: unknown; data?: unknown }): Promise<TxResult[]> {
  const row = await findTx(db, ws, args.email);
  const data = dataOf(args.data, row.sample_data);
  const stamp = Date.now().toString(BASE36);
  return testAddresses(args.to).reduce<Promise<TxResult[]>>(async (acc, to, i) => [...(await acc), await sendTransactional(db, ws, { email: row.id, to, data, key: `test:${stamp}:${i}` })], Promise.resolve([]));
}

/** Store an approval and give back its link. The token itself is never kept. */
export async function askApproval(db: SupabaseClient, ws: string, keyId: string, base: string, tool: ApprovalTool, args: Record<string, unknown>): Promise<{ url: string; preview: Preview }> {
  const to = tool === "send_test_email" ? testAddresses(args.to) : [typeof args.to === "string" ? args.to.trim() : ""];
  const full = await previewTx(db, ws, args.email, args.data, to);
  const preview: Preview = { email: full.email, name: full.name, to: full.to, subject: full.subject, preheader: full.preheader, text: full.text, missing: full.missing };
  if (tool === "send_email" && preview.missing.length) throw new TxError(`Missing data: ${preview.missing.join(", ")}.`);
  const token = newToken();
  const { error } = await db.rpc("mcp_approval_add", { p_ws: ws, p_key: keyId, p_hash: tokenHash(token), p_tool: tool, p_args: args, p_preview: preview });
  const crowded = error?.message.includes("too_many");
  if (error) throw new TxError(crowded ? "Too many sends waiting for approval. Try again in an hour." : "Couldn't save the approval. Try again.", crowded ? TOO_MANY : FAILED);
  return { url: approveUrl(base, token), preview };
}

/** The text an agent shows for an approval. */
export function approvalText(tool: ApprovalTool, p: Preview, url: string): string {
  const what = tool === "send_test_email" ? `Test of ${p.name}` : p.name;
  return `${what} to ${p.to.join(", ")} waits for approval. Open this link in the next ${APPROVAL_MINUTES} minutes to send it:\n${url}\n\nSubject: ${p.subject}\n\n${p.text}`;
}

/** Run an approved send, as the agent asked for it. */
export async function runApproved(db: SupabaseClient, ws: string, tool: string, args: Record<string, unknown>): Promise<TxResult[]> {
  if (tool === "send_test_email") return sendTestTx(db, ws, { email: args.email, to: args.to, data: args.data });
  if (tool === "send_email") return [await sendTransactional(db, ws, { email: args.email, to: args.to, data: args.data, key: args.idempotency_key })];
  throw new TxError("Unknown approval.");
}

export type SendRow = { id: string; email: string | null; to: string; status: string; reason: string | null; created_at: string; sent_at: string | null; opened_at: string | null; clicked_at: string | null };

/** The newest transactional sends, optionally for one email, one address or one status. */
export async function listSends(db: SupabaseClient, ws: string, args: { email?: unknown; to?: unknown; status?: unknown; limit?: unknown }): Promise<SendRow[]> {
  const limit = Math.min(SENDS_MAX, Math.max(1, Number(args.limit) || SENDS_DEFAULT));
  let q = db
    .from("email_messages")
    .select("id, to_email, status, skip_reason, error, created_at, sent_at, first_open_at, first_click_at, emails!inner(slug, kind)")
    .eq("workspace_id", ws)
    .eq("emails.kind", "transactional")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (typeof args.email === "string" && args.email.trim()) {
    const row = await findTx(db, ws, args.email);
    q = q.eq("email_id", row.id);
  }
  if (typeof args.to === "string" && args.to.trim()) q = q.eq("to_email", args.to.trim().toLowerCase());
  if (typeof args.status === "string" && args.status.trim()) q = q.eq("status", args.status.trim());
  const { data, error } = await q;
  if (error) throw new TxError("Couldn't read the sends. Try again.", FAILED);
  type M = { id: string; to_email: string; status: string; skip_reason: string | null; error: string | null; created_at: string; sent_at: string | null; first_open_at: string | null; first_click_at: string | null; emails: { slug: string | null } };
  return ((data ?? []) as unknown as M[]).map((m) => ({ id: m.id, email: m.emails.slug, to: m.to_email, status: m.status, reason: m.skip_reason ?? m.error, created_at: m.created_at, sent_at: m.sent_at, opened_at: m.first_open_at, clicked_at: m.first_click_at }));
}

export const getSend = txStatus;
