// The sample details an email is shown with (src/lib/workflows/sampleData.ts): our own products' emails read as a
// person would get them, with every blank filled and only the parts that belong together.

import assert from "node:assert/strict";
import { test } from "node:test";
import { applyConditions, compileEmail } from "../src/lib/design/email/compile.ts";
import { emailSystem } from "../src/lib/design/email/doc.ts";
import { fillData } from "../src/lib/workflows/merge.ts";
import { sampleData, testDetails } from "../src/lib/workflows/sampleData.ts";
import { emailSteps } from "../src/lib/workflows/stepEmails.ts";
import { detailsOf } from "../src/lib/workflows/tx.ts";
import type { Body } from "../src/lib/workflows/types.ts";
import { bodyOf } from "../worker-intel/product.ts";
import { ARROWSTERR } from "../worker-intel/products/arrowsterr.ts";
import { OMNISCIENT } from "../worker-intel/products/omniscient.ts";

const flows = [ARROWSTERR, OMNISCIENT].flatMap((p) => [{ workflows: p.workflows }, ...(p.more ?? [])].flatMap((g) => g.workflows.map((w) => ({ event: w.event, product: p, body: bodyOf(w, "u", p.page) }))));
const flow = (event: string, of = ARROWSTERR) => flows.find((f) => f.event === event && f.product === of)!.body;
const read = (b: Body) => {
  const data = sampleData(b);
  const mail = emailSteps(b)[0]!.email;
  const { text } = compileEmail(emailSystem({}, {}), mail.doc!, { tokens: {}, logo: null, brandName: "Acme", fontUrl: null });
  return { data, subject: fillData(mail.subject, data), text: fillData(applyConditions(text, data), data) };
};

test("every email of our own products has a written sample for each detail it must have", () => {
  assert.equal(flows.length, 126);
  for (const { event, body } of flows) {
    const guessed = Object.values(sampleData(body, () => "GUESSED")).filter((v) => v === "GUESSED");
    assert.deepEqual(guessed, [], event);
    const { subject, text } = read(body);
    assert.ok(subject.trim() && !subject.includes("{{"), `${event}: ${subject}`);
    assert.ok(!/\{\{(?!unsubscribe_url|company_address)/.test(text), event);
  }
});

test("an email shows only the parts its details call for", () => {
  const { subject, text } = read(flow("tips_first_look_leading"));
  assert.equal(subject, "Northwind is in 42% of AI answers so far");
  assert.match(text, /42% vs 31%/);
  assert.doesNotMatch(text, /of AI answers name you/, "the other version of the number stays out");
});

test("two products with the same event each get their own sample", () => {
  assert.equal(sampleData(flow("trial_ending", ARROWSTERR)).ends, "Nov 8");
  assert.equal(sampleData(flow("trial_ending", OMNISCIENT)).ends, "Dec 2");
});

test("someone else's event keeps the guesses, also when it shares a name", () => {
  const body = (name: string, subject: string): Body => ({ trigger: { kind: "event", name }, steps: [{ id: "a", kind: "email", from: "team", approved: true, email: { subject, preheader: "", paragraphs: ["Hi"], cta_label: "", cta_url: "" } }], goals: [], entry: { mode: "once", gapDays: 30 }, tx: { hide: true } });
  assert.deepEqual(sampleData(body("order_paid", "{{event.order_id}} for {{first_name|there}}")), { order_id: "1042", first_name: "Ana" });
  assert.deepEqual(sampleData(body("welcome", "{{event.shop}} {{event.order_id}}")), { shop: "shop", order_id: "1042" });
  assert.deepEqual(sampleData(body("constructor", "{{event.shop}}")), { shop: "shop" });
});

test("a test can also change the details that only show or hide a part", () => {
  const b = flow("trial_ending", ARROWSTERR);
  const words = new Set(detailsOf(b).map((d) => d.key));
  assert.ok(!words.has("found"));
  assert.ok(testDetails(b).some((d) => d.key === "found" && !d.required));
  assert.equal(sampleData(b).found, "yes");
});
