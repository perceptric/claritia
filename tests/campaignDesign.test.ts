// A campaign's Design tab (docs/campaign-page-plan.md section 3): what a click in the email picks, its chip's words,
// the request a turn sends (the canvas's body for one email), and when Tia's answer changes the email.
import assert from "node:assert/strict";
import { test } from "node:test";
import { answerOf, chatBody, historyOf, partLabel, pickTarget, scopeOf, type ChatLine, type ChatOut } from "../src/components/app/emails/campaign/designChat.ts";
import { emptyEmailDoc, type EmailDoc } from "../src/lib/design/email/doc.ts";

const ID = "11111111-1111-4111-8111-111111111111";
const TOO_LONG = 12;
const KEPT = 10;
const FULL = 100;
const HALF = 50;

function sample(): EmailDoc {
  const doc = emptyEmailDoc();
  return {
    ...doc,
    sections: [
      {
        id: "s1",
        stackOnPhone: true,
        columns: [
          {
            id: "c1",
            width: FULL,
            blocks: [
              { id: "h1", type: "heading", text: "What shipped in December", level: 1 },
              { id: "t1", type: "text", html: "<p>Hi <strong>Maya</strong>,\n three things</p>" },
            ],
          },
        ],
      },
      {
        id: "s2",
        stackOnPhone: true,
        columns: [
          { id: "c2", width: HALF, blocks: [{ id: "b1", type: "button", label: "See what's new", url: "https://acme.com", align: "left" }] },
          { id: "c3", width: HALF, blocks: [{ id: "d1", type: "divider" }] },
        ],
      },
    ],
  } as EmailDoc;
}

test("a click picks a block or a section, and a column that fills its section picks the section", () => {
  const doc = sample();
  assert.equal(pickTarget(doc, "h1"), "h1");
  assert.equal(pickTarget(doc, "s1"), "s1");
  assert.equal(pickTarget(doc, "c1"), "s1", "one column looks like its section");
  assert.equal(pickTarget(doc, "c2"), "c2", "a column beside another stays a column");
  assert.equal(pickTarget(doc, "email"), null, "the email itself isn't a part");
  assert.equal(pickTarget(doc, "gone"), null);
  assert.equal(pickTarget(doc, null), null);
});

test("a picked part's chip says its kind and first words", () => {
  const doc = sample();
  assert.deepEqual(partLabel(doc, "h1"), { kind: "Heading", words: "What shipped in December" });
  assert.deepEqual(partLabel(doc, "t1"), { kind: "Text", words: "Hi Maya , three things" });
  assert.deepEqual(partLabel(doc, "b1"), { kind: "Button", words: "See what's new" });
  assert.deepEqual(partLabel(doc, "d1"), { kind: "Divider", words: "" });
  assert.deepEqual(partLabel(doc, "s2"), { kind: "Section", words: "" });
  assert.deepEqual(partLabel(doc, "c2"), { kind: "Column", words: "" });
});

test("a turn sends what the canvas sends for one email, scoped to the pick", () => {
  const doc = sample();
  const log: ChatLine[] = [
    { kind: "you", text: "Shorter" },
    { kind: "tia", text: "Done", lines: ["Heading"] },
    { kind: "error", text: "Busy", message: "x", confirmed: false, scope: { kind: "email" } },
  ];
  const body = chatBody({ workspaceId: "w", emailId: ID, doc, subject: "Hi", preheader: "Three things", message: "Bolder", history: log, confirmed: true, scope: scopeOf("h1") });
  assert.equal(body.ref, `em:${ID}`);
  assert.deepEqual(body.scope, { kind: "parts", ids: ["h1"] });
  assert.deepEqual(body.history, [
    { role: "user", text: "Shorter" },
    { role: "assistant", text: "Done" },
  ]);
  assert.equal(body.doc.settings.preheader, "Three things", "the preview text on screen goes with the email");
  assert.deepEqual(body.turnWith, []);
  assert.equal(body.confirmed, true);
  assert.deepEqual(scopeOf(null), { kind: "email" });
  const many: ChatLine[] = Array.from({ length: TOO_LONG }, (_, i) => ({ kind: "you", text: String(i) }));
  assert.equal(historyOf(many).length, KEPT, "the last ten");
  assert.equal(historyOf(many)[0]!.text, "2");
});

test("Tia's answer changes the email only when she changed something", () => {
  const doc = sample();
  const sent = { doc, subject: "Hi" };
  const changed = { ...doc, sections: doc.sections.slice(0, 1) };
  const base: ChatOut = { doc: changed, system: null, subject: "Hello", reply: "Done", lines: ["Removed the button"], ask: null };
  assert.deepEqual(answerOf(base, sent).apply, { doc: changed, subject: "Hello" });
  const asked = answerOf({ ...base, lines: [], reply: "Replace the whole email?", ask: { question: "Replace the whole email?", choices: ["Yes", "No"] } }, sent);
  assert.equal(asked.apply, null, "a question changes nothing");
  assert.deepEqual(asked.line, { kind: "tia", text: "Replace the whole email?", lines: [] });
  assert.equal(answerOf({ ...base, lines: [], reply: "" }, sent).line, null, "nothing said, nothing shown");
  assert.equal(answerOf({ ...base, subject: "" }, sent).apply?.subject, "Hi", "an empty subject keeps the one sent");
  const brand = answerOf({ ...base, system: { colors: [] } }, sent).line;
  assert.ok(brand?.kind === "tia" && brand.note, "a change to the brand's styles says where it's made");
});
