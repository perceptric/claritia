// Arrowsterr's emails as they go out (worker-intel/products/arrowsterr.ts): every style is kept, every one fits Gmail,
// and a line whose detail the app didn't send isn't there.
import assert from "node:assert/strict";
import { test } from "node:test";
import { compileEmail } from "../src/lib/design/email/compile.ts";
import { condHolds, readCond } from "../src/lib/design/email/doc.ts";
import { build } from "../src/lib/design/email/gallery/kit.ts";
import { condWords } from "../src/lib/design/email/widgets.ts";
import { readSystem } from "../src/lib/design/model.ts";
import { renderMessage, type Claimed } from "../src/lib/email/render.ts";
import { cleanTokens } from "../src/lib/forms/brand.ts";
import { problems } from "../src/lib/workflows/check.ts";
import { detailsOf, txEmails } from "../src/lib/workflows/tx.ts";
import { bodyOf } from "../worker-intel/product.ts";
import { ARROWSTERR } from "../worker-intel/products/arrowsterr.ts";

const GMAIL = 95 * 1024;
const { tokens } = cleanTokens(ARROWSTERR.look);
const FLOWS = [...ARROWSTERR.workflows, ...ARROWSTERR.more!.flatMap((g) => g.workflows)];
const made = FLOWS.map((w) => ({ w, body: bodyOf(w, "owner", ARROWSTERR.page) }));
const sent = (event: string, vars: Record<string, string>) => {
  const { body } = made.find((m) => m.w.event === event)!;
  const step = body.steps[0]!;
  assert.ok(step.kind === "email" && step.email.doc);
  const c = compileEmail(readSystem({}, tokens), step.email.doc, { tokens });
  return renderMessage({ id: "m", to: "a@b.co", email_id: "e", kind: "transactional", marketing: false, subject: step.email.subject, preheader: step.email.preheader, html: c.html, text: c.text, links: [], from_email: "x@y.co", vars } as unknown as Claimed, { base: "https://app.example", secret: "s".repeat(32) });
};

test("each is one transactional email under its own event, with every style kept, that fits Gmail", () => {
  assert.equal(new Set(made.map((m) => m.w.event)).size, 83);
  for (const { w, body } of made) {
    assert.deepEqual(problems(body), [], w.name);
    assert.equal(txEmails(body).size, 1, w.name);
    const step = w.steps[0]!;
    assert.ok("mail" in step);
    assert.deepEqual(build({ make: step.make, preheader: "" }).dropped, [], w.name);
    const vars = Object.fromEntries(detailsOf(body).map((d) => [d.key, "https://example.com/some/address"]));
    const m = sent(w.event, vars);
    assert.ok(m.html.length < GMAIL, `${w.name}: ${m.html.length}`);
    assert.doesNotMatch(m.html + m.text + m.subject, /\{\{|clr-if|undefined/, w.name);
  }
});

test("a line is there only when its detail was sent, and words from outside stay words", () => {
  const base = { brand: "Acme <b>", share: "18%", answers: "96", rival: "Fab", rival_share: "54%", url: "https://a.co/x?a=1&b=2", stop_url: "https://a.co/stop", emails_url: "https://a.co/e", brand1: "Fab", share1: "54%" };
  const without = sent("tips_first_look_behind", base);
  assert.match(without.text, /18% vs 54%/);
  assert.doesNotMatch(without.text, /Missed answer|Here's one answer|name you/);
  assert.match(without.html, /href="https:\/\/a\.co\/x\?a=1&amp;b=2"/);
  assert.ok(!without.html.includes("Acme <b>") && without.html.includes("Acme &lt;b&gt;"));
  const full = sent("tips_first_look_behind", { ...base, engine: "ChatGPT", question: "best?", named: "1. Fab" });
  assert.match(full.text, /Here's one answer[\s\S]*Missed answer[\s\S]*ChatGPT/);
});

test("a condition can test what the app sent, by either name", () => {
  const c = readCond({ field: "event.days_left", op: "is_set" })!;
  assert.equal(condHolds(c, { days_left: "3" }), true);
  assert.equal(condHolds(c, { "event.days_left": "3" }), true);
  assert.equal(condHolds(c, { days: "3" }), false);
  assert.equal(readCond({ field: "event.bad key", op: "is_set" }), undefined);
  assert.equal(condWords(c), "days left is known");
});

test("a part that may be left out never makes its details required", () => {
  // The getting-started ones name a few details the app always sends.
  for (const { w, body } of made.filter((m) => !ARROWSTERR.workflows.includes(m.w))) {
    const step = body.steps[0]!;
    assert.ok(step.kind === "email" && step.email.doc);
    const parts = step.email.doc.sections.flatMap((s) => [...(s.showIf ? [s] : []), ...s.columns.flatMap((c) => c.blocks.filter((b) => b.showIf))]);
    for (const x of parts) assert.doesNotMatch(JSON.stringify(x), /\{\{event\.\w+\}\}/, `${w.name}: ${JSON.stringify(x).slice(0, 200)}`);
  }
});

test("only the emails with a way in hide their details", () => {
  assert.deepEqual(FLOWS.filter((w) => w.hide).map((w) => w.event).sort(), ["email_change", "email_change_new", "security_code", "sign_in_confirm", "sign_in_invite", "sign_in_link", "sign_in_recovery"]);
  for (const { w, body } of made) assert.deepEqual(body.tx, { hide: w.hide === true });
});
