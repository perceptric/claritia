// Tia's playbooks and the last look at her words (docs/email-skills.md): each playbook is short and offered to her by
// name, opening one changes nothing, templates bring the right one, and what's off in her words goes back to her once.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type Anthropic from "@anthropic-ai/sdk";
import { SYSTEM } from "../src/lib/agent/agent.ts";
import { EMAIL_CHAT_SYSTEM, EMAIL_CHAT_TOOLS, runEmailChat, type Model } from "../src/lib/design/email/chat.ts";
import { PART_KINDS } from "../src/lib/design/email/compose.ts";
import { readEmailDoc } from "../src/lib/design/email/doc.ts";
import { EMAIL_TEMPLATES, emailTemplateBySlug } from "../src/lib/design/email/gallery/catalog.ts";
import { playbooksFor, rewritePrompt } from "../src/lib/design/email/gallery/rewrite.ts";
import { inboxNotes, tellsIn } from "../src/lib/design/email/review.ts";
import { EMAIL_PLAYBOOKS, EMAIL_SERIES, EMAIL_WRITING } from "../src/lib/design/email/skillText.ts";
import { readSystem } from "../src/lib/design/model.ts";
import { DEFAULT_TOKENS } from "../src/lib/forms/brand.ts";
import { AUTOMATION_SYSTEM } from "../src/lib/workflows/fromWords.ts";

const books = Object.entries(EMAIL_PLAYBOOKS);

test("22 playbooks, each short, offered with when to use it, and free of what they warn about", () => {
  assert.equal(books.length, 22);
  const tool = EMAIL_CHAT_TOOLS.find((t) => t.name === "read_playbook")!;
  for (const [k, b] of books) {
    assert.ok(b.text.startsWith("# ") && b.text.length < 2200, `${k}: ${b.text.length}`);
    assert.ok(b.when.length > 20 && b.when.length < 140, k);
    assert.doesNotMatch(b.text, /[\u2013\u2014]/, k);
    assert.ok(tool.description!.includes(`${k}: ${b.when}`), k);
  }
  for (const k of ["editing", "restyling", "subject-lines", "languages", "screenshot", "careful-topics", "warmth"]) assert.ok(EMAIL_CHAT_SYSTEM.includes(k), k);
});

test("a playbook that says how to build the email only names parts that exist", () => {
  const kinds = new Set<string>(PART_KINDS);
  for (const [k, b] of books) {
    const how = /\*\*Build it\*\*\n([\s\S]*?)\n\n/.exec(b.text)?.[1];
    if (!how) continue;
    const named = PART_KINDS.filter((p) => new RegExp(`\\b${p}\\b`).test(how));
    assert.ok(named.length >= 4, `${k} names ${named.join()}`);
    for (const m of how.matchAll(/\bhero (\w+)/g)) assert.ok(["plain", "center", "color", "huge"].includes(m[1]!), `${k}: hero ${m[1]}`);
  }
  assert.ok(kinds.has("hero"));
});

test("every template brings its playbook, with the careful one for health, law and homes", () => {
  for (const t of EMAIL_TEMPLATES) for (const k of playbooksFor(t)) assert.ok(k in EMAIL_PLAYBOOKS, t.slug);
  const of = (slug: string) => playbooksFor(emailTemplateBySlug(slug)!);
  assert.deepEqual(of("price-change"), ["hard-news"]);
  assert.deepEqual(of("year-end-appeal"), ["giving"]);
  assert.deepEqual(of("leave-a-review"), ["feedback"]);
  assert.deepEqual(of("flu-shots-are-here"), ["season", "careful-topics"]);
  assert.match(rewritePrompt(emailTemplateBySlug("sale")!, { brand: null, about: "", forms: [] }), /<playbook name="offer">\n# Offer/);
});

test("the wording check names the line and what to do; the person's own words are theirs", () => {
  assert.match(tellsIn("We're excited to announce our new menu.")[0]!, /"excited to announce" is a stock line/);
  assert.match(tellsIn("It’s not a gym, it’s a family.")[0]!, /knock it down/);
  assert.match(tellsIn("Fresh bread \u2014 every day.")[0]!, /long dash/);
  assert.deepEqual(tellsIn("Open 9\u20135. The buns come out at 9, and they go fast!"), []);
  assert.deepEqual(tellsIn("Try our Seamless leggings.", "Write about our seamless leggings"), []);
  assert.match(inboxNotes("Re: your order", "It ships today.")[0]!, /pretends to be a reply/);
  assert.match(inboxNotes("Soup is back", "Soup is back!")[0]!, /repeats the subject/);
  assert.match(inboxNotes("Soup is back", "")[0]!, /no preview text/);
  assert.deepEqual(inboxNotes("The squash soup is back on Thursday", "You asked. It comes with bread."), []);
});

type Turn = { name: string; input: Record<string, unknown> }[] | string;
function scripted(turns: Turn[]) {
  const seen: string[] = [];
  const model: Model = async (p) => {
    seen.push(JSON.stringify(p.messages.at(-1)!.content));
    const t = turns.shift()!;
    const calls = typeof t === "string" ? [] : t;
    return { stop_reason: calls.length ? "tool_use" : "end_turn", usage: { input_tokens: 1, output_tokens: 1 }, content: typeof t === "string" ? [{ type: "text", text: t }] : calls.map((c, i) => ({ type: "tool_use", id: `t${i}`, ...c })) } as unknown as Anthropic.Beta.BetaMessage;
  };
  return { model, seen, left: turns };
}
const doc = (text: string) => readEmailDoc({ settings: { preheader: "From the bakery." }, sections: [{ id: "s", columns: [{ id: "c", blocks: [{ id: "x", type: "text", html: `<p>${text}</p>` }] }] }, { id: "s2", columns: [{ id: "c2", blocks: [{ id: "f", type: "footer" }] }] }] });
const ctx = (text = "Come by.") => ({ doc: doc(text), system: readSystem({}, DEFAULT_TOKENS), tokens: DEFAULT_TOKENS, subject: "Hello", history: [] });

test("opening a playbook gives her its words and leaves the email alone", async () => {
  const s = scripted([[{ name: "read_playbook", input: { names: ["editing", "offer"] } }], [{ name: "read_playbook", input: { names: ["nope"] } }], "Which part should be shorter?"]);
  const r = await runEmailChat(s.model, "make it better", ctx());
  assert.match(s.seen[1]!, /# Editing[\s\S]*# Offer/);
  assert.match(s.seen[2]!, /Pass names from: booking, /);
  assert.deepEqual(r.lines, []);
  assert.deepEqual(r.doc, ctx().doc);
  assert.equal(s.left.length, 0);
});

test("an edit with a stock line or a made-up price goes back once, then her reply stands", async () => {
  const edit = (html: string) => [{ name: "update_block", input: { block_id: "x", content: { html } } }];
  const s = scripted([edit("<p>We're excited to announce buns for $4.</p>"), "Added the buns.", edit("<p>Buns are here, for [price].</p>"), "Added the buns. Fill in the price."]);
  const r = await runEmailChat(s.model, "mention the buns", ctx());
  assert.match(s.seen[2]!, /Nobody gave these: 4\./);
  assert.match(s.seen[2]!, /excited to announce/);
  assert.equal(r.reply, "Added the buns. Fill in the price.");
  assert.equal(s.left.length, 0);
});

test("words that were there before, or that the person gave, are never questioned", async () => {
  const s = scripted([[{ name: "update_block", input: { block_id: "x", content: { html: "<p>Don't miss out. Seats are $30.</p>" } } }], "Done."]);
  const r = await runEmailChat(s.model, "add that seats are $30", ctx("Don't miss out."));
  assert.equal(r.reply, "Done.");
  assert.equal(s.left.length, 0);
});

test("the chat, the writer and workflows are told the same things about facts and briefs", () => {
  assert.match(SYSTEM, /nothing of this chat/);
  assert.match(SYSTEM, /\[price\]/);
  assert.match(EMAIL_CHAT_SYSTEM, /can't be sent/);
  assert.ok(AUTOMATION_SYSTEM.includes(EMAIL_WRITING) && AUTOMATION_SYSTEM.includes(EMAIL_SERIES));
});

test("cold stock lines go back to her; the same words doing real work don't", () => {
  for (const cold of ["Please be advised that we're closed.", "We apologize for any inconvenience.", "Dear valued customers,", "Don\u2019t hesitate to call.", "Per our policy, no refunds.", "Failure to pay ends the plan."]) assert.match(tellsIn(cold)[0] ?? "", /is a cold stock line/, cold);
  for (const fine of ["Heart failure to watch for", "We value every customer.", "Our refund policy is on the site.", "I'm sorry you lost a morning to this.", "Please reply by Friday."]) assert.deepEqual(tellsIn(fine), [], fine);
  assert.deepEqual(tellsIn("We apologize for any inconvenience.", "add: we apologize for any inconvenience"), []);
});

test("the warm writing skill passes its own check, wherever it shows good words", () => {
  const skill = readFileSync(new URL("../.claude/skills/warm-writing/SKILL.md", import.meta.url), "utf8");
  const warm = [...skill.matchAll(/^\| ([^|]+) \| ([^|]+) \|$/gm)].slice(1).filter((m) => !m[1]!.startsWith("---"));
  assert.ok(warm.length >= 6);
  for (const [, , good] of warm) assert.deepEqual(tellsIn(good!), [], good);
  const said = [...EMAIL_PLAYBOOKS.warmth.text.matchAll(/^"(.+)"$/gm)].map((m) => m[1]!);
  assert.equal(said.length, 8);
  for (const s of said) assert.deepEqual(tellsIn(s), [], s);
  const after = [...readFileSync(new URL("../.claude/skills/warm-writing/examples.md", import.meta.url), "utf8").matchAll(/\*\*After\*\*\n((?:>.*\n)+)/g)].map((m) => m[1]!.replace(/^> ?/gm, ""));
  assert.equal(after.length, 3);
  for (const s of after) assert.deepEqual(tellsIn(s), [], s);
});
