import { test } from "node:test";
import assert from "node:assert/strict";
import { checkForm, numberOf, type Form } from "../src/lib/forms/schema.ts";
import { acceptFill } from "../src/lib/forms/submit.ts";
import { checkAnswers } from "../src/lib/forms/values.ts";
import { TEMPLATES } from "../src/lib/forms/templates.ts";
import { kept } from "../src/lib/texts/hooks.ts";

// A submission the database refuses is told to the visitor; one it can't take right now is tried again
// (docs/form-builder.md). And what a person may type in each kind of question.

function form(): Form {
  const r = checkForm(TEMPLATES.find((t) => t.key === "contact_sales")!.form());
  if ("errors" in r) throw new Error(r.errors.join(" "));
  return r.form;
}

async function send(error: { message: string; code?: string }) {
  const f = form();
  const id = Object.fromEntries(f.steps.flatMap((s) => s.fields).map((x) => [x.key, x.id]));
  const answers = { [id.name!]: "Ana Diaz", [id.email!]: "ana@acme.com", [id.company!]: "Acme", [id["q.message"]!]: "Hello" };
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const rpc = async (fn: string, args: Record<string, unknown>) => (calls.push({ fn, args }), /^form_submit/.test(fn) ? { data: null, error } : { data: null, error: null });
  const raw = { v: 1, version: 1, key: "k".repeat(24), answers, ms: 9000 };
  const r = await acceptFill(rpc as never, { id: "00000000-0000-4000-8000-000000000001", version: 1, body: f, workspace_id: "00000000-0000-4000-8000-000000000002" } as never, raw as never, {} as never);
  return { r, calls };
}

const quiet = async <T>(fn: () => Promise<T>) => {
  const real = console.error;
  const lines: string[] = [];
  console.error = (...a: unknown[]) => void lines.push(a.map(String).join(" "));
  try {
    return { out: await fn(), lines };
  } finally {
    console.error = real;
  }
};

test("a refused submission answers 422 with a reference, is counted, and logs no answers", async () => {
  const { out, lines } = await quiet(() => send({ message: 'invalid input: "ana@acme.com"', code: "22P05" }));
  assert.equal(out.r.status, 422);
  assert.match(String((out.r.body as { error: string }).error), /couldn't be saved.*Ref \w+/);
  assert.deepEqual(out.calls.find((c) => c.fn === "ops_fail")?.args, { p_kind: "submission", p_name: "refused", p_code: "22P05" });
  assert.ok(lines.some((l) => l.includes("22P05")));
  assert.ok(!lines.join().includes("ana@acme.com"));
});

test("an outage, a timeout and a migration still to come answer 503, so the browser sends again", async () => {
  for (const code of [undefined, "57014", "42P01", "PGRST204"]) {
    const { out } = await quiet(() => send({ message: "x", code }));
    assert.equal(out.r.status, 503, String(code));
  }
});

test("a STOP reply is saved on a later try, and says so when it can't be", async () => {
  let n = 0;
  assert.equal(await kept("x", async () => ({ error: ++n < 3 ? { message: "down" } : null }), 1), true);
  assert.equal(n, 3);
  const { out } = await quiet(() => kept("x", async () => ({ error: { message: "down" } }), 1));
  assert.equal(out, false);
});

test("numbers are read the way people type them", () => {
  const cases: [string, number | null][] = [["1,5", 1.5], ["1,234", 1234], ["1,234,567.8", 1234567.8], ["12,34,567", 1234567], ["1.234,5", 1234.5], ["0,75", 0.75], ["-3", -3], ["1e3", 1000], ["5.", 5], ["0x10", null], ["Infinity", null], ["", null], ["1,2,3", null], ["12 apples", null]];
  for (const [raw, want] of cases) assert.equal(numberOf(raw), want, raw);
});

test("each kind of question takes what people type and refuses what can't be true", () => {
  const f = form();
  const base = f.steps[0]!.fields.find((x) => x.key === "email")!;
  const ask = (type: string, v: unknown) => {
    const field = { ...base, id: "x1", key: "q.x", type, required: true, workEmail: undefined, block: undefined };
    const r = checkAnswers({ ...f, steps: [{ ...f.steps[0]!, fields: [field] }] } as unknown as Form, { x1: v } as never);
    return !r.errors.x1;
  };
  const ok: [string, unknown][] = [["date", "2024-02-29"], ["url", "acme.com"], ["url", "https://münchen.de/x"], ["url", "http://sub.acme.co.uk:8080/a?b"], ["country", "de"], ["phone", "+1 415 555 0132 ext 5"], ["phone", "(415) 555-0132 x204"], ["phone", "+49 (0)30 123456"], ["number", "1,5"], ["text", "👩‍👩‍👧"], ["text", "مرحبا"]];
  const no: [string, unknown][] = [["date", "2023-02-29"], ["date", "2024-02-31"], ["date", "0000-01-01"], ["url", "https://./"], ["url", "a..b"], ["url", "javascript:alert(1)"], ["country", "ZZ"], ["phone", "++++123456"], ["phone", "call me"], ["number", "0x10"], ["text", "\u200b\u200b"], ["text", " \u3000 "]];
  for (const [t, v] of ok) assert.ok(ask(t, v), `${t} ${String(v)} is fine`);
  for (const [t, v] of no) assert.ok(!ask(t, v), `${t} ${JSON.stringify(v)} is refused`);
});
