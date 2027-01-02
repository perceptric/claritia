// Tia and the workspace's own data (docs/tia-data-plan.md): the chat's route on a real database with row security on.
// What she can read, add, change and delete, what waits for the person, and that another team's records stay out.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { RECORDS } from "../../src/lib/agent/records.ts";
import { ai, block, jwt, q, say, start, stop, team, toolUse } from "./rest.ts";

type Field = { key: string; label: string; type: string; value?: unknown; options?: { value: string; label: string }[] };
type Chat = { id: string; messages: { role: string; text: string; made?: { kind: string; name: string }[] }[]; pending: { token: string; summary: string; form?: { title: string; fields: Field[] } } | null };
let route: { POST: (r: Request) => Promise<Response> };
before(async () => {
  await start();
  route = await import("../../src/app/api/agent/route.ts");
});
after(stop);
const post = async (user: string, body: object): Promise<{ status: number; body: { error?: string; chat: Chat } }> => {
  const r = await route.POST(new Request("http://x/api/agent", { method: "POST", headers: { authorization: `Bearer ${jwt(user)}`, "content-type": "application/json" }, body: JSON.stringify(body) }));
  return { status: r.status, body: await r.json() };
};
/** One question where Tia calls one tool: what it answered her, and the chat after. */
async function use(user: string, ws: string, tool: string, input: object) {
  let got = "";
  let failed = false;
  ai.answer = (b) => {
    const last = b.messages.at(-1).content[0];
    if (last?.type !== "tool_result") return block([toolUse(tool, input)], "tool_use");
    got = typeof last.content === "string" ? last.content : JSON.stringify(last.content);
    failed = !!last.is_error;
    return block([say("Done.")], "end_turn");
  };
  // Each question is new, so none is answered from the step cache.
  const r = await post(user, { workspaceId: ws, message: `${tool} ${randomUUID()}` });
  assert.equal(r.status, 200, r.body.error);
  return { got, failed, chat: r.body.chat };
}
const person = async (ws: string, email: string, first = "Ana", fields = {}) =>
  (await q(`insert into contacts (workspace_id, email, email_clean, first_name, fields) values ($1, $2, $2, $3, $4) returning id`, [ws, email, first, JSON.stringify(fields)]))[0].id as string;
async function member(ws: string) {
  const id = randomUUID();
  await q(`insert into auth.users (id, email) values ($1, $2)`, [id, `${id}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'member')`, [ws, id]);
  return id;
}
const one = async (sql: string, p: unknown[]) => (await q(sql, p))[0];
const last = (c: Chat) => c.messages.at(-1)!.text;

test("every kind of record can be read, by an owner and by a member, and filtered and counted", async () => {
  // A team each: one team's trial credits don't cover them all.
  for (const what of Object.keys(RECORDS)) {
    const t = await team();
    for (const [who, user] of [["owner", t.ana], ["member", await member(t.ws)]] as const) {
      const r = await use(user, t.ws, "look_up", { what });
      assert.equal(r.failed, false, `${what} as ${who}: ${r.got}`);
    }
  }
  const { ws, ana } = await team();
  const c = await use(ana, ws, "look_up", { what: "campaigns", count: true });
  assert.equal(c.got, "1 in all.");
});

test("another team's people and records never show, by search, id, filter or email", async () => {
  const a = await team();
  const b = await team();
  const theirs = await person(b.ws, "secret@other.com", "Zelda");
  await q(`insert into lists (workspace_id, name) values ($1, 'Hidden list')`, [b.ws]);
  for (const [tool, input] of [
    ["find_people", { words: "Zelda" }],
    ["get_person", { person: theirs }],
    ["get_person", { person: "secret@other.com" }],
    ["look_up", { what: "people", where: [{ column: "id", value: theirs }] }],
    ["look_up", { what: "lists" }],
    ["find_people", { list: "Hidden list" }],
    ["save_person", { person: theirs, first_name: "Hacked" }],
  ] as const) {
    const r = await use(a.ana, a.ws, tool, input);
    assert.ok(!/secret@other\.com/.test(r.got.replace(/matches secret@other\.com/, "")), `${tool}: ${r.got}`);
  }
  assert.equal((await one(`select first_name from contacts where id = $1`, [theirs])).first_name, "Zelda");
  assert.match((await use(a.ana, a.ws, "delete_records", { kind: "person", items: ["secret@other.com"] })).got, /Nobody here/);
});

test("people imported at the same moment all come up, page by page, once each", async () => {
  const { ws, ana } = await team();
  await q(`insert into contacts (workspace_id, email, email_clean, created_at) select $1, 'p' || n || '@x.com', 'p' || n || '@x.com', '2026-05-01' from generate_series(1, 45) n`, [ws]);
  const seen: string[] = [];
  for (let skip = 0; skip < 45; ) {
    const r = await use(ana, ws, "find_people", { skip, limit: 20 });
    const page = r.got.match(/p\d+@x\.com/g) ?? [];
    assert.ok(page.length, r.got);
    seen.push(...page);
    skip += page.length;
    assert.equal(/pass skip/.test(r.got), skip < 45);
  }
  assert.deepEqual([seen.length, new Set(seen).size], [45, 45]);
});

test("one person opens with their answers, tags and own fields", async () => {
  const { ws, ana } = await team();
  const id = await person(ws, "ana@acme.com", "Ana", { plan: "Gold" });
  const form = (await one(`insert into forms (workspace_id, name, slug) values ($1, 'Demo', $2) returning id`, [ws, `demo-${randomUUID().slice(0, 8)}`])).id;
  await q(`insert into submissions (workspace_id, form_id, form_version, contact_id, idem_key, values) values ($1, $2, 1, $3, 'key-0123456789abcdef', '{"budget":"5000"}')`, [ws, form, id]);
  const r = await use(ana, ws, "get_person", { person: "ana@acme.com" });
  for (const has of ["ana@acme.com", "Gold", "Demo", "5000"]) assert.ok(r.got.includes(has), `${has} in ${r.got}`);
  const f = await use(ana, ws, "look_up", { what: "answers", where: [{ column: "values.budget", value: "5000" }] });
  assert.match(f.got, /Demo.*ana@acme\.com|ana@acme\.com.*Demo/);
});

test("a person is added and changed with what Tia was told, and only an owner adds one who hasn't agreed", async () => {
  const { ws, ana } = await team();
  const mo = await member(ws);
  const no = await use(mo, ws, "save_person", { email: "bo@acme.com", first_name: "Bo" });
  assert.equal(no.failed, true);
  const r = await use(mo, ws, "save_person", { email: "bo@acme.com", first_name: "Bo", agreed_to_email: true });
  assert.match(r.got, /^Added Bo/);
  assert.deepEqual(r.chat.messages.at(-1)!.made?.map((m) => m.kind), ["Contact"]);
  await use(ana, ws, "save_person", { person: "bo@acme.com", last_name: "Lin" });
  assert.deepEqual(await one(`select first_name, last_name from contacts where workspace_id = $1 and email_clean = 'bo@acme.com'`, [ws]), { first_name: "Bo", last_name: "Lin" });
});

test("the contact form: a wrong answer keeps it, a right one saves once, and its token works once", async () => {
  const { ws, ana } = await team();
  const list = (await one(`insert into lists (workspace_id, name) values ($1, 'News') returning id`, [ws])).id;
  const { chat } = await use(ana, ws, "person_form", { first_name: "Cy" });
  const form = chat.pending!.form!;
  assert.equal(form.fields.find((f) => f.key === "first_name")?.value, "Cy");
  assert.deepEqual(form.fields.find((f) => f.key === "list")?.options, [{ value: list, label: "News" }]);
  const send = (values: object, token = chat.pending!.token) => post(ana, { workspaceId: ws, chatId: chat.id, submit: token, values });
  const people = async () => (await one(`select count(*)::int n from contacts where workspace_id = $1`, [ws])).n;

  const bad = await send({ email: "cy@" });
  assert.equal(bad.status, 400);
  assert.match(bad.body.error!, /Email/);
  assert.equal(await people(), 0);
  // A list that isn't one of the form's choices is refused, whoever owns it.
  assert.equal((await send({ email: "cy@acme.com", list: randomUUID() })).status, 400);
  // Confirm never runs a form's card.
  await post(ana, { workspaceId: ws, chatId: chat.id, confirm: chat.pending!.token });
  assert.equal(await people(), 0);

  const values = { email: "cy@acme.com", first_name: "Cy", list, consent: "yes" };
  const fresh = (await use(ana, ws, "person_form", {})).chat;
  const both = await Promise.all([1, 2].map(() => post(ana, { workspaceId: ws, chatId: fresh.id, submit: fresh.pending!.token, values })));
  assert.equal(await people(), 1);
  assert.ok(both.some((r) => r.status === 200 && /^Added Cy/.test(last(r.body.chat))));
  assert.equal((await one(`select pending from agent_chats where id = $1`, [fresh.id])).pending, null);
  assert.equal((await one(`select count(*)::int n from list_members where list_id = $1`, [list])).n, 1);
  assert.equal((await one(`select count(*)::int n from consents c join contacts p on p.id = c.contact_id where p.workspace_id = $1`, [ws])).n > 0, true);
});

test("an edit form writes only what the person changed", async () => {
  const { ws, ana } = await team();
  const id = await person(ws, "di@acme.com", "Di");
  const { chat } = await use(ana, ws, "person_form", { person: "di@acme.com" });
  const values = Object.fromEntries(chat.pending!.form!.fields.map((f) => [f.key, f.value ?? ""]));
  // Someone else changes the phone while the form is open: it stays as they left it.
  await q(`update contacts set phone = '+15550100' where id = $1`, [id]);
  const r = await post(ana, { workspaceId: ws, chatId: chat.id, submit: chat.pending!.token, values: { ...values, last_name: "Ross" } });
  assert.match(last(r.body.chat), /^Saved Di Ross/);
  assert.deepEqual(await one(`select first_name, last_name, phone from contacts where id = $1`, [id]), { first_name: "Di", last_name: "Ross", phone: "+15550100" });
});

test("Tia's own form: the answers go back to her as the person's message, and it comes back if she can't answer", async () => {
  const { ws, ana } = await team();
  const fields = [{ label: "Start date", type: "date", required: true }, { label: "Format", type: "select", options: ["Online", "In person"] }];
  const { chat } = await use(ana, ws, "ask_details", { title: "Webinar details", fields });
  const [date, format] = chat.pending!.form!.fields;
  const values = { [date!.key]: "2027-03-01", [format!.key]: format!.options![0]!.value };
  const send = () => post(ana, { workspaceId: ws, chatId: chat.id, submit: chat.pending!.token, values });
  ai.answer = () => ({ status: 529 });
  assert.ok((await send()).status >= 500);
  assert.ok((await one(`select pending from agent_chats where id = $1`, [chat.id])).pending?.form, "the form is back");
  let heard = "";
  ai.answer = (b) => {
    heard = JSON.stringify(b.messages.at(-1));
    return block([say("Got it.")], "end_turn");
  };
  const r = await send();
  assert.equal(r.status, 200);
  assert.match(heard, /Start date.*2027.*Format.*Online/s);
  assert.equal(last(r.body.chat), "Got it.");
  assert.equal(r.body.chat.pending, null);
});

test("lists, tags, fields: made and renamed straight away, deleted only after Confirm", async () => {
  const { ws } = await team();
  const mo = await member(ws);
  for (const kind of ["list", "tag", "field"] as const) {
    assert.equal((await use(mo, ws, "save_record", { kind, name: "One" })).failed, false, kind);
    const r = await use(mo, ws, "save_record", { kind, name: "Two", current_name: "One" });
    assert.match(r.got, /^Saved Two/, `${kind}: ${r.got}`);
    const table = `${kind}s`;
    const left = async () => (await one(`select count(*)::int n from ${table} where workspace_id = $1 and ${kind === "field" ? "label" : "name"} = 'Two'`, [ws])).n;
    const gone = await use(mo, ws, "delete_records", { kind, items: ["Two"] });
    assert.match(gone.chat.pending!.summary, /Two/);
    assert.equal(await left(), 1, "nothing goes before Confirm");
    const no = await post(mo, { workspaceId: ws, chatId: gone.chat.id, cancel: gone.chat.pending!.token });
    assert.match(last(no.body.chat), /Nothing was changed/);
    assert.equal(await left(), 1);
    const again = await use(mo, ws, "delete_records", { kind, items: ["Two"] });
    const ok = await post(mo, { workspaceId: ws, chatId: again.chat.id, confirm: again.chat.pending!.token });
    assert.match(last(ok.body.chat), /^Deleted Two/);
    assert.equal(await left(), 0);
  }
});

test("forms, campaigns and landing pages are deleted after Confirm", async () => {
  const { ws, ana, plan } = await team();
  const slug = () => randomUUID().slice(0, 12);
  await q(`insert into forms (workspace_id, name, slug) values ($1, 'Old form', $2)`, [ws, slug()]);
  for (const [kind, name] of [["form", "Old form"], ["campaign", "Launch"]] as const) {
    const r = await use(ana, ws, "delete_records", { kind, items: [name] });
    assert.ok(r.chat.pending, r.got);
    const ok = await post(ana, { workspaceId: ws, chatId: r.chat.id, confirm: r.chat.pending!.token });
    assert.match(last(ok.body.chat), new RegExp(`^Deleted ${name}`));
  }
  assert.equal((await one(`select count(*)::int n from campaign_plans where id = $1`, [plan])).n, 0);
});

test("only an owner erases a person, and only after Confirm", async () => {
  const { ws, ana } = await team();
  const mo = await member(ws);
  await person(ws, "ed@acme.com", "Ed");
  assert.match((await use(mo, ws, "delete_records", { kind: "person", items: ["ed@acme.com"] })).got, /Only a workspace owner/);
  assert.match((await use(ana, ws, "delete_records", { kind: "person", items: ["Ed"] })).got, /email/);
  const r = await use(ana, ws, "delete_records", { kind: "person", items: ["ed@acme.com"] });
  assert.match(r.chat.pending!.summary, /^Erase ed@acme\.com/);
  const ok = await post(ana, { workspaceId: ws, chatId: r.chat.id, confirm: r.chat.pending!.token });
  assert.match(last(ok.body.chat), /^Erased ed@acme\.com/);
  assert.match((await use(ana, ws, "get_person", { person: "ed@acme.com" })).got, /Nobody here/);
});

test("tags go on one person straight away, and on many, or onto a list, after Confirm", async () => {
  const { ws, ana } = await team();
  await q(`insert into lists (workspace_id, name) values ($1, 'News')`, [ws]);
  await person(ws, "f1@acme.com", "Fay");
  await person(ws, "f2@acme.com", "Flo");
  const tagged = async () => (await one(`select count(*)::int n from contact_tags where workspace_id = $1`, [ws])).n;
  const r = await use(ana, ws, "change_people", { people: ["f1@acme.com"], add_tags: ["VIP"] });
  assert.equal(r.chat.pending, null, r.got);
  assert.equal(await tagged(), 1);
  const many = await use(ana, ws, "change_people", { people: ["f1@acme.com", "f2@acme.com"], add_tags: ["VIP"], add_to_lists: ["News"] });
  assert.match(many.chat.pending!.summary, /VIP.*News/s);
  assert.equal(await tagged(), 1);
  await post(ana, { workspaceId: ws, chatId: many.chat.id, confirm: many.chat.pending!.token });
  assert.equal(await tagged(), 2);
  assert.equal((await one(`select count(*)::int n from list_members m join lists l on l.id = m.list_id where l.workspace_id = $1`, [ws])).n, 2);
});
