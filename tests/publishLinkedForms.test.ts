// Publish waits for the forms a workflow's emails open (docs/b2b-workflows.md): a draft one opens nothing.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { formUrl, linkedForms } from "../src/lib/workflows/formLinks.ts";
import { publishWorkflow } from "../src/lib/workflows/publish.ts";
import { emptyBody, type Body } from "../src/lib/workflows/types.ts";

const FORM = randomUUID();
const body = (url: string): Body => ({ ...emptyBody(), trigger: { kind: "list", lists: [randomUUID()] }, steps: [{ id: "e1", kind: "email", from: "team", approved: true, email: { subject: "Hello", preheader: "", paragraphs: ["Hello there"], cta_label: "Open form", cta_url: url } }] });

/** Only what publishWorkflow asks: the email copies, the linked forms, and the publish itself. */
function db(forms: { name: string; status: string }[] | null) {
  const asked: string[] = [];
  let published = 0;
  const table = (name: string) => {
    asked.push(name);
    const out = { data: name === "forms" ? forms : [], error: name === "forms" && !forms ? { message: "down" } : null };
    const chain: Record<string, unknown> = { then: (ok: (x: unknown) => unknown) => Promise.resolve(out).then(ok) };
    for (const f of ["select", "eq", "in"]) chain[f] = () => chain;
    return chain;
  };
  return { asked, count: () => published, sb: { from: table, rpc: async () => (published++, { data: 1, error: null }) } as never };
}
const publish = (d: ReturnType<typeof db>, b: Body) => publishWorkflow(d.sb, { id: randomUUID(), workspace_id: randomUUID(), draft: b }, { user: randomUUID(), owner: async () => true });

test("a form's address is found wherever an email has it, once", () => {
  const url = formUrl("https://app.example.com/", FORM);
  assert.equal(url, `https://app.example.com/f/${FORM}`);
  const b = body(url);
  assert.deepEqual(linkedForms({ ...b, steps: [...b.steps, { ...b.steps[0]!, id: "e2" }] }), [FORM]);
  assert.deepEqual(linkedForms(body("https://acme.com/f/about")), []);
});

test("a draft or paused form stops Publish by name; a live one, or a page that isn't ours, doesn't", async () => {
  const url = formUrl("https://app.example.com", FORM);
  for (const status of ["draft", "paused"]) {
    const d = db([{ name: "Client intake", status }]);
    const r = await publish(d, body(url));
    assert.ok("error" in r && /Client intake/.test(r.error) && r.status === 400);
    assert.equal(d.count(), 0);
  }
  const live = db([{ name: "Client intake", status: "live" }]);
  assert.deepEqual(await publish(live, body(url)), { version: 1 });
  // An address that only looks like one of ours, and a form of another workspace: no row, nothing to wait for.
  assert.deepEqual(await publish(db([]), body(url)), { version: 1 });
  const none = db(null);
  assert.deepEqual(await publish(none, body("https://acme.com")), { version: 1 });
  assert.ok(!none.asked.includes("forms"), "no question asked when no form is linked");
});

test("the forms can't be read: nothing is published, and it says to try again", async () => {
  const d = db(null);
  const r = await publish(d, body(formUrl("https://app.example.com", FORM)));
  assert.ok("error" in r && r.status === 503);
  assert.equal(d.count(), 0);
});
