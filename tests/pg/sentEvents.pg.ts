// What happens after an email goes, on a real database (258_sent_links_events.sql): a sent email's links stay its own
// after an edit, an event that beats the worker's note of the send still counts, and a cc that bounces blocks only itself.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import pg from "pg";
import type { Outgoing } from "../../src/lib/email/provider.ts";
import { readToken } from "../../src/lib/email/track.ts";
import type { Job } from "../../src/lib/jobs.ts";
import { send, type Sender } from "../../worker-intel/jobs/email.ts";
import { pgRpc } from "../../worker-intel/rpc.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const pool = new pg.Pool({ connectionString: url, max: 4 });
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
const one = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await q(sql, p))[0] as T;
after(() => pool.end());

const SECRET = "s".repeat(40);
const OLD = ["https://acme.com/order"];
const NEW = ["https://acme.com/sale", "https://acme.com/order"];
const html = (links: string[]) => links.map((l) => `<a href="${l}">x</a>`).join("");

async function setup(links = OLD) {
  const ws = randomUUID();
  const dom = `e${ws.slice(0, 8)}.com`;
  await q(`insert into workspaces (id, name) values ($1, 'Events')`, [ws]);
  await q(`insert into workspace_billing (workspace_id, plan) values ($1, 'scale')`, [ws]);
  await q(`insert into sending_domains (workspace_id, domain, mail_from, tracking_host, status) values ($1, $2, $3, $4, 'verified')`, [ws, dom, `bounce.${dom}`, `t.${dom}`]);
  await q(`insert into send_settings (workspace_id, from_name, from_email, address, quiet_start, quiet_end) values ($1, 'Events', $2, '14 Elm St', 0, 0)`, [ws, `hi@${dom}`]);
  const { id: email } = await one<{ id: string }>(`insert into emails (workspace_id, name, kind, subject, preheader, html, text, links, status, marketing, slug) values ($1, 'Receipt', 'transactional', 'Receipt', '', $2, 'x', $3, 'draft', false, 'receipt') returning id`, [ws, html(links), links]);
  return { ws, email };
}
type S = Awaited<ReturnType<typeof setup>>;
const put = async (s: S, opts: object = {}, to = "ana@example.com") => (await one<{ r: { id: string; status: string } }>(`select transactional_send_v2($1, $2, $3, '{}', $4, null, $5, null) r`, [s.ws, s.email, to, randomUUID(), opts])).r;
const edit = (s: S, links: string[]) => q(`update emails set html = $2, links = $3 where id = $1`, [s.email, html(links), links]);
/** One round of the worker. `during` runs while the provider has the email and the worker hasn't noted its id. */
async function run(ws: string, during?: (m: Outgoing, id: string) => Promise<void>) {
  const sent: (Outgoing & { id: string })[] = [];
  const sender: Sender = {
    send: async (m) => {
      const id = `p-${randomUUID()}`;
      sent.push({ ...m, id });
      await during?.(m, id);
      return id;
    },
    keyed: () => false,
  };
  const job: Job = { id: randomUUID(), workspace_id: ws, kind: "send", key: ws, payload: {}, attempts: 1, max_attempts: 3 };
  await send(pgRpc(pool), { sender, base: "https://app.test", secret: SECRET, roundMs: 2_000, sleep: async () => {} })(job, new AbortController().signal);
  return sent;
}
const event = async (e: object) => (await one<{ r: string }>(`select email_event_apply($1) r`, [{ event_id: randomUUID(), ...e }])).r;
const row = (id: string) => one<{ status: string; provider_id: string | null; bounced: string | null; attempts: number }>(`select status, provider_id, bounced, attempts from email_messages where id = $1`, [id]);
const blocked = async (ws: string) => (await q(`select email_clean e, reason r from suppressions where workspace_id = $1 order by 1`, [ws])).map((x) => `${x.e} ${x.r}`);
/** Where each link of an email as it was sent opens now. */
const opens = (m: Outgoing) =>
  Promise.all([...m.html.matchAll(/\/c\/([^"]+)"/g)].map(async (x) => {
    const t = readToken(x[1]!, SECRET)!;
    return (await one<{ u: string | null }>(`select email_click($1, $2, true) u`, [t.message, t.link])).u;
  }));

test("an email already sent opens the links it went out with, whatever the email says now", async () => {
  const s = await setup();
  await put(s);
  await put(s, {}, "leo@example.com");
  const [first, second] = await run(s.ws);
  await edit(s, NEW);
  await put(s, {}, "sam@example.com");
  const [later] = await run(s.ws);
  assert.deepEqual([await opens(first!), await opens(second!), await opens(later!)], [OLD, OLD, NEW]);
  await edit(s, []);
  assert.deepEqual([await opens(first!), await opens(later!)], [OLD, NEW], "and after every link is taken out");
  assert.equal((await q(`select 1 from email_link_sets where email_id = $1`, [s.email])).length, 2, "each different list is kept once");
});

test("a scheduled email takes the links it has when it goes", async () => {
  const s = await setup();
  await put(s);
  await edit(s, NEW);
  assert.deepEqual(await opens((await run(s.ws))[0]!), NEW);
});

test("a send from before opens the email's links, as it did", async () => {
  const s = await setup();
  const { id } = await put(s);
  await run(s.ws);
  await q(`update email_messages set link_set = null where id = $1`, [id]);
  await edit(s, NEW);
  assert.equal((await one<{ u: string }>(`select email_click($1, 0, true) u`, [id])).u, NEW[0]);
  assert.equal((await one<{ u: string | null }>(`select email_click($1, 9, true) u`, [id])).u, null);
});

test("a finished email and one with no links go out as before", async () => {
  const s = await setup([]);
  await put(s);
  await put(s, { subject: "Hi", body: { html: html(OLD), text: "x" } });
  const sent = await run(s.ws);
  assert.equal(sent.length, 2);
  assert.ok(sent.some((m) => m.html === html(OLD)));
  assert.equal((await q(`select 1 from email_link_sets where email_id = $1`, [s.email])).length, 0);
});

test("an event that comes before the worker notes the send still counts, and nothing goes twice", async () => {
  for (const [kind, status] of [["delivered", "delivered"], ["bounced", "bounced"], ["complained", "complained"]]) {
    const s = await setup();
    const { id } = await put(s);
    const sent = await run(s.ws, async (m, pid) => assert.equal(await event({ kind, provider_id: pid, message_id: m.tags.message }), "ok"));
    assert.deepEqual(await row(id), { status, provider_id: sent[0]!.id, bounced: kind === "bounced" ? "hard" : null, attempts: 1 });
    assert.deepEqual(await blocked(s.ws), kind === "delivered" ? [] : [`ana@example.com ${kind}`]);
    assert.equal((await run(s.ws)).length, 0);
  }
});

test("a flaky send: the first try's bounce arrives while it waits for another, or during it", async () => {
  const s = await setup();
  const { id } = await put(s, { retry_unclear: true });
  await q(`update email_messages set status = 'queued', attempts = 1 where id = $1`, [id]);
  const sent = await run(s.ws, async () => void (await event({ kind: "bounced", provider_id: `first-${id}`, message_id: id })));
  assert.equal(sent.length, 1);
  assert.deepEqual([(await row(id)).status, await blocked(s.ws)], ["bounced", ["ana@example.com bounced"]]);
  const w = await setup();
  const { id: waiting } = await put(w, { retry_unclear: true });
  await q(`update email_messages set status = 'queued', attempts = 1 where id = $1`, [waiting]);
  assert.equal(await event({ kind: "bounced", provider_id: `p-${waiting}`, message_id: waiting }), "ok");
  assert.deepEqual([(await run(w.ws)).length, (await row(waiting)).status, await blocked(w.ws)], [0, "bounced", ["ana@example.com bounced"]], "no other try to an address that's gone");
});

test("an event for someone else's email changes nothing", async () => {
  const s = await setup();
  const { id } = await put(s);
  await run(s.ws);
  assert.equal(await event({ kind: "delivered", provider_id: "not-this-one", message_id: id }), "unknown_message");
  assert.equal(await event({ kind: "bounced", provider_id: "nothing", message_id: randomUUID() }), "unknown_message");
  assert.equal(await event({ kind: "bounced", provider_id: "nothing", message_id: "not-an-id" }), "unknown_message");
  assert.equal(await event({ kind: "bounced", provider_id: "nothing" }), "unknown_message");
  assert.equal((await row(id)).status, "sent");
});

test("a dead cc blocks the cc, and the person it was sent to still gets their emails", async () => {
  const s = await setup();
  const { id } = await put(s, { cc: ["Old@acme.com"], bcc: ["files@acme.com"] });
  const [m] = await run(s.ws);
  const e = (o: object) => event({ provider_id: m!.id, ...o });
  assert.equal(await e({ kind: "delivered", recipients: ["files@acme.com"] }), "ok");
  assert.equal((await row(id)).status, "sent", "a copy arriving isn't the email arriving");
  assert.equal(await e({ kind: "bounced", bounce: "hard", recipients: ["old@acme.com"] }), "ok");
  for (let i = 0; i < 3; i++) await e({ kind: "bounced", bounce: "soft", recipients: ["files@acme.com"] });
  assert.equal((await row(id)).status, "sent");
  assert.deepEqual(await blocked(s.ws), ["old@acme.com bounced"]);
  assert.equal(await e({ kind: "bounced", bounce: "soft", recipients: ["ana@example.com"] }), "ok");
  assert.deepEqual(await blocked(s.ws), ["old@acme.com bounced"], "the copies' soft bounces aren't the person's");
  assert.equal((await put(s)).status, "queued");
});

test("a complaint from a cc blocks the cc; when the person is named too, the person", async () => {
  const s = await setup();
  await put(s, { cc: ["leo@acme.com"] });
  await put(s, { cc: ["sam@acme.com"], optional: true }, "tip@example.com");
  const sent = await run(s.ws);
  const of = (to: string) => sent.find((m) => m.to === to)!.id;
  await event({ kind: "complained", provider_id: of("ana@example.com"), recipients: ["leo@acme.com"] });
  await event({ kind: "complained", provider_id: of("tip@example.com"), recipients: ["sam@acme.com", "tip@example.com"] });
  assert.deepEqual(await blocked(s.ws), ["leo@acme.com complained", "tip@example.com unsubscribed"]);
});

test("everyone bounced, an address we don't know, and no address at all: the person is blocked, as before", async () => {
  for (const recipients of [["ana@example.com", "old@acme.com"], ["ana+forward@example.com"], undefined]) {
    const s = await setup();
    const { id } = await put(s, { cc: ["old@acme.com"] });
    const [m] = await run(s.ws);
    await event({ kind: "bounced", bounce: "hard", provider_id: m!.id, ...(recipients ? { recipients } : {}) });
    assert.equal((await row(id)).status, "bounced");
    assert.deepEqual(await blocked(s.ws), ["ana@example.com bounced", ...(recipients?.length === 2 ? ["old@acme.com bounced"] : [])]);
  }
});
