// Campaigns that Tia plans (docs/tia-campaigns-plan.md): cleaning what comes in, the link tag, the calls to Capybaroar
// and Arrowsterr's MCP servers (plain JSON, a stream, a session handshake, a turned-down key), reading the ids they
// send back, the skills, and what Tia made coming back as links under her reply.
import assert from "node:assert/strict";
import { test } from "node:test";
import type Anthropic from "@anthropic-ai/sdk";
import { cleanItem, cleanPlan, cleanTask, dayOf, madePlanOf, tagOf, taggedLink } from "../src/lib/campaigns/shape.ts";
import { readRpc, suiteCall } from "../src/lib/agent/suite.ts";
import { draftIdOf, postIdOf } from "../src/lib/agent/campaignTools.ts";
import { SYSTEM_SKILLS, systemSkill } from "../src/lib/agent/skills/system.ts";
import { agentTurn, CONFIRM_TOOLS, type AgentDeps } from "../src/lib/agent/agent.ts";
import type { ApiCaller } from "../src/lib/apiAuth.ts";
import type { Model } from "../src/lib/ai/chatModel.ts";
import type { Tool } from "../src/lib/mcpProtocol.ts";

const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const GOAL = 300;
const A_FRACTION = 0.4;
const NOT_A_NAME = 3;

test("a campaign's name makes its link tag", () => {
  assert.equal(tagOf("November webinar"), "november-webinar");
  assert.equal(tagOf("  Q4: Spring/Sale!! 2026 "), "q4-spring-sale-2026");
  assert.equal(tagOf("!!!"), "");
});

test("only valid campaign fields come through", () => {
  const p = cleanPlan({ name: "  Webinar ", status: "running", starts_on: "2026-11-01", ends_on: "not a date", goal_count: GOAL + A_FRACTION, tag: "Nov Webinar", audience: ["Customers", NOT_A_NAME, ""], extra: "x" });
  assert.deepEqual(p, { name: "Webinar", status: "running", starts_on: "2026-11-01", goal_count: GOAL, tag: "nov-webinar", audience: ["Customers"] });
  assert.equal(cleanPlan({ status: "lost" }).status, undefined);
  assert.equal(dayOf(""), null);
  assert.equal(dayOf("2026-13-45"), undefined);
});

test("a piece and a task keep their own fields", () => {
  const i = cleanItem({ kind: "social", title: "X thread", goes_out: "2026-11-27T09:00:00-05:00", status: "draft", app: "nope" });
  assert.equal(i.kind, "social");
  assert.equal(i.goes_out, "2026-11-27T14:00:00.000Z");
  assert.equal(i.app, undefined);
  assert.deepEqual(cleanTask({ text: "Select a speaker", done: true, due: "2026-11-10" }), { text: "Select a speaker", done: true, due: "2026-11-10" });
});

test("a piece's link carries the campaign's tags", () => {
  const u = new URL(taggedLink("https://acme.com/webinar?x=1", "nov-webinar", "linkedin", "thread"));
  assert.equal(u.searchParams.get("utm_campaign"), "nov-webinar");
  assert.equal(u.searchParams.get("utm_source"), "linkedin");
  assert.equal(u.searchParams.get("x"), "1");
  assert.equal(taggedLink("not a url", "t", "x"), "not a url");
});

const answer = (text: string, isError = false) => JSON.stringify({ jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text }], isError } });

test("a call reads a plain JSON answer and the JSON inside it", async () => {
  const seen: { url: string; auth: string; body: unknown }[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    seen.push({ url, auth: new Headers(init.headers).get("authorization") ?? "", body: JSON.parse(String(init.body)) });
    return new Response(answer(JSON.stringify({ channels: [{ id: "ch1" }] })), { status: HTTP_OK, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  const r = await suiteCall("capybaroar", "cbr_key", "list_channels", {}, { fetcher, base: "https://cap.test" });
  assert.equal(seen[0]!.url, "https://cap.test/api/mcp");
  assert.equal(seen[0]!.auth, "Bearer cbr_key");
  assert.deepEqual((seen[0]!.body as { params: unknown }).params, { name: "list_channels", arguments: {} });
  assert.deepEqual(r.json, { channels: [{ id: "ch1" }] });
  assert.equal(r.isError, false);
});

test("a server that keeps sessions gets the handshake, then the call again", async () => {
  const methods: string[] = [];
  const fetcher = (async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as { method: string };
    const session = new Headers(init.headers).get("mcp-session-id");
    methods.push(`${body.method}${session ? `@${session}` : ""}`);
    if (body.method === "initialize") return new Response("{}", { status: HTTP_OK, headers: { "mcp-session-id": "s1" } });
    if (body.method === "notifications/initialized") return new Response("", { status: HTTP_OK });
    if (!session) return new Response("no session", { status: HTTP_BAD_REQUEST });
    return new Response(`event: message\ndata: ${answer("ok")}\n\n`, { status: HTTP_OK, headers: { "content-type": "text/event-stream" } });
  }) as typeof fetch;
  const r = await suiteCall("arrowsterr", "k", "list_brands", {}, { fetcher, base: "https://arr.test" });
  assert.deepEqual(methods, ["tools/call", "initialize", "notifications/initialized@s1", "tools/call@s1"]);
  assert.equal(r.text, "ok");
});

test("a turned-down key says to connect again", async () => {
  const fetcher = (async () => new Response("nope", { status: HTTP_UNAUTHORIZED })) as unknown as typeof fetch;
  await assert.rejects(suiteCall("arrowsterr", "bad", "list_brands", {}, { fetcher, base: "https://arr.test" }), (e: Error) => e.message.includes("Connect Arrowsterr in Apps again"));
});

test("a stream's last answer is the one read", () => {
  const body = `data: {"jsonrpc":"2.0","method":"notifications/progress"}\n\ndata: ${answer("done")}\n\n`;
  assert.equal(readRpc(body, "text/event-stream")?.result?.content?.[0]?.text, "done");
  assert.equal(readRpc("not json", "application/json"), null);
});

test("the post and draft ids are found however the apps list them", () => {
  assert.equal(postIdOf({ posts: [{ id: "p1" }] }), "p1");
  assert.equal(postIdOf({ results: [{ ok: true, post: { id: "p2" } }] }), "p2");
  assert.equal(postIdOf({ id: "p3" }), "p3");
  assert.equal(postIdOf(null), "");
  assert.equal(draftIdOf({ draft: { id: "d1" } }), "d1");
  assert.equal(draftIdOf({ id: "d2" }), "d2");
});

test("Campaigns' old skill names still find their skills (docs/tia-skills-plan.md)", () => {
  assert.ok(SYSTEM_SKILLS.length >= 20);
  assert.ok((systemSkill("write_social")?.files["SKILL.md"] ?? "").includes("social_channels"));
  assert.equal(systemSkill("plan_campaign")?.slug, "plan-a-campaign");
  assert.equal(systemSkill("nope"), null);
});

test("scheduling a post and publishing a blog post wait for a person's OK", () => {
  assert.ok(CONFIRM_TOOLS.has("social_schedule"));
  assert.ok(CONFIRM_TOOLS.has("blog_publish"));
});

type Block = Anthropic.Beta.BetaContentBlock;
const reply = (content: Block[], stop: string) => ({ id: "m", type: "message", role: "assistant", model: "x", content, stop_reason: stop, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }) as unknown as Anthropic.Beta.BetaMessage;

test("what Tia made comes back as links, and the team's notes reach the model", async () => {
  const steps = [reply([{ type: "tool_use", id: "t1", name: "create_campaign", input: { name: "Webinar" } } as Block], "tool_use"), reply([{ type: "text", text: "Made it.", citations: null } as Block], "end_turn")];
  const systems: string[] = [];
  const model: Model = async (p) => {
    systems.push(JSON.stringify(p.system));
    return steps[systems.length - 1]!;
  };
  const tool: Tool<ApiCaller> = {
    name: "create_campaign",
    title: "Create a campaign",
    description: "x",
    inputSchema: { type: "object", properties: {} },
    run: async () => ({ text: "Made.", data: { made: [{ verb: "Made", kind: "Campaign", name: "Webinar", href: "/campaigns/c1" }] } }),
  };
  const rpc: AgentDeps["rpc"] = async (fn) => ({ data: fn === "ai_credit_take" ? true : null, error: null });
  const d: AgentDeps = { model, rpc, role: "owner", tools: [tool], extra: "What you remember about this team:\n- (goal) 300 sign-ups a webinar", ctx: { sb: null as never, keyId: "", workspaceId: "ws", userId: "u" } };
  const out = await agentTurn(d, { message: "Plan a webinar", history: [] });
  assert.equal(out.reply, "Made it.");
  assert.deepEqual(out.made, [{ verb: "Made", kind: "Campaign", name: "Webinar", href: "/campaigns/c1" }]);
  assert.ok(systems[0]!.includes("300 sign-ups a webinar"));
});

test("a chat that makes a campaign becomes that campaign's chat", () => {
  const id = "11111111-2222-4333-8444-555555555555";
  assert.equal(madePlanOf([{ verb: "Made", kind: "Social post", href: `/campaigns/${id}/piece/x` }, { verb: "Made", kind: "Campaign", href: `/campaigns/${id}` }]), id);
  assert.equal(madePlanOf([{ verb: "Changed", kind: "Campaign", href: `/campaigns/${id}` }]), null);
  assert.equal(madePlanOf([{ verb: "Made", kind: "Campaign", href: "/campaigns/notes" }]), null);
  assert.equal(madePlanOf([]), null);
});
