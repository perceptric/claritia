import { bodyOf } from "@/lib/body";
import { isMember } from "@/lib/contacts/server";
import { findItem, updateItem } from "@/lib/campaigns/server";
import { suiteCall, suiteKey, SUITE_CONNECT, type SuiteApp } from "@/lib/agent/suite";
import { bad, publicMessage } from "@/lib/http";
import { requireUser } from "@/lib/serverAuth";
import { serviceClient } from "@/lib/serviceClient";
import { isUuid } from "@/lib/uuid";

// A campaign's social or blog piece in Claritia's own editor (docs/tia-campaigns-plan.md Part 4). The words live in
// Capybaroar or Arrowsterr; this reads them and saves them back with the team's key, and marks the piece as a
// person's, so Tia leaves it alone unless asked.
//   GET ?workspaceId=&pieceId= → { piece, social?, blog? }
//   POST { workspaceId, pieceId, social: { text, thread, publish_at } } → saves the post (a draft stays a draft)
//   POST { workspaceId, pieceId, blog: { markdown, title, meta_description } } → saves the draft
//   POST { workspaceId, pieceId, score: true } → { score }: Arrowsterr's score for the draft

export const maxDuration = 60;
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const MAX_POSTS = 24;
const MAX_TEXT = 100_000;
const NOT_FOUND = 404;
const NOT_SET_UP = 500;
const NOT_CONNECTED = 409;
const APP_FAILED = 502;

/** A Capybaroar post as the editor needs it, whichever way get_post nests it. */
function socialOf(json: unknown) {
  const j = obj(json);
  const p = Object.keys(obj(j.post)).length ? obj(j.post) : j;
  const thread = arr(p.thread).map((t) => str(obj(t).text));
  const channels = arr(p.channels).map((c) => obj(c));
  const ids = arr(p.channel_ids).map(str).filter(Boolean);
  return {
    text: str(p.text) || str(p.content),
    thread,
    publish_at: str(p.publish_at) || str(p.scheduled_at),
    status: str(p.status),
    channel_ids: ids.length ? ids : channels.map((c) => str(c.channel_id) || str(c.id)).filter(Boolean),
  };
}
/** Capybaroar's channels with their limits, for the editor's counters. */
function channelsOf(json: unknown) {
  const j = obj(json);
  const list = Array.isArray(json) ? json : arr(j.channels);
  return list.map((c) => {
    const o = obj(c);
    return { id: str(o.id), name: str(o.name) || str(o.username), network: str(o.network_name) || str(o.network), character_limit: Number(o.character_limit) || 0, thread: o.thread === true };
  });
}
function blogOf(json: unknown, text: string) {
  const j = obj(json);
  const d = Object.keys(obj(j.draft)).length ? obj(j.draft) : j;
  return { markdown: str(d.markdown) || str(d.content) || (json ? "" : text), title: str(d.title), meta_description: str(d.meta_description) || str(d.description), slug: str(d.slug), status: str(d.status) };
}

async function setup(request: Request, wsRaw: unknown, pieceRaw: unknown) {
  const auth = await requireUser(request);
  if ("denied" in auth) return { denied: auth.denied };
  const ws = typeof wsRaw === "string" && isUuid(wsRaw) ? wsRaw : "";
  if (!ws || !(await isMember(auth, ws))) return { denied: bad("Workspace not found.", NOT_FOUND) };
  const db = serviceClient();
  if (!db) return { denied: bad("The server is not set up for this.", NOT_SET_UP) };
  const piece = await findItem(db, ws, pieceRaw);
  if (piece.app === "claritia") return { denied: bad("This piece is edited in Claritia.") };
  const app = piece.app as SuiteApp;
  const key = await suiteKey(db, ws, app);
  if (!key) return { denied: bad(`${SUITE_CONNECT[app]} to edit this piece.`, NOT_CONNECTED) };
  return { db, ws, piece, app, key };
}

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  try {
    const s = await setup(request, q.get("workspaceId"), q.get("pieceId"));
    if ("denied" in s) return s.denied;
    if (!s.piece.ref) return Response.json({ piece: s.piece });
    if (s.app === "capybaroar") {
      const [post, channels] = await Promise.all([suiteCall("capybaroar", s.key, "get_post", { id: s.piece.ref }), suiteCall("capybaroar", s.key, "list_channels", {})]);
      if (post.isError) return bad(post.text || "Capybaroar couldn't find this post.", NOT_FOUND);
      return Response.json({ piece: s.piece, social: { ...socialOf(post.json), channels: channelsOf(channels.json) } }, { headers: { "cache-control": "no-store" } });
    }
    const d = await suiteCall("arrowsterr", s.key, "get_draft", { draft: s.piece.ref, format: "markdown" });
    if (d.isError) return bad(d.text || "Arrowsterr couldn't find this draft.", NOT_FOUND);
    return Response.json({ piece: s.piece, blog: blogOf(d.json, d.text) }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return bad(publicMessage(e), APP_FAILED);
  }
}

export async function POST(request: Request) {
  const b = (await bodyOf(request)) as { workspaceId?: unknown; pieceId?: unknown; social?: unknown; blog?: unknown; score?: unknown };
  try {
    const s = await setup(request, b.workspaceId, b.pieceId);
    if ("denied" in s) return s.denied;
    if (!s.piece.ref) return bad("This item hasn't been created yet. Ask Tia to write it.");
    if (b.score === true) {
      if (s.app !== "arrowsterr") return bad("Only blog posts have a score.");
      const r = await suiteCall("arrowsterr", s.key, "score_draft", { draft: s.piece.ref });
      return Response.json({ score: r.json ?? r.text });
    }
    if (s.app === "capybaroar") {
      const p = obj(b.social);
      const thread = arr(p.thread).map(str).filter((t) => t.trim()).slice(0, MAX_POSTS).map((t) => ({ text: t.slice(0, MAX_TEXT) }));
      const body: Obj = { id: s.piece.ref, text: str(p.text).slice(0, MAX_TEXT), thread, ...(str(p.publish_at) ? { publish_at: str(p.publish_at) } : {}) };
      const r = await suiteCall("capybaroar", s.key, "update_post", body);
      if (r.isError) return bad(r.text || "Capybaroar couldn't save the changes.");
      const piece = await updateItem(s.db, s.ws, s.piece.id, str(p.publish_at) ? { goes_out: str(p.publish_at) } : { note: s.piece.note }, "person");
      return Response.json({ piece });
    }
    const d = obj(b.blog);
    const body = Object.fromEntries(Object.entries({ draft: s.piece.ref, markdown: str(d.markdown).slice(0, MAX_TEXT), title: str(d.title), meta_description: str(d.meta_description) }).filter(([, v]) => v));
    const r = await suiteCall("arrowsterr", s.key, "update_draft", body);
    if (r.isError) return bad(r.text || "Arrowsterr couldn't save the changes.");
    const piece = await updateItem(s.db, s.ws, s.piece.id, str(d.title) ? { title: str(d.title) } : { note: s.piece.note }, "person");
    return Response.json({ piece });
  } catch (e) {
    return bad(publicMessage(e), APP_FAILED);
  }
}
