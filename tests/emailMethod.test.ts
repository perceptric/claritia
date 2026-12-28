// How Tia goes about a new email (docs/email-skills.md): she can study the finished emails of the complete workflows,
// takes their method and never their lines, gives each email a layout of its own, and links its buttons only to a page
// the person gave or one of their forms.
import assert from "node:assert/strict";
import { test } from "node:test";
import type Anthropic from "@anthropic-ai/sdk";
import { EMAIL_CHAT_TOOLS, linkFor, runEmailChat, type EmailChatCtx, type Model } from "../src/lib/design/email/chat.ts";
import { composeEmail, type ComposePart } from "../src/lib/design/email/compose.ts";
import { readEmailDoc, type EmailDoc } from "../src/lib/design/email/doc.ts";
import { layoutNotes, shapeOf, wordsOnly } from "../src/lib/design/email/shape.ts";
import { copiedFrom, FINISHED_KEYS, finishedEmail } from "../src/lib/design/email/shelf.ts";
import { buildMessage } from "../src/lib/design/email/series.ts";
import { readSystem } from "../src/lib/design/model.ts";
import { DEFAULT_TOKENS } from "../src/lib/forms/brand.ts";
import { RECIPES } from "../src/lib/workflows/recipes/index.ts";

const FORM = { id: "f1", name: "Audit request", url: "https://app.example/f/f1?via=email" };
const ctx = (over: Partial<EmailChatCtx> = {}): EmailChatCtx => ({ doc: readEmailDoc({ sections: [{ id: "s", columns: [{ id: "c", blocks: [{ id: "f", type: "footer" }] }] }] }), system: readSystem({}, DEFAULT_TOKENS), tokens: DEFAULT_TOKENS, subject: "", brand: { name: "Acme" }, history: [], links: { forms: [FORM] }, ...over });
type Call = [name: string, input: object];
/** A model that makes these calls, one list a round, and keeps what came back. */
function scripted(...rounds: Call[][]) {
  const back: string[] = [];
  let n = 0;
  const model: Model = async (p) => {
    if (n) back.push(JSON.stringify((p.messages.at(-1) as { content: unknown }).content));
    const calls = rounds[n++] ?? [];
    return { stop_reason: calls.length ? "tool_use" : "end_turn", usage: { input_tokens: 1, output_tokens: 1 }, content: calls.length ? calls.map(([name, input], i) => ({ type: "tool_use", id: `t${n}${i}`, name, input })) : [{ type: "text", text: "Done." }] } as unknown as Anthropic.Beta.BetaMessage;
  };
  return { model, back };
}
const buttons = (d: EmailDoc) => d.sections.flatMap((s) => s.columns.flatMap((c) => c.blocks.flatMap((b) => (b.type === "button" ? [b.url] : []))));
const COVER: ComposePart = { kind: "hero", look: "cover", title: "Your audit", lead: "What we read, and what you get.", button: "Order the audit", photo: "team-talking-around" };
const TILES: ComposePart = { kind: "tiles", heading: "What we read", items: [{ icon: "target", title: "Ads", text: "Who saw them" }, { icon: "globe", title: "Website", text: "Where people stop" }] };
const written = (parts: ComposePart[], link?: string): Call => ["compose_email", { subject: "Your marketing audit", preheader: "Ads, website and emails, in order.", ...(link ? { link } : {}), parts }];

test("every finished email of the complete workflows is on the shelf, laid out in parts she has", () => {
  assert.equal(FINISHED_KEYS.length, RECIPES.reduce((n, r) => n + r.emails.length, 0));
  const tool = EMAIL_CHAT_TOOLS.find((t) => t.name === "read_finished_email")!;
  for (const k of FINISHED_KEYS) {
    assert.ok(tool.description!.includes(`${k} (`), k);
    assert.ok(finishedEmail(k)!.split("\n").length >= 5, k);
  }
  assert.match(finishedEmail("ads-audit/scope")!, /^hero cover: Audit request \/ The scope of your audit.*\(button\) Reserve a walkthrough \/ \(photo\)/m);
  assert.match(finishedEmail("ads-audit/scope")!, /^tiles: Areas we review \/ Audience match/m);
  assert.equal(finishedEmail("nope/none"), null);
});

test("a line taken word for word from a finished email goes back to her", async () => {
  const line = "Your last 90 days of campaigns, with written findings and a clear order of work.";
  assert.deepEqual(copiedFrom(["ads-audit/scope"], `x ${line} y`), [line]);
  assert.deepEqual(copiedFrom([], line), []);
  const s = scripted([["read_finished_email", { keys: ["ads-audit/scope", "made/up"] }]], [written([{ ...COVER, lead: line } as ComposePart, TILES], "acme.example/audit")], []);
  await runEmailChat(s.model, "write about our audit, acme.example/audit", ctx());
  assert.match(s.back[0]!, /The scope of your audit/);
  assert.match(s.back[1]!, /Straight from the finished email/);
});

test("the buttons open the page the person gave, or their form, and never an address nobody gave", async () => {
  const of = (link: string, asked: string) => linkFor(link, { ...ctx(), asked });
  assert.equal(of("https://acme.example/audit", "order page is acme.example/audit."), "https://acme.example/audit");
  assert.equal(of("acme.example/Audit?a=1", "see https://ACME.example/Audit?a=1, thanks"), "https://acme.example/Audit?a=1");
  assert.equal(of("f1", ""), FORM.url);
  for (const [link, asked] of [["acme.example/audit", "order page is acme.example/audit-old"], ["acme.example", "write to ana@acme.example"], ["acme.example/book", "acme.example"], ["f2", ""], ["javascript:alert(1)", "javascript:alert(1)"]] as const) assert.equal(of(link, asked), null, link);
  assert.equal(linkFor("acme.example/x", { ...ctx({ history: [{ role: "assistant", text: "acme.example/x" }] }), asked: "" }), null, "Tia's own words aren't an address");

  const good = await runEmailChat(scripted([written([COVER, TILES], "acme.example/audit")]).model, "our audit: acme.example/audit", ctx());
  assert.deepEqual(buttons(good.doc), ["https://acme.example/audit"]);
  const s = scripted([written([COVER, TILES], "acme.example/guess")]);
  const bad = await runEmailChat(s.model, "our audit", ctx());
  assert.deepEqual(buttons(bad.doc), ["https://"], "left empty, which the send check stops");
  assert.match(s.back[0]!, /Nobody gave the address .*opens nothing yet/);
});

test("a flat layout goes back once, and she may lay her own email out again, once", async () => {
  const flat: ComposePart[] = [{ kind: "hero", look: "color", title: "Your audit", button: "Order the audit" }, { kind: "text", paragraphs: ["We read your ads."] }, { kind: "steps", items: [{ title: "Ads", text: "Who saw them" }, { title: "Site", text: "Where people stop" }] }, { kind: "button", label: "Order the audit" }];
  const s = scripted([written(flat, "f1")], [written([COVER, TILES], "f1")], [written(flat, "f1")]);
  const r = await runEmailChat(s.model, "our audit", ctx());
  assert.match(s.back[0]!, /shows anything/);
  assert.match(s.back[0]!, /is there twice/);
  assert.doesNotMatch(s.back[1]!, /shows anything|Replacing the email/);
  assert.match(s.back[2]!, /Replacing the email needs the person's yes/);
  assert.ok(shapeOf(r.doc).includes("photo"));
});

test("an email of only words goes back unwritten, once", async () => {
  const memo: ComposePart[] = [{ kind: "hero", look: "color", title: "Your audit", button: "Order the audit" }, { kind: "text", heading: "Why now", paragraphs: ["Buyers ask AI first."] }, { kind: "button", label: "See a sample" }];
  const fixed = scripted([written(memo, "f1")], [written([COVER, TILES], "f1")], []);
  const good = await runEmailChat(fixed.model, "our audit", ctx());
  assert.match(fixed.back[0]!, /Not written yet/);
  assert.doesNotMatch(fixed.back[1]!, /Not written yet|Replacing the email/);
  assert.ok(shapeOf(good.doc).includes("photo"));
  assert.equal(good.lines.length, 1);
  // Sent the same way again, it's her answer: nobody is left without an email.
  const same = await runEmailChat(scripted([written(memo, "f1")], [written(memo, "f1")], []).model, "our audit", ctx());
  assert.deepEqual(same.lines, ["Wrote the email"]);
  assert.deepEqual(buttons(same.doc), [FORM.url, FORM.url]);

  const [hero, text] = memo as [ComposePart, ComposePart];
  assert.ok(wordsOnly([{ kind: "hero", look: "duo", title: "One week,", accent: "one list" }, text, { kind: "band", title: "Ready", text: "Go", button: "Go" }]));
  for (const parts of [[text, { kind: "sign", name: "Ana" }], [{ kind: "hero", title: "A note from Ana" }, text], [{ kind: "hero", look: "huge", title: "20% off" }, text], [COVER, text], [hero, TILES], [hero, { kind: "photo", photo: "cafe-room" }]] as ComposePart[][]) assert.ok(!wordsOnly(parts), JSON.stringify(parts));
});

test("letters are left plain; the same layout as the last emails isn't", () => {
  const letter: ComposePart[] = [{ kind: "text", paragraphs: ["Hi Dana,"] }, { kind: "button", label: "Talk" }, { kind: "sign", name: "Ana" }];
  const spec = (parts: ComposePart[]) => ({ preheader: "", parts });
  const notes = (parts: ComposePart[], recent: string[][] = []) => layoutNotes(spec(parts), composeEmail(spec(parts)), recent);
  assert.deepEqual(notes(letter), []);
  const mine = shapeOf(composeEmail(spec([COVER, TILES])));
  assert.deepEqual(notes([COVER, TILES]), []);
  assert.match(notes([COVER, TILES], [mine]).join(), /same layout/);
  assert.match(notes([COVER, TILES, { kind: "sign", name: "Ana" }], [mine, mine]).join(), /another opening/);
  assert.deepEqual(notes([COVER, TILES, { kind: "sign", name: "Ana" }], [mine, ["words"]]), []);
});

test("neighbors in a series are told to open differently", () => {
  const items = Array.from({ length: 6 }, (_, i) => ({ name: `E${i}`, subject: "s", brief: "b" }));
  const looks = items.map((_, i) => /with the (\w+) look/.exec(buildMessage(items, i, "go"))![1]);
  looks.slice(1).forEach((l, i) => assert.notEqual(l, looks[i]));
});
