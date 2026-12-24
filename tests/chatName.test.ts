// Chats named for their goal (src/lib/agent/chatName.ts): when Tia names one, what she reads, and what a bad answer does.

import assert from "node:assert/strict";
import { test } from "node:test";
import { chatName, cleanName, nameDue, nameText, type NameModel } from "../src/lib/agent/chatName.ts";
import type { AgentMsg } from "../src/lib/agent/agent.ts";
import type { Rpc } from "../src/lib/jobs.ts";

const user = (text: string): AgentMsg => ({ role: "user", text });
const tia = (text: string): AgentMsg => ({ role: "assistant", text });
const chat = (messages: AgentMsg[], more: object = {}) => ({ title: messages[0]!.text.slice(0, 80), messages, named_at: 0, renamed: false, ...more });

test("a chat is named after its first question and once more at the third", () => {
  const one = [user("hi can u make me an email"), tia("Sure.")];
  const three = [...one, user("for new customers"), tia("Done."), user("shorter"), tia("Done.")];
  assert.equal(nameDue(chat(one)), true);
  assert.equal(nameDue(chat(one, { title: "Welcome email", named_at: 1 })), false);
  assert.equal(nameDue(chat(three, { title: "Welcome email", named_at: 1 })), true);
  assert.equal(nameDue(chat(three, { title: "Welcome email", named_at: 3 })), false);
  assert.equal(nameDue(chat([...three, user("again")], { title: "Welcome email", named_at: 3 })), false);
});

test("a person's own name always stays, from before it was kept track of too", () => {
  const messages = [user("hi can u make me an email"), tia("Sure.")];
  assert.equal(nameDue(chat(messages, { renamed: true })), false);
  assert.equal(nameDue(chat(messages, { title: "My email" })), false);
});

test("a name is one clean line of whole words", () => {
  assert.equal(cleanName('"welcome email for new customers."'), "Welcome email for new customers");
  assert.equal(cleanName("**Form submissions**\nby month?"), "Form submissions by month");
  assert.equal(cleanName("one two three four five six seven eight nine ten"), "One two three four five six seven eight");
  assert.ok(cleanName("Internationalization ".repeat(8))!.length <= 60);
  for (const bad of ["", "  ", "...", '""', null, 4, undefined]) assert.equal(cleanName(bad), null);
});

test("the model reads the first message and the last few, cut, between chat tags", () => {
  const text = nameText([user("a".repeat(5000)), ...Array.from({ length: 10 }, (_, i) => tia(`reply ${i}`))]);
  assert.ok(text.startsWith("<chat>\nPerson: a") && text.endsWith("</chat>"));
  assert.ok(text.length < 4000);
  assert.ok(text.includes("reply 9") && !text.includes("reply 3"));
});

/** The step cache in memory, and a model that says `answer`. */
function fakes(answer: unknown, stop = "end_turn") {
  const kept = new Map<string, unknown>();
  let calls = 0;
  const rpc = (async (fn: string, a: Record<string, unknown>) => {
    const key = String(a.p_key);
    if (fn === "ai_cache_get") return { data: kept.has(key) ? { result: kept.get(key) } : null, error: null };
    if (fn === "ai_cache_put") kept.set(key, a.p_result);
    return { data: null, error: null };
  }) as unknown as Rpc;
  const model = (async () => {
    calls++;
    return { stop_reason: stop, content: [{ type: "text", text: typeof answer === "string" ? answer : JSON.stringify(answer) }], usage: { input_tokens: 1, output_tokens: 1 } };
  }) as unknown as NameModel;
  return { rpc, model, calls: () => calls };
}
const MESSAGES = [user("hi can u make me an email"), tia("Sure.")];

test("a good answer gives the name, the topic and how far the chat was", async () => {
  const f = fakes({ name: "Welcome email for new customers", topic: "emails" });
  assert.deepEqual(await chatName(f.rpc, "ws", f.model, MESSAGES), { title: "Welcome email for new customers", topic: "emails", at: 1 });
});

test("a refusal, a cut answer, broken JSON or an empty name leaves the chat as it is", async () => {
  for (const f of [fakes({ name: "X", topic: "emails" }, "refusal"), fakes({ name: "X", topic: "emails" }, "max_tokens"), fakes("not json"), fakes({ name: "", topic: "emails" })])
    assert.equal(await chatName(f.rpc, "ws", f.model, MESSAGES), null);
  const odd = fakes({ name: "Trip plan", topic: "holidays" });
  assert.equal((await chatName(odd.rpc, "ws", odd.model, MESSAGES))?.topic, "other");
});
