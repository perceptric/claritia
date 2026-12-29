import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cachedStep, hashKey } from "../ai/cache.ts";
import { appBase } from "../billing.ts";
import { EMAIL_CHAT_MODEL, EMAIL_CHAT_SYSTEM, EMAIL_CHAT_TOOLS, runEmailChat, type EmailChatCtx, type EmailChatResult, type Model } from "../design/email/chat.ts";
import { readEmailDoc, type EmailDoc } from "../design/email/doc.ts";
import { shapeOf } from "../design/email/shape.ts";
import { compileWithKit, loadKits, type KitRow } from "../design/email/server.ts";
import { readSystem } from "../design/model.ts";
import { extractLinks } from "../email/track.ts";
import { sendCheck } from "./sendCheck.ts";
import { expandBlockSnippets, fillInlineSnippets, markReaderVars, snippetIds, type SnippetRow } from "./snippets.ts";
import { viaLink } from "../share/channels.ts";
import { emailTokens } from "../design/email/look.ts";
import { kitsBrandFirst } from "../brand/workspaceKit.ts";

// What the Email Studio's server parts share (docs/email-studio-plan.md Parts 3, 5 and 9): the brand and the forms
// a button can lead to for one email (the studio's chat and the MCP tools), one chat turn through the
// step cache, and an email's blocks made into what's sent (the send route and the MCP tools).

/** How many of the team's last emails a new one is compared with. */
const RECENT = 6;

/** The email's brand kit (the one it names, else the workspace's first), its styles, and the link targets. */
export async function emailChatParts(db: SupabaseClient, ws: string, doc: EmailDoc): Promise<Pick<EmailChatCtx, "system" | "tokens" | "brand" | "links" | "recent">> {
  const cols = "id, name, tokens, notes, brief, design";
  const base = appBase();
  const [named, first, forms, last] = await Promise.all([
    doc.kitId ? db.from("brand_kits").select(cols).eq("workspace_id", ws).eq("id", doc.kitId).maybeSingle() : Promise.resolve({ data: null }),
    // The workspace's brand (the kit it set, src/lib/brand/workspaceKit.ts), for an email that names no kit.
    kitsBrandFirst<Record<string, unknown>>(db, ws, `${cols}, tokens`).then((r) => ({ data: (r.data ?? [])[0] ?? null })),
    // A failed read leaves a list empty, and link_to then says there's nothing to link to.
    db.from("forms").select("id, name").eq("workspace_id", ws).eq("status", "live").order("updated_at", { ascending: false }).limit(40),
    // The team's last emails, for a layout of its own; without them she just isn't told.
    db.from("emails").select("doc").eq("workspace_id", ws).neq("status", "archived").order("updated_at", { ascending: false }).limit(RECENT),
  ]);
  const kit = (named.data ?? first.data) as { name: string; tokens: unknown; notes: string[] | null; brief: string | null; design: unknown } | null;
  const tokens = emailTokens(kit?.tokens);
  return {
    tokens,
    system: readSystem(kit?.design ?? {}, tokens),
    brand: kit ? { name: kit.name, brief: kit.brief || (kit.notes ?? []).join("\n") } : null,
    recent: ((last.data ?? []) as { doc: unknown }[]).flatMap((e) => (e.doc ? [shapeOf(readEmailDoc(e.doc))] : [])).filter((s) => s.length > 2),
    links: {
      forms: ((forms.data ?? []) as { id: string; name: string }[]).map((f) => ({ id: f.id, name: f.name, url: viaLink(`${base}/f/${f.id}`, "email") })),
    },
  };
}

/** One chat turn on an email through the step cache: the same request replays without calling the model. */
export async function emailChatTurn(db: SupabaseClient, model: Model, ws: string, ctx: EmailChatCtx, message: string): Promise<EmailChatResult> {
  const rpc = (fn: string, args: Record<string, unknown>) => db.rpc(fn, args);
  const key = hashKey(EMAIL_CHAT_MODEL, EMAIL_CHAT_SYSTEM, EMAIL_CHAT_TOOLS, { ...ctx, recent: undefined }, message);
  return (
    await cachedStep(rpc, ws, "email_chat", key, async () => {
      const { usage, ...result } = await runEmailChat(model, message, ctx);
      return { result, model: EMAIL_CHAT_MODEL, usage, keep: !!result.reply && !result.ask };
    })
  ).result;
}

/**
 * An email's blocks made into what goes out (the same draft styles the builder shows), or the check's first block.
 * With `final` (a real send, not a test) the send check's stops count too: a placeholder or a broken link. `live`: a
 * workflow going live, built with these kits' published styles.
 */
export async function buildForSend(db: SupabaseClient, ws: string, doc: EmailDoc, final?: { subject: string }, live?: KitRow[]): Promise<{ html: string; text: string; links: string[]; preheader: string } | { error: string }> {
  if (final) {
    const stop = sendCheck(doc, final.subject).stops[0];
    if (stop) return { error: stop };
  }
  const snippets = await loadSnippets(db, ws, doc);
  if ("error" in snippets) return snippets;
  const expanded = expandBlockSnippets(doc, snippets.rows);
  if ("error" in expanded) return expanded;
  const kits = live ?? (await loadKits(db, ws, [doc.kitId]));
  let built;
  try {
    built = compileWithKit(expanded.doc, kits, live ? "live" : "draft");
  } catch {
    return { error: "This email couldn't be built." };
  }
  const blocked = built.notes.find((n) => n.level === "block");
  if (blocked) return { error: blocked.text };
  // Inline snippets become markers the send fills per reader; the mark asks the send for each reader's values.
  const html = fillInlineSnippets(built.html, snippets.rows, true);
  if ("error" in html) return html;
  const text = fillInlineSnippets(built.text, snippets.rows, false);
  if ("error" in text) return text;
  const out = markReaderVars(html.body);
  return { html: out, text: text.body, links: extractLinks(out), preheader: doc.settings.preheader ?? "" };
}

/** The workspace's snippets an email uses (docs/v4-kb.md), by id; archived ones are missing, and the build says so. */
async function loadSnippets(db: SupabaseClient, ws: string, doc: EmailDoc): Promise<{ rows: Map<string, SnippetRow> } | { error: string }> {
  const ids = snippetIds(doc);
  if (!ids.length) return { rows: new Map() };
  const { data, error } = await db.rpc("snippets_for", { p_ws: ws, p_ids: ids });
  if (error) return { error: "The email's snippets couldn't be loaded. Try again." };
  return { rows: new Map(((data ?? []) as SnippetRow[]).map((r) => [r.id, r])) };
}
