// Ask Tia (src/lib/agent/agent.ts, docs/audienceful-gaps-plan.md G10): saved chats replayed through a fake model.
// A send is never run by the model, only by the Confirm card's token; a member can't send or publish; a chat replayed
// with the same data comes from the step cache and never calls the model; a read tool's answer goes back to Tia.
import assert from "node:assert/strict";
import { test } from "node:test";
import type Anthropic from "@anthropic-ai/sdk";
import { agentConfirm, agentTurn, type AgentDeps } from "../src/lib/agent/agent.ts";
import type { ApiCaller } from "../src/lib/apiAuth.ts";
import type { Model } from "../src/lib/ai/chatModel.ts";
import { ToolError, type Tool } from "../src/lib/mcpProtocol.ts";

type Block = Anthropic.Beta.BetaContentBlock;
const text = (t: string): Block => ({ type: "text", text: t, citations: null }) as Block;
const use = (name: string, input: object, id = `tu_${name}`): Block => ({ type: "tool_use", id, name, input }) as Block;
const reply = (content: Block[], stop: string) => ({ id: "m", type: "message", role: "assistant", model: "x", content, stop_reason: stop, stop_sequence: null, usage: { input_tokens: 100, output_tokens: 20 } }) as unknown as Anthropic.Beta.BetaMessage;

/** A model that answers from a saved script, one reply per call, and counts its calls. */
function scripted(steps: Anthropic.Beta.BetaMessage[]) {
  let i = 0;
  const seen: Anthropic.Beta.BetaMessageParam[][] = [];
  const model: Model = async (p) => {
    seen.push(structuredClone(p.messages));
    const r = steps[Math.min(i, steps.length - 1)]!;
    i++;
    return r;
  };
  return { model, calls: () => i, seen };
}

/** The step cache and credits, in memory. */
function memoryRpc() {
  const cache = new Map<string, unknown>();
  const rpc: AgentDeps["rpc"] = async (fn, a) => {
    if (fn === "ai_cache_hit") return { data: cache.get(`${a.p_kind}:${a.p_key}`) ?? null, error: null };
    if (fn === "ai_cache_store") {
      if (a.p_keep) cache.set(`${a.p_kind}:${a.p_key}`, a.p_output);
      return { data: null, error: null };
    }
    if (fn === "ai_credit_take") return { data: true, error: null };
    return { data: null, error: null };
  };
  return rpc;
}

function tools() {
  const runs: string[] = [];
  const t = (name: string, out: string): Tool<ApiCaller> => ({ name, title: name.replace(/_/g, " "), description: name, inputSchema: { type: "object", properties: {} }, run: async () => (runs.push(name), { text: out }) });
  return { runs, list: [t("email_results", "Spring sale: 1,200 sent, 41% opened, 6% clicked."), t("publish_form", "Demo request is live."), t("schedule_campaign", "Scheduled.")] };
}

const deps = (model: Model, role: string, list: Tool<ApiCaller>[], rpc = memoryRpc()): AgentDeps => ({
  model,
  rpc,
  role,
  tools: list,
  ctx: { sb: null as never, keyId: "", workspaceId: "ws-1", userId: "user-1" },
});

test("a read tool's answer goes back to Tia, and the reply uses it", async () => {
  const m = scripted([reply([use("email_results", { email: "Spring sale" })], "tool_use"), reply([text("Spring sale went to 1,200 people; 41% opened.")], "end_turn")]);
  const t = tools();
  const out = await agentTurn(deps(m.model, "member", t.list), { message: "How did Spring sale do?", history: [], page: { route: "emails", id: "analytics", title: "Analytics" } });
  assert.deepEqual(t.runs, ["email_results"]);
  assert.equal(out.reply, "Spring sale went to 1,200 people; 41% opened.");
  assert.equal(out.pending, null);
  const last = m.seen[1]!.at(-1)!;
  assert.match(JSON.stringify(last.content), /1,200 sent/);
  assert.match(String(m.seen[0]![0]!.content), /on Analytics/);
});

test("a send is never run by the model: it waits for Confirm, and only its token runs it", async () => {
  const m = scripted([reply([text("I'll send Spring sale to Customers."), use("schedule_campaign", { email: "Spring sale", list: "Customers" })], "tool_use")]);
  const t = tools();
  const d = deps(m.model, "owner", t.list);
  const out = await agentTurn(d, { message: "Send Spring sale to Customers", history: [] });
  assert.deepEqual(t.runs, []);
  assert.ok(out.pending);
  assert.equal(out.pending.tool, "schedule_campaign");
  assert.match(out.pending.summary, /list: Customers/);
  assert.equal((await agentConfirm(d, out.pending, "wrong-token")).ok, false);
  assert.equal((await agentConfirm(d, null, out.pending.token)).ok, false);
  assert.deepEqual(t.runs, []);
  const ok = await agentConfirm(d, out.pending, out.pending.token);
  assert.deepEqual([ok.ok, ok.reply, t.runs], [true, "Scheduled.", ["schedule_campaign"]]);
});

test("a member can't send or publish, not even with a Confirm token", async () => {
  const m = scripted([reply([use("publish_form", { form: "Demo request" })], "tool_use"), reply([text("Only an owner can publish it.")], "end_turn")]);
  const t = tools();
  const d = deps(m.model, "member", t.list);
  const out = await agentTurn(d, { message: "Publish the demo form", history: [] });
  assert.equal(out.pending, null);
  assert.deepEqual(t.runs, []);
  assert.match(JSON.stringify(m.seen[1]!.at(-1)!.content), /Only a workspace owner/);
  const forged = { token: "t", tool: "publish_form", args: { form: "Demo request" }, summary: "" };
  assert.equal((await agentConfirm(d, forged, "t")).ok, false);
  assert.deepEqual(t.runs, []);
});

test("a chat replayed with the same data comes from the step cache", async () => {
  const rpc = memoryRpc();
  const first = scripted([reply([use("email_results", {})], "tool_use"), reply([text("41% opened.")], "end_turn")]);
  const t = tools();
  const a = await agentTurn(deps(first.model, "owner", t.list, rpc), { message: "How did it do?", history: [] });
  assert.equal(first.calls(), 2);
  const again = scripted([reply([text("never called")], "end_turn")]);
  const b = await agentTurn(deps(again.model, "owner", t.list, rpc), { message: "How did it do?", history: [] });
  assert.equal(again.calls(), 0);
  assert.equal(b.reply, a.reply);
});

test("an unknown tool and a failing tool come back as errors Tia can read", async () => {
  const m = scripted([reply([use("drop_tables", {}, "a"), use("email_results", {}, "b")], "tool_use"), reply([text("Here's what I found.")], "end_turn")]);
  const broken: Tool<ApiCaller> = { name: "email_results", title: "Email results", description: "", inputSchema: { type: "object" }, run: async () => { throw new Error("boom"); } };
  const out = await agentTurn(deps(m.model, "owner", [broken]), { message: "x", history: [] });
  const results = JSON.stringify(m.seen[1]!.at(-1)!.content);
  assert.match(results, /No tool called drop_tables/);
  assert.match(results, /is_error/);
  assert.equal(out.reply, "Here's what I found.");
});

test("the model picked in the chat box keeps its own cache: switching models asks again", async () => {
  const { tiaModelOf, TIA_MODEL } = await import("../src/lib/ai/chatModel.ts");
  assert.equal(tiaModelOf("claude-opus-5-5"), "claude-opus-5-5");
  assert.equal(tiaModelOf("claude-haiku-5-5"), "claude-haiku-5-5");
  assert.equal(tiaModelOf("gpt-5"), TIA_MODEL);
  assert.equal(tiaModelOf(undefined), TIA_MODEL);
  assert.equal(TIA_MODEL, "claude-haiku-5-5");
  const m = scripted([reply([text("Hello.")], "end_turn")]);
  const rpc = memoryRpc();
  const t = tools();
  const ask = (modelId?: string) => agentTurn({ ...deps(m.model, "owner", t.list, rpc), modelId }, { message: "Hi", history: [] });
  await ask();
  await ask();
  assert.equal(m.calls(), 1);
  await ask("claude-opus-5-5");
  assert.equal(m.calls(), 2);
});

test("an attached file's words reach Tia with the question", async () => {
  const m = scripted([reply([text("Got it.")], "end_turn")]);
  const file = "name,email\n" + "Ana,ana@example.com\n".repeat(400);
  await agentTurn(deps(m.model, "owner", tools().list), { message: `Who is in this list?\n\nAttached file "list.csv":\n${file}`, history: [] });
  const sent = m.seen[0]!.at(-1)!.content as string;
  assert.ok(sent.includes("Ana,ana@example.com"));
  assert.ok(sent.length > 4000);
});

test("a card is pinned to what the tool will change, and one that can't be done goes back to Tia", async () => {
  const ran: Record<string, unknown>[] = [];
  const publish: Tool<ApiCaller> = {
    name: "publish_workflows",
    title: "Publish workflows",
    description: "",
    inputSchema: { type: "object" },
    confirm: async (_c, a) => {
      if (a.folder === "Empty") throw new ToolError("Nothing to publish.");
      return { args: { workflows: ["w1", "w2"] }, summary: "Publish 2 workflows: Welcome, Receipt." };
    },
    run: async (_c, a) => (ran.push(a), { text: "Published 2 workflows." }),
  };
  const m = scripted([reply([use("publish_workflows", { folder: "Empty" }, "a")], "tool_use"), reply([use("publish_workflows", { all: true }, "b")], "tool_use")]);
  const d = deps(m.model, "owner", [publish]);
  const out = await agentTurn(d, { message: "Put all workflows live", history: [] });
  assert.match(JSON.stringify(m.seen[1]!.at(-1)!.content), /Nothing to publish/);
  assert.equal(out.pending?.summary, "Publish 2 workflows: Welcome, Receipt.");
  assert.deepEqual(ran, []);
  await agentConfirm(d, out.pending, out.pending!.token);
  assert.deepEqual(ran, [{ workflows: ["w1", "w2"] }]);
});
