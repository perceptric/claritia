// Tia's email skills (docs/email-skills.md): they're in her instructions, short enough to send every time, and they
// practice what they say; the parts, the skills and the score agree with each other; and made-up facts are named.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type Anthropic from "@anthropic-ai/sdk";
import { EMAIL_CHAT_SYSTEM, EMAIL_CHAT_TOOLS, runEmailChat, type Model } from "../src/lib/design/email/chat.ts";
import { composeEmail, PART_KINDS, readComposeSpec } from "../src/lib/design/email/compose.ts";
import { readEmailDoc } from "../src/lib/design/email/doc.ts";
import { REWRITE_SYSTEM } from "../src/lib/design/email/gallery/rewrite.ts";
import { SERIES_SYSTEM } from "../src/lib/design/email/series.ts";
import { EMAIL_DESIGN, EMAIL_SERIES, EMAIL_WRITING } from "../src/lib/design/email/skillText.ts";
import { readSystem } from "../src/lib/design/model.ts";
import { DEFAULT_TOKENS } from "../src/lib/forms/brand.ts";
import { BRIEFS } from "../scripts/email-writer/briefs.ts";
import { SAMPLES } from "../scripts/email-writer/samples.ts";
import { scoreEmail, shapeOf } from "../scripts/email-writer/score.ts";

test("each email skill reaches the call that needs it, and stays short", () => {
  assert.ok(EMAIL_CHAT_SYSTEM.includes(EMAIL_WRITING) && EMAIL_CHAT_SYSTEM.includes(EMAIL_DESIGN));
  assert.ok(REWRITE_SYSTEM.includes(EMAIL_WRITING));
  assert.ok(SERIES_SYSTEM.includes(EMAIL_SERIES));
  for (const [k, t] of Object.entries({ EMAIL_WRITING, EMAIL_DESIGN, EMAIL_SERIES })) {
    assert.ok(!t.startsWith("---"), k);
    assert.ok(t.length < 5000, `${k} is ${t.length} characters; it goes with every email`);
    assert.doesNotMatch(t, /[\u2013\u2014]/, k);
  }
  assert.match(readFileSync(new URL("../.claude/skills/email-writing/LICENSE", import.meta.url), "utf8"), /Corey Haines/);
});

test("Tia is told about every part she can draw", () => {
  const tool = JSON.stringify(EMAIL_CHAT_TOOLS.find((t) => t.name === "compose_email"));
  for (const k of PART_KINDS) assert.ok(tool.includes(`${k}: `), k);
});

const written = (id: string) => {
  const spec = readComposeSpec(SAMPLES[id]);
  assert.ok(!("error" in spec), `${id}: ${JSON.stringify(spec)}`);
  return { doc: composeEmail(spec), subject: SAMPLES[id]!.subject };
};
const brief = (id: string) => BRIEFS.find((b) => b.id === id)!;

test("emails written to the skills score full marks, each with its own layout", () => {
  const shapes = new Set<string>();
  for (const id of Object.keys(SAMPLES)) {
    const w = written(id);
    assert.deepEqual(scoreEmail(w, brief(id)).checks.filter((c) => !c.ok), [], id);
    shapes.add(shapeOf(w.doc).join());
  }
  assert.equal(shapes.size, Object.keys(SAMPLES).length);
});

test("the score catches what goes wrong: made-up facts, machine words, a flat layout, a missing blank", () => {
  const failed = (id: string, over: object) => {
    const spec = readComposeSpec({ ...SAMPLES[id], ...over });
    assert.ok(!("error" in spec), JSON.stringify(spec));
    return scoreEmail({ doc: composeEmail(spec), subject: (over as { subject?: string }).subject ?? SAMPLES[id]?.subject ?? "Supper in the garden" }, brief(id)).checks.filter((c) => !c.ok).map((c) => c.name);
  };
  const flat = [{ kind: "hero", title: "Unlock Sundays with us" }, { kind: "text", paragraphs: ["We're excited to announce Sunday hours from March 7, 8 to 1, with cinnamon buns at 9. Loved by 2,000 neighbors."] }, { kind: "button", label: "Learn more" }];
  assert.deepEqual(failed("bakery-hours", { parts: flat }), ["Nothing made up", "Reads like a person", "Designed for the message"]);
  assert.deepEqual(failed("bakery-hours", { subject: "News", preheader: "" }), ["Subject fits an inbox", "Preview text adds something"]);
  const supper = [{ kind: "hero", look: "center", title: "Supper in the garden" }, { kind: "photo", photo: "flower-table" }, { kind: "text", paragraphs: ["One long table in the walled garden, with 40 seats. We cook what we pick that day, so nobody knows the menu yet."] }, { kind: "note", title: "Come hungry", text: "We'll bring the lemonade." }, { kind: "button", label: "Save my seat" }];
  assert.deepEqual(failed("event-no-date", { preheader: "One long table, and whatever we pick that day.", parts: supper }), ["Nothing made up"]);
  assert.deepEqual(failed("event-no-date", { preheader: "One long table, and whatever we pick that day.", parts: [...supper.slice(0, 3), { kind: "event", title: "Summer supper", when: "[date and time]", where: "The walled garden" }, supper[4]] }), []);
});

test("facts nobody gave go back to Tia by name; facts from the ask, the brand or the chat don't", async () => {
  const sent: string[] = [];
  const answer = (parts: object[]): Model => {
    let n = 0;
    return async (p) => {
      if (n++) sent.push(JSON.stringify(p.messages.at(-1)));
      return { stop_reason: n === 1 ? "tool_use" : "end_turn", usage: { input_tokens: 1, output_tokens: 1 }, content: n === 1 ? [{ type: "tool_use", id: "t", name: "compose_email", input: { subject: "Open Sundays", preheader: "From 8 to 1.", parts } }] : [{ type: "text", text: "Done." }] } as unknown as Anthropic.Beta.BetaMessage;
    };
  };
  const ctx = { doc: readEmailDoc({ sections: [{ id: "s", columns: [{ id: "c", blocks: [{ id: "f", type: "footer" }] }] }] }), system: readSystem({}, DEFAULT_TOKENS), tokens: DEFAULT_TOKENS, subject: "", brand: { name: "Marsh Lane", brief: "Open since 1994." }, history: [{ role: "user" as const, text: "Buns are $4." }] };
  await runEmailChat(answer([{ kind: "text", paragraphs: ["Open 8 to 1 since 1994. Buns are $4, and tea is $3 on Tuesday."] }]), "We open Sundays, 8 to 1", ctx);
  assert.match(sent[0]!, /Nobody gave these: 3, Tuesday\./);
  await runEmailChat(answer([{ kind: "text", paragraphs: ["Open 8 to 1 since 1994. Buns are $4."] }]), "We open Sundays, 8 to 1", ctx);
  assert.doesNotMatch(sent[1]!, /Nobody gave these/);
});
