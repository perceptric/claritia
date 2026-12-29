// Small form fixes: answers with parts read in words wherever people see them, the Test button's sample answers, a bot
// check that survives a second try, a phone code that can't be skipped, and every provider's payment page.
import assert from "node:assert/strict";
import { test } from "node:test";
import { labeled, type Taken } from "../src/lib/delivery/send.ts";
import { missingProofs } from "../src/lib/forms/codes.ts";
import { checkoutUrl } from "../src/lib/forms/element.ts";
import { sampleAnswers } from "../src/lib/forms/sample.ts";
import { checkForm, emptyForm, type Field, type Form } from "../src/lib/forms/schema.ts";
import { turnstileOk } from "../src/lib/forms/server.ts";
import { prepareSubmit } from "../src/lib/forms/submit.ts";
import { answersOf } from "../worker-intel/jobs/forms.ts";

const f = (type: Field["type"], more: Partial<Field> = {}): Field => ({ id: type, key: `q.${type}`, type, label: type, required: true, ...more });
const OPTS = [{ value: "a", label: "Apples", score: 5 }, { value: "b", label: "Bread", score: 3 }];
const GRID = { rows: [{ value: "r1", label: "Speed" }, { value: "r2", label: "Price" }], cols: [{ value: "c1", label: "Good" }, { value: "c2", label: "Bad" }] };
const FIELDS: Field[] = [
  { id: "e", key: "email", type: "email", label: "Email", required: true },
  f("address"), f("time"), f("daterange"), f("signature"), f("email", { id: "e2", key: "q.e2" }),
  f("grid", { grid: GRID }), f("slots", { grid: GRID }), f("table", { grid: GRID }),
  f("ranking", { options: OPTS }), f("products", { options: OPTS, currency: "USD" }), f("sum", { options: OPTS, total: 10 }),
  f("range", { valid: { min: 5, max: 50 } }), f("file", { file: { maxMb: 5, kinds: ["pdf"] } }),
  f("group", { group: { max: 3, min: 2, fields: [f("text", { id: "g1" }), f("email", { id: "g2" }), f("number", { id: "g3" })] } }),
];
const checked = checkForm({ ...emptyForm(), steps: [{ id: "s1", fields: FIELDS }] });
if ("errors" in checked) throw new Error(checked.errors.join(" "));
const form: Form = checked.form;

test("the Test button has an answer for every kind of question", () => {
  const r = prepareSubmit(form, 1, { v: 1, version: 1, key: "k".repeat(24), answers: sampleAnswers(form, "test@acme.com"), ms: 60_000, consent: { given: true } }, { custom: [] });
  assert.ok("args" in r, JSON.stringify(r));
  assert.equal(Object.keys(r.args.p_values).length, FIELDS.length);
});

test("answers with parts are words in Slack, webhooks, documents and team emails", () => {
  const r = prepareSubmit(form, 1, { v: 1, version: 1, key: "k".repeat(24), answers: sampleAnswers(form, "test@acme.com"), ms: 60_000, consent: { given: true } }, { custom: [] });
  if (!("args" in r)) throw new Error("refused");
  const values = { ...r.args.p_values, "q.gone": { from: 1, to: { x: 2 } } };
  const rows = labeled({ form: { id: "x", name: "F", body: form }, submission: { values } } as unknown as Taken);
  const mail = answersOf(form, values);
  assert.doesNotMatch(JSON.stringify([rows, mail]), /\[object/);
  const of = (list: { label: string; value: string }[], l: string) => list.find((x) => x.label === l)?.value;
  for (const list of [rows, mail]) assert.deepEqual([of(list, "products"), of(list, "range"), of(list, "sum"), of(list, "grid")], ["1 × Apples", "5 to 50", "Apples: 10", "Speed: Good; Price: Good"]);
  assert.equal(of(rows, "q.gone"), "1, 2", "a question the form no longer has");
  assert.equal(of(labeled({ form: { id: "x", name: "F", body: form }, submission: { values: { "q.ranking": ["a", "b"] } } } as unknown as Taken), "ranking"), "a, b", "plain lists stay the values receivers know");
});

test("one bot check holds for one send tried again, and never for another send", async () => {
  process.env.TURNSTILE_SECRET_KEY = "x";
  try {
    // Cloudflare's rule: a token counts once, but a retry with the same idempotency key gets the same answer.
    const used = new Map<string, string>();
    const verify = (async (_: string, init: RequestInit) => {
      const b = init.body as URLSearchParams;
      const [token, key] = [b.get("response")!, b.get("idempotency_key")!];
      assert.match(key, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
      if (!used.has(token)) used.set(token, key);
      return Response.json({ success: used.get(token) === key });
    }) as unknown as typeof fetch;
    assert.equal(await turnstileOk("tok", "", "send-1", verify), true);
    assert.equal(await turnstileOk("tok", "", "send-1", verify), true, "corrected, or after a 503");
    assert.equal(await turnstileOk("tok", "", "send-2", verify), false);
  } finally {
    delete process.env.TURNSTILE_SECRET_KEY;
  }
});

test("a phone sent as a number still needs its code", () => {
  const env = { SECRETS_KEY: "k".repeat(40), TWILIO_ACCOUNT_SID: "a", TWILIO_AUTH_TOKEN: "b", TWILIO_VERIFY_SID: "c" };
  const was = { ...process.env };
  Object.assign(process.env, env);
  try {
    const body = { steps: [{ id: "s", fields: [f("phone", { verify: true })] }] } as unknown as Form;
    for (const phone of ["+14155550132", 14155550132]) assert.deepEqual(Object.keys(missingProofs("x", body, { phone }, {})), ["phone"]);
    assert.deepEqual(missingProofs("x", body, {}, {}), {});
  } finally {
    for (const k of Object.keys(env)) if (was[k] === undefined) delete process.env[k]; else process.env[k] = was[k];
  }
});

test("Stripe, PayPal and Square pages open; anything that isn't https doesn't", () => {
  for (const u of ["https://checkout.stripe.com/c/pay/cs_1", "https://www.paypal.com/checkoutnow?token=5O1", "https://square.link/u/abc"]) assert.ok(checkoutUrl(u));
  for (const u of ["javascript:alert(1)", "http://square.link/u/abc", "//x.com"]) assert.ok(!checkoutUrl(u));
});
