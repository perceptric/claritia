// Someone's own AI assistant on a form Form Studio has open (lib/forms/studioCopy.ts): it reads what the Studio shows,
// what it writes shows in the Studio, and publishing from either side sends the same page. A stand-in database.
import assert from "node:assert/strict";
import { test } from "node:test";
import { checkForm, type Form } from "../src/lib/forms/schema.ts";
import { pageForm } from "../src/lib/studio/page.ts";

const { formTools } = await import("../src/lib/forms/mcp.ts");
type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const FORM = "11111111-1111-4111-8111-111111111111", CHAT = "22222222-2222-4222-8222-222222222222", OLD = "33333333-3333-4333-8333-333333333333";
const page = (label: string) => `<form><h1>Book a demo</h1><label for="em">${label}</label><input id="em" name="email" type="email" data-cl-save="email" required><button type="submit">Send</button><section data-cl-thanks hidden><h2>Thank you</h2></section></form>`;
const made = (label: string) => {
  const r = checkForm(pageForm({ html: page(label), css: ".a{color:red}", brand: ".b{color:blue}", after: { kind: "thanks" }, title: "Book a demo" }).form);
  assert.ok("form" in r, JSON.stringify(r));
  return (r as { form: Form }).form;
};
function world(chats: Row[]) {
  const db: Record<string, Row[]> = {
    forms: [{ id: FORM, workspace_id: "ws1", name: "Book a demo", status: "live", version: 1, draft: made("Work email"), draft_rev: 4, brand_kit_id: null }],
    form_chats: chats,
    fields: [], workspace_members: [{ workspace_id: "ws1", user_id: "u1", role: "owner" }],
  };
  const published: Row[] = [];
  const from = (t: string) => {
    const f: ((r: Row) => boolean)[] = [];
    let patch: Row | null = null, one = false, by: string | null = null, max = Infinity;
    const q: Row = {
      select: () => q, limit: (n: number) => ((max = n), q), order: (k: string) => ((by = k), q), update: (p: Row) => ((patch = p), q),
      eq: (k: string, v: unknown) => (f.push((r) => r[k] === v), q), ilike: (k: string, v: string) => (f.push((r) => r[k].toLowerCase() === v.toLowerCase()), q),
      maybeSingle: () => ((one = true), q), single: () => ((one = true), q),
      then: (ok: (v: unknown) => unknown) => {
        const rows = (db[t] ?? []).filter((r) => f.every((x) => x(r)));
        if (by) rows.sort((a, b) => String(b[by!]).localeCompare(String(a[by!])));
        if (patch) rows.forEach((r) => Object.assign(r, patch));
        const out = structuredClone(rows.slice(0, max));
        return Promise.resolve({ data: one ? (out[0] ?? null) : out, error: null }).then(ok);
      },
    };
    return q;
  };
  const sb = { from, rpc: async (fn: string, a: Row) => (fn === "form_publish" ? (published.push(a), { data: 2, error: null }) : { data: null, error: null }) };
  const run = (name: string, args: Row) => formTools.find((t) => t.name === name)!.run({ sb, workspaceId: "ws1", keyId: "k1", userId: "u1" } as never, args) as Promise<{ text: string; data: Row }>;
  return { db, run, published };
}
const chat = (label: string, extra: Row = {}): Row => ({ id: CHAT, workspace_id: "ws1", form_id: FORM, state: "live", updated_at: "2026-12-24T10:00:00Z", body: { html: page(label), css: ".mine{color:green}", after: { kind: "thanks", url: "" }, turns: [{ keep: 1 }], log: [], ...extra } });

test("an assistant reads the form as the Studio shows it", async () => {
  const w = world([chat("Your work email"), { ...chat("Too old"), id: OLD, updated_at: "2026-12-01T10:00:00Z" }]);
  const got = await w.run("get_form", { form: FORM });
  assert.match(got.data.draft.page.html, /Your work email/);
  assert.equal(got.data.draft.steps.flatMap((s: Row) => s.fields)[0].label, "Your work email");
  assert.match(got.data.draft.page.css, /\.mine/);
  // A form never opened in the Studio is its draft.
  assert.match((await world([]).run("get_form", { form: FORM })).data.draft.page.html, /Work email/);
});

test("what it writes goes to the Studio's copy too, and says so with a new stamp", async () => {
  const w = world([chat("Your work email"), { ...chat("Too old"), id: OLD, updated_at: "2026-12-01T10:00:00Z" }]);
  const r = await w.run("set_form_page", { form: "Book a demo", html: page("Company email") });
  assert.match(r.text, /https:\/\/app\.tryclaritia\.com\/forms\/11111111/);
  const c = w.db.form_chats!.find((x) => x.id === CHAT)!;
  assert.match(w.db.forms![0]!.draft.page.html, /Company email/);
  assert.equal(c.body.html, w.db.forms![0]!.draft.page.html);
  assert.match(c.body.css, /\.mine/, "the CSS stays when none is sent");
  assert.ok(!Number.isNaN(Date.parse(c.body.outside)));
  assert.deepEqual(c.body.turns, [{ keep: 1 }], "Tia's chat stays");
  assert.equal(c.state, "changed", "a live form has changes to publish");
  assert.match(w.db.form_chats!.find((x) => x.id === OLD)!.body.html, /Too old/, "an older chat is left alone");
  assert.equal(w.db.forms![0]!.draft_rev, 5);
});

test("without a Studio copy only the draft changes", async () => {
  const w = world([]);
  await w.run("set_form_page", { form: FORM, html: page("Company email") });
  assert.match(w.db.forms![0]!.draft.page.html, /Company email/);
});

test("publishing sends what the Studio shows, and the draft follows it", async () => {
  const w = world([{ ...chat("Your work email"), state: "changed" }]);
  await w.run("publish_form", { form: FORM });
  assert.match(w.published[0]!.p_body.page.html, /Your work email/);
  assert.match(w.db.forms![0]!.draft.page.html, /Your work email/);
  assert.equal(w.db.form_chats![0]!.state, "live");
});
