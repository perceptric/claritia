// What Tia made, beside the chat (src/lib/agent/made.ts, docs/tia-everywhere.md): which pages the chat can draw, one
// entry for each thing, addresses in older replies, links that open in the app, and the form and email tools saying it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { agentConfirm, agentTurn, SYSTEM, type AgentDeps } from "../src/lib/agent/agent.ts";
import { appHref, editHref, emailMade, formMade, madeIn, mergeMade, workOf, worksIn } from "../src/lib/agent/made.ts";
import { blocks, inline } from "../src/lib/agent/skills/markdown.ts";
import { QueryCache } from "../src/lib/queryCache.ts";

const { formTools } = await import("../src/lib/forms/mcp.ts");

const F = "80e9f9aa-d3f3-43a4-80b5-416f26709236";
const E = "22222222-2222-4222-8222-222222222222";
const APP = "https://app.tryclaritia.com";

test("only a form's and an email's own page can be drawn beside the chat", () => {
  assert.deepEqual(workOf(`/forms/${F}`), { kind: "form", id: F });
  assert.deepEqual(workOf(`/forms/${F}?tab=share`), { kind: "form", id: F });
  assert.deepEqual(workOf(`/emails/campaigns/${E}/design`), { kind: "email", id: E });
  for (const x of ["/forms", `/f/${F}`, `/campaigns/${F}`, `/forms/${F}x`, "/emails/campaigns", `${APP}/forms/${F}`]) assert.equal(workOf(x), null, x);
  assert.equal(editHref(`/emails/campaigns/${E}`), `/emails/campaigns/${E}/design`);
  assert.equal(editHref(`/emails/campaigns/${E}`, true), `/emails/campaigns/${E}`);
  assert.equal(editHref(`/forms/${F}`), `/forms/${F}`);
});

test("only the app's own address opens in the app", () => {
  assert.equal(appHref(`${APP}/forms/${F}`), `/forms/${F}`);
  for (const x of [`${APP}.evil.com/forms/${F}`, `${APP}//evil.com`, `${APP}/\\evil.com`, `${APP}@evil.com/`, "https://evil.com/forms", APP]) assert.equal(appHref(x), null, x);
});

test("a form made and then written in one reply is one card, and notes stay apart", () => {
  const f = { id: F, name: "Book a Demo" };
  assert.deepEqual(mergeMade([formMade("Made", f), formMade("Changed", f), formMade("Changed", f)]), [formMade("Made", f)]);
  assert.equal(mergeMade([formMade("Changed", f), formMade("Published", f)])[0]!.verb, "Published");
  const note = (name: string) => ({ verb: "Saved", kind: "Note", name, href: "/campaigns/notes" });
  assert.equal(mergeMade([note("a"), note("b")]).length, 2);
});

test("a chat from before still finds its form in the reply's words, and lists each thing once, newest first", () => {
  const old = { role: "assistant", text: `You can see it here: ${APP}/forms/${F}. Want me to publish it?` };
  assert.deepEqual(madeIn(old), [formMade("", { id: F, name: "" })]);
  assert.deepEqual(madeIn({ ...old, role: "user" }), []);
  const chat = [old, { role: "assistant", text: "", made: [formMade("Changed", { id: F, name: "Book a Demo" })] }, { role: "assistant", text: "", made: [emailMade("Made", { id: E, name: "Welcome" })] }, old];
  assert.deepEqual(worksIn(chat).map((w) => w.name), ["Book a Demo", "Welcome"]);
});

test("an address in a reply is a link: a page of the app by what it is, the web by its address", () => {
  const p = (blocks(`You can see it here: ${APP}/forms/${F}. Or read https://acme.com/a_b_c.`, true)[0] as { text: ReturnType<typeof inline> }).text;
  assert.deepEqual(p.filter((x) => x.kind === "link"), [
    { kind: "link", text: "Open form", href: `/forms/${F}` },
    { kind: "link", text: "https://acme.com/a_b_c", href: "https://acme.com/a_b_c" },
  ]);
  assert.equal(p.at(-1)!.text, ".");
  assert.deepEqual(inline(`[See it](${APP}/forms/${F})`, true), [{ kind: "link", text: "See it", href: `/forms/${F}` }]);
  assert.deepEqual(inline("javascript:alert(1)", true), [{ kind: "text", text: "javascript:alert(1)" }]);
  // A skill's file shows addresses as written.
  assert.deepEqual(inline(`${APP}/forms`), [{ kind: "text", text: `${APP}/forms` }]);
});

/** A stand-in database that keeps one form. */
function formsDb() {
  const row: Record<string, unknown> = { id: F, name: "Book a Demo", status: "draft", version: 0, draft_rev: 1, brand_kit_id: null };
  const from = (table: string) => {
    let one = false;
    const q: Record<string, unknown> = {
      insert: (v: object) => (Object.assign(row, v), q),
      update: (v: object) => (Object.assign(row, v), q),
      maybeSingle: () => ((one = true), q),
      single: () => ((one = true), q),
      then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: table === "forms" ? (one ? row : [row]) : one ? null : [], error: null }).then(ok),
    };
    for (const k of ["select", "eq", "ilike", "order", "limit"]) q[k] = () => q;
    return q;
  };
  return { from } as never;
}

test("the form tools say which form they made and changed", async () => {
  const ctx = { sb: formsDb(), keyId: "", workspaceId: "ws1", userId: "u1" };
  const run = async (name: string, args: object) => ((await formTools.find((t) => t.name === name)!.run(ctx, args as Record<string, unknown>)).data as { made: unknown }).made;
  assert.deepEqual(await run("create_form", { name: "Book a Demo" }), [formMade("Made", { id: F, name: "Book a Demo" })]);
  const html = `<form><label>Work email <input name="email" type="email" required data-cl-save="email"></label><button type="submit">Book my demo</button></form><section data-cl-thanks hidden><h2>Thank you</h2></section>`;
  assert.deepEqual(await run("set_form_page", { form: F, html }), [formMade("Changed", { id: F, name: "Book a Demo" })]);
});

test("a turn answers with one card, Confirm answers with its own, and Tia is told not to write addresses", async () => {
  const f = { id: F, name: "Book a Demo" };
  const tool = (name: string, verb: string) => ({ name, title: name, description: name, inputSchema: { type: "object", properties: {} }, run: async () => ({ text: "ok", data: { made: [formMade(verb, f)] } }) });
  const use = (name: string) => ({ type: "tool_use", id: name, name, input: {} });
  const steps = [{ content: [use("create_form"), use("set_form_page")], stop_reason: "tool_use" }, { content: [{ type: "text", text: "Made it." }], stop_reason: "end_turn" }];
  let i = 0;
  const d = {
    model: async () => ({ ...steps[i++]!, usage: { input_tokens: 1, output_tokens: 1 } }),
    rpc: async (fn: string) => ({ data: fn === "ai_credit_take" ? true : null, error: null }),
    ctx: { sb: null, keyId: "", workspaceId: "ws1", userId: "u1" },
    role: "owner",
    tools: [tool("create_form", "Made"), tool("set_form_page", "Changed"), tool("publish_form", "Published")],
  } as unknown as AgentDeps;
  assert.deepEqual((await agentTurn(d, { message: "Cook a form", history: [] })).made, [formMade("Made", f)]);
  const done = await agentConfirm(d, { token: "t", tool: "publish_form", args: {}, summary: "" }, "t");
  assert.deepEqual(done.made, [formMade("Published", f)]);
  assert.match(SYSTEM, /never write its web address/);
});

test("an editor nobody is on forgets its old copy; one that's open reads again in place", async () => {
  const c = new QueryCache();
  let n = 0;
  await c.fetch("campaign:a", async () => ++n);
  c.renew("campaign:a");
  assert.equal(c.get("campaign:a").data, undefined);
  await c.fetch("campaign:b", async () => ++n);
  c.subscribe("campaign:b", () => {});
  c.renew("campaign:b");
  assert.equal(c.get("campaign:b").data, 2, "the page keeps what it shows while it reads");
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(c.get("campaign:b").data, 3);
});
