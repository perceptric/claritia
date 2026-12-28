// Omniscient's emails as they go out (worker-intel/products/omniscient.ts): every style is kept, every one fits Gmail,
// and a line whose detail the app didn't send isn't there.
import assert from "node:assert/strict";
import { test } from "node:test";
import { compileEmail } from "../src/lib/design/email/compile.ts";
import { build } from "../src/lib/design/email/gallery/kit.ts";
import { readSystem } from "../src/lib/design/model.ts";
import { renderMessage, type Claimed } from "../src/lib/email/render.ts";
import { cleanTokens } from "../src/lib/forms/brand.ts";
import { problems } from "../src/lib/workflows/check.ts";
import { neededData } from "../src/lib/workflows/merge.ts";
import { detailsOf, txEmails } from "../src/lib/workflows/tx.ts";
import { bodyOf } from "../worker-intel/product.ts";
import { OMNISCIENT } from "../worker-intel/products/omniscient.ts";

const GMAIL = 100 * 1024;
const { tokens } = cleanTokens(OMNISCIENT.look);
const FLOWS = [...OMNISCIENT.workflows, ...OMNISCIENT.more!.flatMap((g) => g.workflows)];
const made = FLOWS.map((w) => ({ w, body: bodyOf(w, "owner", OMNISCIENT.page) }));
const compiled = (event: string) => {
  const step = made.find((m) => m.w.event === event)!.body.steps[0]!;
  assert.ok(step.kind === "email" && step.email.doc);
  return { email: step.email, c: compileEmail(readSystem({}, tokens), step.email.doc, { tokens }) };
};
const sent = (event: string, vars: Record<string, string>) => {
  const { email, c } = compiled(event);
  return renderMessage({ id: "m", to: "a@b.co", email_id: "e", kind: "transactional", marketing: false, subject: email.subject, preheader: email.preheader, html: c.html, text: c.text, links: [], from_email: "x@y.co", vars } as unknown as Claimed, { base: "https://app.example", secret: "s".repeat(32) });
};

test("each is one transactional email under its own event, with every style kept, that fits Gmail", () => {
  assert.equal(new Set(made.map((m) => m.w.event)).size, 43);
  for (const { w, body } of made) {
    assert.deepEqual(problems(body), [], w.name);
    assert.equal(txEmails(body).size, 1, w.name);
    const step = w.steps[0]!;
    assert.ok("mail" in step);
    assert.deepEqual(build({ make: step.make, preheader: "" }).dropped, [], w.name);
    const m = sent(w.event, Object.fromEntries(detailsOf(body).map((d) => [d.key, "https://example.com/some/address"])));
    assert.ok(m.html.length < GMAIL, `${w.name}: ${m.html.length}`);
    assert.doesNotMatch(m.html + m.text + m.subject, /\{\{|clr-if|undefined/, w.name);
  }
});

test("the welcome shows the steps that are done, and one bar for them", () => {
  const vars = { workspace: "Acme <b>", done: "2", done1: "yes", done2: "yes", url: "https://a.co/x?a=1&b=2", stop_url: "https://a.co/stop", emails_url: "https://a.co/e" };
  const m = sent("welcome", vars);
  assert.equal(m.text.match(/✓/g)?.length, 2);
  assert.match(m.text, /2 of 5 done/);
  assert.match(m.text, /Here's your first week/);
  assert.equal(m.html.match(/line-height:\s*8px/g)?.length, 2);
  assert.match(m.html, /href="https:\/\/a\.co\/x\?a=1&amp;b=2"/);
  assert.match(sent("welcome", { ...vars, trial_ends: "Dec 2" }).text, /Pro is free until Dec 2/);
});

test("the digest shows only the parts the day has", () => {
  const m = sent("daily_digest", { subject: "Today: 1 meeting", workspace: "Acme", stat1: "1", stat1_label: "Meeting", meeting1: "Call", meeting1_time: "9:00 AM", url: "https://a.co", settings_url: "https://a.co/s" });
  assert.match(m.text, /Meetings today[\s\S]*Call[\s\S]*9:00 AM/);
  assert.doesNotMatch(m.text, /Emails to answer|Need attention|Otto has/);
});

test("an email needs only what the app always sends", () => {
  const optional = ["trial_ends", "company1", "sign", "sign_role", "initials", "message", "device", "country", "method", "method_start", "new_email", "passkey", "stat1", "meeting1", "reply1", "deal1", "suggestions", "field1", "row1"];
  for (const { w } of made) {
    const { email, c } = compiled(w.event);
    const needs = neededData(email.subject, email.preheader, c.html, c.text);
    assert.deepEqual(needs.filter((k) => optional.includes(k) && !(w.event === "email_change" && k === "new_email")), [], w.name);
  }
});

test("only the emails with a way in hide their details", () => {
  assert.deepEqual(
    FLOWS.filter((w) => w.hide).map((w) => w.event).sort(),
    ["backup_code_used", "contract_code", "contract_handed_on", "contract_reminder", "contract_to_approve", "contract_to_sign", "contract_to_view", "email_change", "email_changed", "identity_linked", "identity_unlinked", "mfa_off", "mfa_on", "new_device", "new_password", "passkey_added", "password_removed", "password_reset", "password_set", "security_code", "sign_in_invite", "sign_in_link", "sign_up"],
  );
});
