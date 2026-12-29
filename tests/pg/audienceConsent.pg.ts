// Opt-outs reach the person whatever way they came in (supabase/migrations/264_audience_fixes.sql): an unsubscribe a
// tool has under another spelling, an address with a character that shows as nothing, someone merged into another
// contact, and a filter whose field was deleted.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { MOVERS } from "../../src/lib/sources/moves.ts";
import { connectorFor } from "../../src/lib/sources/registry.ts";
import { deps, runHooks, runMove, type RunOpts } from "../../src/lib/sources/run.ts";
import { app, as, bring, draft, idOf, optOut, pool, q, reached, rpc, send, space, type Space } from "./audienceKit.ts";

after(() => pool.end());
const clean: RunOpts["clean"] = async () => ({ custom: [] }) as never;
// "Used in: Emailable" matches; "Field not found" doesn't. https://regex101.com/?regex=used%20in%3A%20Emailable&testString=used%20in%3A%20Emailable
const USED_IN = /used in: Emailable/;
const ZERO_WIDTH = "​";
const fieldRule = (key: string) => ({ groups: [{ match: "all", exclude: true, conds: [{ kind: "field", op: "is", key, value: "yes" }] }] });
const suppressed = async (s: Space) => (await q(`select email_clean from suppressions where workspace_id = $1 order by 1`, [s.ws])).map((r) => r.email_clean as string);

test("a move's unsubscribes reach people however the tool spells their address", async () => {
  const s = await space();
  const id = await app(s, "mailchimp");
  await bring(s, [{ email: "Jane.Doe@gmail.com" }, { email: "ana+news@acme.io" }]);
  const members = [
    { email_address: "Jane.Doe@gmail.com", status: "unsubscribed" },
    { email_address: "ana+news@acme.io", status: "unsubscribed" },
    { email_address: "New.Person@gmail.com", status: "subscribed" },
  ];
  const lists = [{ id: "l1", name: "News", stats: { member_count: members.length } }];
  const fetcher = (async (u: string | URL) => Response.json(String(u).includes("/members") ? { members, total_items: members.length } : { lists })) as typeof fetch;
  const o: RunOpts = { rpc, clean, fetcher, sleep: async () => {} };
  const found = await MOVERS.mailchimp!.found((await deps(o, id))!.ctx);
  await runMove(o, await as(s.owner, `select move_start($1, $2, $3) v`, [s.ws, id, JSON.stringify(found)]));
  assert.ok((await suppressed(s)).includes("janedoe@gmail.com"));
  assert.deepEqual(await reached(s), ["newperson@gmail.com"]);
  // One contact each, shown as the tool has it.
  const people = await q(`select email, email_clean from contacts where workspace_id = $1 order by email_clean`, [s.ws]);
  assert.deepEqual(people.map((p) => p.email_clean), ["ana@acme.io", "janedoe@gmail.com", "newperson@gmail.com"]);
  assert.equal(people.at(-1)!.email, "new.person@gmail.com");
});

test("an app's opt-out blocks the person, and its yes doesn't make a second contact of them", async () => {
  const s = await space();
  const id = await app(s, "shopify");
  const hook = async (n: number, state: string) => {
    const events = connectorFor("shopify")!.parse!({ id: 1, email: "Jane.Doe@gmail.com", email_marketing_consent: { state } }, new Headers({ "x-shopify-topic": "customers/update", "x-shopify-webhook-id": `w${n}` }));
    await q(`select hook_stage_many($1, $2)`, [id, JSON.stringify(events.map((e) => ({ dedupe: e.dedupe, body: e })))]);
    await runHooks({ rpc, clean }, id);
  };
  await bring(s, [{ email: "Jane.Doe@gmail.com" }]);
  await hook(1, "unsubscribed");
  assert.ok((await suppressed(s)).includes("janedoe@gmail.com"));
  await hook(2, "subscribed");
  assert.deepEqual(await reached(s), []);
  assert.equal((await q(`select 1 from contacts where workspace_id = $1`, [s.ws])).length, 1);
});

test("an invisible character doesn't make a second person of someone who left", async () => {
  const s = await space();
  const jane = `jane@${s.tag}.io`;
  await bring(s, [{ email: jane }]);
  await optOut(s, jane);
  await bring(s, [{ email: ZERO_WIDTH + jane }]);
  assert.deepEqual(await reached(s), []);
  assert.equal((await q(`select 1 from contacts where workspace_id = $1`, [s.ws])).length, 1);
  assert.equal((await q(`select email_block_clean($1) v`, [`${ZERO_WIDTH}ja­ne@${s.tag}.io`]))[0]!.v, jane);
});

test("a merge keeps the opt-out of either person, even with a newer yes", async () => {
  const s = await space();
  const [old, now] = [`old@${s.tag}.io`, `new@${s.tag}.io`];
  await bring(s, [{ email: old }]);
  const sent = await draft(s);
  await send(s, sent);
  await q(`select email_unsubscribe(id, 'all') from email_messages where email_id = $1`, [sent]);
  await bring(s, [{ email: now }]);
  assert.deepEqual(await reached(s), [now]);
  const kept = await idOf(s, now);
  await as(s.owner, `select contacts_merge($1, $2) v`, [kept, await idOf(s, old)]);
  assert.deepEqual(await reached(s), []);
  assert.equal((await q(`select status from consents where contact_id = $1 and channel = 'email' order by at desc, id desc limit 1`, [kept]))[0]!.status, "withdrawn");
});

test("a merge of two people who said yes changes nothing", async () => {
  const s = await space();
  const [a, b] = [`a@${s.tag}.io`, `b@${s.tag}.io`];
  await bring(s, [{ email: a }, { email: b }]);
  await as(s.owner, `select contacts_merge($1, $2) v`, [await idOf(s, a), await idOf(s, b)]);
  assert.deepEqual(await reached(s), [a]);
});

test("a field a filter uses can't be deleted, and a filter on a missing field doesn't send", async () => {
  const s = await space();
  const key = await as(s.owner, `select audience_field_save($1, null, 'Do not email', 'text', null) v`, [s.ws]);
  await bring(s, [{ email: `ok@${s.tag}.io` }, { email: `vip@${s.tag}.io`, fields: { [key]: "yes" } }]);
  assert.deepEqual(await reached(s, fieldRule(key)), [`ok@${s.tag}.io`]);
  const seg = await as(s.owner, `select audience_segment_save($1, null, 'Emailable', $2) v`, [s.ws, fieldRule(key)]);
  const remove = () => as(s.owner, `select audience_field_delete($1, $2, (select count(*)::int from contacts where workspace_id = $1 and fields ? $2)) v`, [s.ws, key]);
  await assert.rejects(remove, USED_IN);
  await q(`delete from segments where id = $1`, [seg]);
  const waiting = await draft(s, fieldRule(key));
  await assert.rejects(remove);
  await q(`delete from emails where id = $1`, [waiting]);
  await remove();
  // A draft saved before the field went: nobody gets it rather than everybody.
  const late = await draft(s);
  await send(s, late, fieldRule(key)).catch(() => {});
  assert.equal((await q(`select 1 from email_messages where email_id = $1`, [late])).length, 0);
});
