// Prompt caching in Tia's chat (docs/tia-business-map-plan.md Part 10): the fixed part is the same bytes for every workspace,
// Claude's four marks are never passed, each call in a turn only adds to the one before, and a changed business map
// asks again while an unchanged one replays from the step cache.
import assert from "node:assert/strict";
import { test } from "node:test";
import type Anthropic from "@anthropic-ai/sdk";
import { agentTurn, type AgentDeps } from "../src/lib/agent/agent.ts";
import { SYSTEM_SKILLS } from "../src/lib/agent/skills/system.ts";
import { AGENT_TOOLS } from "../src/lib/agent/tools.ts";
import type { Model } from "../src/lib/ai/chatModel.ts";
import { claudeChat } from "../src/lib/forms/claude.ts";

type Params = Parameters<Model>[0];
const MARKS_MAX = 4;
const msg = (content: unknown[], stop: string) => ({ content, stop_reason: stop, usage: { input_tokens: 1, output_tokens: 1 } }) as unknown as Anthropic.Beta.BetaMessage;
const marks = (v: unknown) => JSON.stringify(v).split('"cache_control"').length - 1;

function run(o: { ws: string; extra?: string; skill?: boolean; cache?: Map<string, unknown> }) {
  const seen: Params[] = [];
  const cache = o.cache ?? new Map<string, unknown>();
  const model: Model = async (p) => {
    seen.push(structuredClone(p));
    return seen.length === 1 ? msg([{ type: "tool_use", id: "t1", name: "look", input: {} }], "tool_use") : msg([{ type: "text", text: "Done." }], "end_turn");
  };
  const rpc: AgentDeps["rpc"] = async (fn, a) => {
    if (fn === "ai_cache_hit") return { data: cache.get(`${a.p_kind}:${a.p_key}`) ?? null, error: null };
    if (fn === "ai_cache_store" && a.p_keep) cache.set(`${a.p_kind}:${a.p_key}`, a.p_output);
    return { data: fn === "ai_credit_take" ? true : null, error: null };
  };
  const look = { name: "look", title: "Look", description: "Look", inputSchema: { type: "object", properties: {} }, readOnly: true, run: async () => ({ text: "seen" }) };
  const d: AgentDeps = { model, rpc, role: "owner", tools: [look], shared: "Skills: a, b", extra: o.extra, skill: o.skill ? SYSTEM_SKILLS[0] : undefined, ctx: { sb: null as never, keyId: "", workspaceId: o.ws, userId: "u" } } as AgentDeps;
  return { seen, cache, go: () => agentTurn(d, { message: "Hi", history: [] }) };
}

test("the tools and fixed instructions are the same for every workspace, and carry the first mark", async () => {
  const [a, b] = [run({ ws: "A", extra: "Business: cakes" }), run({ ws: "B", extra: "Business: bikes" })];
  await Promise.all([a.go(), b.go()]);
  const [x, y] = [a.seen[0]!, b.seen[0]!];
  assert.equal(JSON.stringify(x.tools), JSON.stringify(y.tools));
  const sys = (p: Params) => p.system as Anthropic.Beta.BetaTextBlockParam[];
  assert.deepEqual(sys(x)[0], sys(y)[0]);
  assert.ok(sys(x)[0]!.cache_control);
  assert.match(sys(x)[0]!.text, /Skills: a, b/);
  assert.doesNotMatch(sys(x)[0]!.text, /cakes/);
  assert.match(sys(x)[1]!.text, /cakes/);
});

test("never more than four marks, counting the one on the call itself", async () => {
  for (const extra of [undefined, "Business: cakes"])
    for (const skill of [false, true]) {
      const r = run({ ws: "A", extra, skill });
      await r.go();
      for (const p of r.seen) {
        assert.equal(p.cacheChat, true);
        assert.ok(marks([p.tools, p.system, p.messages]) + 1 <= MARKS_MAX);
        const last = (p.system as Anthropic.Beta.BetaTextBlockParam[]).at(-1)!;
        assert.ok(last.cache_control, "the end of the instructions is marked");
      }
    }
});

test("the second call sends the first one's bytes again and adds to them", async () => {
  const r = run({ ws: "A", extra: "Business: cakes" });
  await r.go();
  const [one, two] = r.seen;
  assert.equal(JSON.stringify([one!.tools, one!.system]), JSON.stringify([two!.tools, two!.system]));
  assert.deepEqual(two!.messages.slice(0, one!.messages.length), one!.messages);
});

test("the same map replays from the step cache; a changed one asks again", async () => {
  const first = run({ ws: "A", extra: "Business: cakes" });
  await first.go();
  const again = run({ ws: "A", extra: "Business: cakes", cache: first.cache });
  await again.go();
  assert.equal(again.seen.length, 0);
  const changed = run({ ws: "A", extra: "Business: cakes and pies", cache: first.cache });
  await changed.go();
  assert.ok(changed.seen.length > 0);
});

test("the request to Claude marks the end of the messages only when the turn asks", async () => {
  const sent: Record<string, unknown>[] = [];
  const [was, key] = [globalThis.fetch, process.env.ANTHROPIC_API_KEY];
  process.env.ANTHROPIC_API_KEY = "test-agent-cache";
  globalThis.fetch = (async (_url: unknown, init: { body: string }) => {
    sent.push(JSON.parse(init.body) as Record<string, unknown>);
    return new Response(JSON.stringify(msg([], "end_turn")), { headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  try {
    const model = claudeChat()!;
    const p: Params = { system: "S", tools: [], messages: [{ role: "user", content: "Hi" }] };
    await model({ ...p, cacheChat: true });
    await model(p);
  } finally {
    globalThis.fetch = was;
    if (key === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = key;
  }
  assert.deepEqual(sent.map((b) => b.cache_control), [{ type: "ephemeral" }, undefined]);
  assert.ok(sent.every((b) => !("cacheChat" in b)));
});

test("the map's tools are in Tia's set once, and only suggesting writes", () => {
  const own = AGENT_TOOLS.filter((t) => t.name.startsWith("business_"));
  assert.deepEqual(own.map((t) => [t.name, !!t.readOnly]), [["business_find", true], ["business_get", true], ["business_suggest", false]]);
});
