import Anthropic from "@anthropic-ai/sdk";
import { cachedStep, hashKey, usageOf } from "@/lib/ai/cache";
import { blankDoc, readDoc } from "@/lib/pages/blocks";
import { ABOUT_MAX, ASK_MAX, PAGE_MODEL, PAGE_SCHEMA, PAGE_SYSTEM, changeMessage, readAnswer, writeMessage, type Choice, type TiaContext } from "@/lib/pages/tia";
import { UserError, dbError } from "@/lib/errors";
import { requireUser, roleIn, type Auth } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { isUuid } from "@/lib/uuid";
import { bad, fail } from "@/lib/http";

// Tia on landing pages (docs/conversion-layout-plan.md Part 5). Any member.
//   write: { workspaceId, about } → { id, slug, written }. Tia writes the first version of a page from one line and
//     the page is saved as a draft. Without Tia on this server, the page starts from blankDoc (written: false).
//   change: { workspaceId, ask, doc, picked? } → { doc, say }. Tia changes the page from plain words; the editor
//     shows the result (with Undo) and saves it.
// One Claude Sonnet call with structured output through the step cache: the same ask on the same page replays.

const MAX_TOKENS = 8000;
const TIMEOUT_MS = 90_000;
const RETRIES = 2;
const PICK_MAX = 50;
const NAME_FALLBACK_MAX = 60;
const NOT_FOUND = 404;
const NO_SERVICE = 503;
const BAD_GATEWAY = 502;

type Body = { workspaceId?: unknown; mode?: unknown; about?: unknown; ask?: unknown; doc?: unknown; picked?: unknown };

async function contextFor(auth: Auth, ws: string): Promise<TiaContext> {
  const [w, f, m] = await Promise.all([
    auth.sb.from("workspaces").select("name").eq("id", ws).maybeSingle(),
    auth.sb.from("forms").select("id, name").eq("workspace_id", ws).eq("kind", "built").order("updated_at", { ascending: false }).limit(PICK_MAX),
    auth.sb.from("meeting_types").select("id, name").eq("workspace_id", ws).eq("active", true).order("updated_at", { ascending: false }).limit(PICK_MAX),
  ]);
  const err = w.error ?? f.error ?? m.error;
  if (err) throw dbError(err);
  return { team: String((w.data as { name?: string } | null)?.name ?? ""), forms: (f.data ?? []) as Choice[], meetings: (m.data ?? []) as Choice[] };
}

/** One structured call: Tia's answer as parsed JSON, or a plain error a person can act on. */
async function ask(apiKey: string, content: string, effort: "low" | "medium") {
  const client = new Anthropic({ apiKey, maxRetries: RETRIES, timeout: TIMEOUT_MS });
  const res = await client.beta.messages.create({
    model: PAGE_MODEL,
    max_tokens: MAX_TOKENS,
    output_config: { effort, format: { type: "json_schema", schema: PAGE_SCHEMA } },
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: PAGE_SYSTEM,
    messages: [{ role: "user", content }],
  });
  if (res.stop_reason === "refusal") throw new UserError("Tia can't write that. Try other words.");
  if (res.stop_reason === "max_tokens") throw new UserError("That page came out too long. Ask for less.");
  const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  try {
    return { result: JSON.parse(text) as unknown, model: PAGE_MODEL, usage: usageOf(res.usage) };
  } catch {
    throw new UserError("Tia's answer couldn't be read. Try again.");
  }
}

export async function POST(request: Request) {
  const auth = await requireUser(request);
  if ("denied" in auth) return auth.denied;
  const b = (await request.json().catch(() => ({}))) as Body;
  const ws = typeof b.workspaceId === "string" && isUuid(b.workspaceId) ? b.workspaceId : null;
  if (!ws || !(await roleIn(auth, ws))) return bad("Workspace not found.", NOT_FOUND);
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  const db = serviceClient();
  const rpc = (fn: string, args: Record<string, unknown>) => (db ?? auth.sb).rpc(fn, args);
  try {
    if (b.mode === "write") {
      const about = typeof b.about === "string" ? b.about.trim() : "";
      if (!about) return bad("Say what the page is for.");
      if (about.length > ABOUT_MAX) return bad("Keep it to one line.");
      const save = async (name: string, doc: unknown, written: boolean) => {
        const { data, error } = await auth.sb.rpc("landing_page_save", { p_ws: ws, p_id: null, p_name: name || about.slice(0, NAME_FALLBACK_MAX), p_slug: null, p_doc: doc });
        if (error) throw dbError(error);
        return Response.json({ ...(data as { id: string; slug: string }), written });
      };
      if (!apiKey || !db) return await save("", blankDoc(), false);
      const c = await contextFor(auth, ws);
      const r = await cachedStep(rpc, ws, "page_write", hashKey(PAGE_MODEL, "page-write-1", about, c), () => ask(apiKey, writeMessage(about, c), "medium"));
      const page = readAnswer(r.result, null, c);
      if (page.doc.blocks.length === 0) return bad("Tia didn't write a page. Try again.", BAD_GATEWAY);
      return await save(page.name, page.doc, true);
    }
    if (b.mode === "change") {
      const said = typeof b.ask === "string" ? b.ask.trim() : "";
      if (!said) return bad("Say what to change.");
      if (said.length > ASK_MAX) return bad("Ask for less at a time.");
      if (!apiKey || !db) return bad("Tia isn't set up on this server.", NO_SERVICE);
      const doc = readDoc(b.doc);
      const picked = typeof b.picked === "string" ? b.picked : "";
      const c = await contextFor(auth, ws);
      const r = await cachedStep(rpc, ws, "page_change", hashKey(PAGE_MODEL, "page-change-1", said, doc, picked, c), () => ask(apiKey, changeMessage(said, doc, picked, c), "low"));
      const page = readAnswer(r.result, doc, c);
      if (page.doc.blocks.length === 0) return bad("Tia didn't change the page. Try other words.", BAD_GATEWAY);
      return Response.json({ doc: page.doc, say: page.say });
    }
    return bad("Unknown request.");
  } catch (e) {
    return fail(e, BAD_GATEWAY);
  }
}
