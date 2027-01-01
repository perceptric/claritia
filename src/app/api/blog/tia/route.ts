import { bodyOf } from "@/lib/body";
import Anthropic from "@anthropic-ai/sdk";
import { tiaModelOf, type TiaModel } from "@/lib/ai/chatModel";
import { cachedStep, hashKey, usageOf } from "@/lib/ai/cache";
import { blogContext, getPost, loadVoice, savePost } from "@/lib/blog/server";
import {
  ASK_MAX,
  EDIT_SCHEMA,
  NOTES_MAX,
  WRITE_SCHEMA,
  editMessage,
  readDraft,
  readEdits,
  systemPrompt,
  writeMessage,
} from "@/lib/blog/tia";
import { UserError } from "@/lib/errors";
import { bad, fail } from "@/lib/http";

// Tia on a blog post (docs/blog-plan.md), for any member.
//   write: { workspaceId, postId, notes, model? } → { post, say, brand }
//     Tia writes the post from the notes in the brand's voice (Settings › Brand) and it's saved to the post.
//   edit:  { workspaceId, postId, ask, model? }   → { say, edits: [{ field, label, find, replace }] }
//     Tia suggests changes; the editor shows each with Apply, and nothing changes until then.
// One structured call through the step cache: the same ask on the same post replays. The system prompt (rules, voice
// and the writing skills, src/lib/writing) is marked for Claude's prompt cache, so write and edit share it.

const MAX_TOKENS = 12_000;
const TIMEOUT_MS = 120_000;
const RETRIES = 2;
const NO_SERVICE = 503;
const BAD_GATEWAY = 502;
// Opus and Sonnet can fall back to another model when busy; Haiku has none (docs/tia-chat-box.md).
const FALLS_BACK = new Set<TiaModel>(["claude-opus-5-5", "claude-sonnet-5-5"]);

type Body = {
  workspaceId?: unknown;
  postId?: unknown;
  mode?: unknown;
  notes?: unknown;
  ask?: unknown;
  model?: unknown;
};

async function ask(
  apiKey: string,
  model: TiaModel,
  system: string,
  content: string,
  schema: { [key: string]: unknown },
) {
  const client = new Anthropic({
    apiKey,
    maxRetries: RETRIES,
    timeout: TIMEOUT_MS,
  });
  const res = await client.beta.messages.create({
    model,
    max_tokens: MAX_TOKENS,
    output_config: {
      effort: "medium",
      format: { type: "json_schema", schema },
    },
    ...(FALLS_BACK.has(model)
      ? {
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default" as const,
        }
      : {}),
    system: [
      { type: "text", text: system, cache_control: { type: "ephemeral" } },
    ],
    messages: [{ role: "user", content }],
  });
  if (res.stop_reason === "refusal")
    throw new UserError("Tia couldn't complete this request. Try rephrasing it.");
  if (res.stop_reason === "max_tokens")
    throw new UserError("The post is too long. Request a shorter version.");
  const text = res.content
    .flatMap((b) => (b.type === "text" ? [b.text] : []))
    .join("");
  try {
    return {
      result: JSON.parse(text) as unknown,
      model,
      usage: usageOf(res.usage),
    };
  } catch {
    throw new UserError("Tia's response couldn't be read. Try again.");
  }
}

export async function POST(request: Request) {
  const b = (await bodyOf(request)) as Body;
  const c = await blogContext(request, b.workspaceId);
  if ("denied" in c) return c.denied;
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) return bad("Tia isn't set up on this server.", NO_SERVICE);
  const model = tiaModelOf(b.model);
  const rpc = (fn: string, args: Record<string, unknown>) => c.db.rpc(fn, args);
  try {
    const post = await getPost(
      c.db,
      c.ws,
      typeof b.postId === "string" ? b.postId : "",
    );
    const voice = await loadVoice(c.db, c.ws);
    const system = systemPrompt(voice);
    if (b.mode === "write") {
      const notes = typeof b.notes === "string" ? b.notes.trim() : "";
      if (!notes) return bad("Paste your notes first.");
      if (notes.length > NOTES_MAX)
        return bad("These notes are too long. Paste the key points only.");
      const r = await cachedStep(
        rpc,
        c.ws,
        "blog_write",
        hashKey(model, "blog-write-1", notes, voice),
        () => ask(apiKey, model, system, writeMessage(notes), WRITE_SCHEMA),
        model,
      );
      const d = readDraft(r.result);
      if (!d) return bad("Tia couldn't write the post. Try again.", BAD_GATEWAY);
      // The slug stays as it is once a post has one, so a published address doesn't move.
      const saved = await savePost(
        c.db,
        c.ws,
        post.id,
        {
          title: d.title,
          description: d.description,
          tags: d.tags,
          body: d.body,
          ...(post.slug ? {} : { slug: d.slug }),
        },
        post.rev,
      );
      return Response.json({ post: saved, say: d.say, brand: voice.brand });
    }
    if (b.mode === "edit") {
      const said = typeof b.ask === "string" ? b.ask.trim() : "";
      if (!said) return bad("Describe the change.");
      if (said.length > ASK_MAX) return bad("Request a smaller change.");
      const p = {
        title: post.title,
        description: post.description,
        body: post.body as never,
      };
      const r = await cachedStep(
        rpc,
        c.ws,
        "blog_edit",
        hashKey(model, "blog-edit-1", said, p, voice),
        () => ask(apiKey, model, system, editMessage(said, p), EDIT_SCHEMA),
        model,
      );
      return Response.json(readEdits(r.result));
    }
    return bad("Unknown request.");
  } catch (e) {
    // 409: saved since Tia started (the editor loads it again); 402: out of credits.
    return fail(e, (e as { status?: number }).status ?? BAD_GATEWAY);
  }
}
