// Salesforce is the boss and nothing is written twice (supabase/migrations/237_salesforce_safety.sql,
// docs/salesforce-import-plan.md step 1), on a real database against a fake org that keeps its records: slow answers,
// two workers at once, values a rep typed, opt-outs both ways, records held back, and who goes out as a new Lead.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { crmSync } from "../../worker-intel/jobs/crmSync.ts";
import { deps, runActivity, runPull, runPush } from "../../src/lib/sources/run.ts";
import { push, type PushOutcome } from "../../src/lib/sources/sync.ts";
import type { PushOptions } from "../../src/lib/sources/types.ts";
import { blocked, BOX, contact, edit, logOf, newHost, opts, optOut, Org, person, pool, q, rpc, source, SYNC, workspace } from "./fakeSalesforce.ts";

after(() => pool.end());

const SERVER_ERROR = 503;
const FAR_FUTURE = "2 days";
const LOOK_MS = 40;
const slow = () => {
  throw new Error("The operation was aborted due to timeout");
};
/** The claims a lost create left behind run out, as they do 10 minutes later. */
const later = (src: string) => q(`update crm_creates set at = at - interval '11 minutes' where source_id = $1`, [src]);
async function start(settings: object = SYNC) {
  const { ws, owner } = await workspace();
  return { ws, owner, src: await source(ws, settings), org: new Org() };
}
/** One form fill sent to Salesforce, with the form's own rules. */
async function form(s: { src: string; org: Org }, id: string, options: PushOptions) {
  const outcome = new Map<string, PushOutcome>();
  await push((await deps(opts(s.org), s.src))!, { ids: [id], force: true, outcome, options: { owner: "keep", create: "Lead", ...options } });
  return outcome.get(id);
}
async function asOwner(owner: string, sql: string, p: unknown[]) {
  const c = await pool.connect();
  try {
    await c.query(`select set_config('request.jwt.claim.sub', $1, false)`, [owner]);
    return (await c.query(sql, p)).rows;
  } finally {
    await c.query(`select set_config('request.jwt.claim.sub', '', false)`);
    c.release();
  }
}

// Nothing twice ---------------------------------------------------------------------------------------------------

test("a slow answer never makes a second Lead", async () => {
  const s = await start();
  await person(s.ws, "ana@fern.io", { last_name: "Diaz" });
  s.org.after = (c) => (c.method === "POST" ? slow() : undefined);
  await runPull(opts(s.org), s.src).catch(() => null);
  await runPull(opts(s.org), s.src).catch(() => null);
  assert.equal(s.org.of("Lead").length, 1);
  assert.equal((await q(`select 1 from source_links where source_id = $1 and external_id = $2 and deleted_at is null`, [s.src, s.org.of("Lead")[0]!.Id])).length, 1, "the Lead it made is linked");
});

test("a create that never landed goes out once Salesforce is back", async () => {
  const s = await start();
  await person(s.ws, "ana@fern.io");
  let down = true;
  s.org.hook = (c) => (c.method === "POST" && down ? new Response("{}", { status: SERVER_ERROR }) : undefined);
  await runPush(opts(s.org), s.src);
  down = false;
  await runPush(opts(s.org), s.src);
  assert.equal(s.org.of("Lead").length, 0, "it could still land, so nothing is sent yet");
  await later(s.src);
  await runPush(opts(s.org), s.src);
  assert.equal(s.org.of("Lead").length, 1);
  await runPush(opts(s.org), s.src);
  assert.equal(s.org.of("Lead").length, 1);
});

test("a Lead that lands after everyone gave up is found, not made again", async () => {
  const s = await start();
  await person(s.ws, "ana@fern.io");
  s.org.hook = (c) => (c.method === "POST" ? slow() : undefined);
  await runPush(opts(s.org), s.src);
  s.org.hook = undefined;
  s.org.add("Lead", { Email: "ana@fern.io", LastName: "[not provided]" });
  await runPush(opts(s.org), s.src);
  assert.equal(s.org.of("Lead").length, 1);
});

test("a form and a sync at the same moment make one Lead", async () => {
  const s = await start();
  const id = await person(s.ws, "ana@fern.io");
  // Every look-up takes a moment, so all three look before any of them has made the Lead.
  s.org.after = (c) => (c.soql ? new Promise((done) => void setTimeout(done, LOOK_MS)) : undefined);
  await Promise.all([form(s, id, {}), runPush(opts(s.org), s.src), runPush(opts(s.org), s.src)]);
  assert.equal(s.org.of("Lead").length, 1);
});

test("a slow answer never makes a second Task", async () => {
  const s = await start();
  const id = await person(s.ws, "ana@fern.io");
  await runPush(opts(s.org), s.src);
  await q(`insert into contact_events (workspace_id, contact_id, kind, source, data) values ($1, $2, 'form.submitted', 'form', '{"form_name": "Demo"}')`, [s.ws, id]);
  s.org.after = (c) => (c.method === "POST" ? slow() : undefined);
  await runActivity(opts(s.org), s.src).catch(() => null);
  await runActivity(opts(s.org), s.src).catch(() => null);
  assert.equal(s.org.of("Task").length, 1);
  assert.deepEqual((await q(`select status from activity_out where source_id = $1`, [s.src])).map((r) => r.status), ["unknown"]);
});

// Salesforce is the boss ------------------------------------------------------------------------------------------

test("a first email match keeps what a rep typed and fills the blanks", async () => {
  const s = await start({ ...SYNC, direction: "out" });
  const lead = s.org.add("Lead", { Email: "ana@fern.io", FirstName: "Anna", LastName: "Diaz-Cole", Title: "VP Sales", Phone: null, Company: "Fern Inc" });
  await person(s.ws, "ana@fern.io", { first_name: "ana", last_name: "diaz", title: "sales", phone: "+14155550100" });
  await runPush(opts(s.org), s.src);
  assert.deepEqual([lead.FirstName, lead.LastName, lead.Title, lead.Phone, lead.Company], ["Anna", "Diaz-Cole", "VP Sales", "+14155550100", "Fern Inc"]);
});

test("a value typed in Salesforce a moment ago is not replaced", async () => {
  const s = await start({ ...SYNC, direction: "out", fields: { title: "both", phone: "sf_unless_empty" } });
  const id = await person(s.ws, "ana@fern.io", { title: "Buyer" });
  await runPush(opts(s.org), s.src);
  const lead = s.org.of("Lead")[0]!;
  // Claritia last saw the title as Buyer and the phone empty.
  s.org.change(lead, { Title: "Chief Buyer", Phone: "+14155550199" });
  await edit(id, { title: "Purchasing", phone: "+14155550100" });
  await runPush(opts(s.org), s.src);
  assert.deepEqual([lead.Title, lead.Phone], ["Chief Buyer", "+14155550199"]);
  // With nobody touching it there, Two-way still sends a change.
  await edit(id, { region: "Texas" });
  await q(`update sources set settings = settings || '{"fields": {"region": "both"}}' where id = $1`, [s.src]);
  await runPush(opts(s.org), s.src);
  assert.equal(lead.State, "Texas");
});

test("Skip leaves a record alone, and Update only fills its blanks", async () => {
  const s = await start({ ...SYNC, direction: "out", fields: { title: "claritia" } });
  const lead = s.org.add("Lead", { Email: "ana@fern.io", LastName: "Diaz", Title: "VP Sales", Phone: null });
  const id = await person(s.ws, "ana@fern.io", { title: "Intern", phone: "+14155550100" });
  assert.equal((await form(s, id, { exists: "never" }))?.externalId, lead.Id);
  assert.deepEqual([lead.Title, lead.Phone, s.org.writes("PATCH").length], ["VP Sales", null, 0]);
  await q(`delete from source_links where source_id = $1`, [s.src]);
  await form(s, id, { exists: "if_empty" });
  assert.deepEqual([lead.Title, lead.Phone], ["VP Sales", "+14155550100"]);
});

test("a converted Lead is written as its Contact, and Leads and Contacts mixed in one batch all save", async () => {
  const s = await start({ ...SYNC, direction: "out", fields: { phone: "claritia" } });
  const people = Array.from({ length: 24 }, (_, i) => `p${i}@fern.io`);
  const made = people.map((Email, i) => s.org.add(i % 2 ? "Lead" : "Contact", { Email, LastName: "Diaz" }));
  await Promise.all(people.map((e, i) => person(s.ws, e, { phone: `+141555501${String(i).padStart(2, "0")}` })));
  await runPush(opts(s.org), s.src);
  assert.ok(made.every((r) => r.Phone), "Salesforce refuses a call that switches types more than 10 times");
  const lead = made[1]!;
  const now = s.org.add("Contact", { Email: lead.Email, LastName: "Diaz" });
  s.org.change(lead, { IsConverted: true, ConvertedContactId: now.Id });
  await edit((await contact(s.ws, "p1@fern.io"))!.id, { phone: "+14155550999" });
  await runPush(opts(s.org), s.src);
  assert.equal(now.Phone, "+14155550999");
});

test("a new Lead carries its company and website, and the stand-in name never comes back", async () => {
  const s = await start();
  const co = (await q(`insert into companies (workspace_id, name, domain) values ($1, 'Fern', 'fern.io') returning id`, [s.ws]))[0]!.id;
  await person(s.ws, "ana@fern.io", { company_id: co });
  await runPull(opts(s.org), s.src);
  const lead = s.org.of("Lead")[0]!;
  assert.deepEqual([lead.Company, lead.Website, lead.LastName], ["Fern", "fern.io", "[not provided]"]);
  await runPull(opts(s.org), s.src);
  assert.equal((await contact(s.ws, "ana@fern.io"))!.last_name, null);
});

test("Claritia always on Company writes a Lead's company, and never a Contact's", async () => {
  const s = await start({ ...SYNC, direction: "out", fields: { company: "claritia" } });
  const co = (await q(`insert into companies (workspace_id, name, domain) values ($1, 'Fern', 'fern.io') returning id`, [s.ws]))[0]!.id;
  const lead = s.org.add("Lead", { Email: "ana@fern.io", LastName: "Diaz", Company: "Old Name" });
  s.org.add("Contact", { Email: "ben@fern.io", LastName: "Okafor", Account: { Name: "Fern Holdings" } });
  await person(s.ws, "ana@fern.io", { company_id: co });
  await person(s.ws, "ben@fern.io", { company_id: co });
  await runPush(opts(s.org), s.src);
  assert.equal(lead.Company, "Fern");
  assert.ok(s.org.writes().every((r) => r.attributes.type === "Lead" || !("Company" in r)));
});

// Opt-outs --------------------------------------------------------------------------------------------------------

test("an unsubscribe here ticks Email Opt Out there, once, whichever way people move", async () => {
  for (const direction of ["both", "out", "in"]) {
    const s = await start();
    await person(s.ws, "ana@fern.io");
    await runPush(opts(s.org), s.src);
    const lead = s.org.of("Lead")[0]!;
    await q(`update sources set settings = settings || $2 where id = $1`, [s.src, JSON.stringify({ direction, objects: { contacts: direction === "in" ? "in" : "both" } })]);
    await optOut(s.ws, "ana@fern.io");
    await runPull(opts(s.org), s.src);
    assert.equal(lead.HasOptedOutOfEmail, true, direction);
    const before = s.org.writes().length;
    await runPull(opts(s.org), s.src);
    assert.equal(s.org.writes().length, before, "nothing is written again");
  }
});

test("someone who already unsubscribed goes in ticked; a bounce is not an opt-out", async () => {
  const s = await start();
  await person(s.ws, "ana@fern.io");
  await person(s.ws, "ben@fern.io");
  await optOut(s.ws, "ana@fern.io");
  await optOut(s.ws, "ben@fern.io", "bounced");
  await runPush(opts(s.org), s.src);
  assert.deepEqual(s.org.of("Lead").map((r) => [r.Email, r.HasOptedOutOfEmail]).sort(), [["ana@fern.io", true], ["ben@fern.io", false]]);
});

test("a ticked consent box never clears an opt-out on either side", async () => {
  const s = await start();
  const lead = s.org.add("Lead", { Email: "ana@fern.io", LastName: "Diaz", HasOptedOutOfEmail: true });
  const id = await person(s.ws, "ana@fern.io");
  await optOut(s.ws, "ana@fern.io");
  await form(s, id, { optIn: true, exists: "if_empty" });
  assert.equal(lead.HasOptedOutOfEmail, true);
  assert.equal(await blocked(s.ws, "ana@fern.io"), "unsubscribed");
});

test("signing up again from their own link unticks Salesforce, and the next read doesn't block them again", async () => {
  const s = await start();
  await person(s.ws, "ana@fern.io");
  await runPush(opts(s.org), s.src);
  await optOut(s.ws, "ana@fern.io");
  await runPull(opts(s.org), s.src);
  const c = await pool.connect();
  await c.query(`begin; select set_config('claritia.resubscribe', 'on', true)`);
  await c.query(`delete from suppressions where workspace_id = $1`, [s.ws]);
  await c.query(`commit`);
  c.release();
  // Salesforce refuses the first time, and the record still says opted out when it's read.
  s.org.refuse = (_, r, method) => (method === "PATCH" && "HasOptedOutOfEmail" in r ? { statusCode: "UNABLE_TO_LOCK_ROW", message: "busy" } : null);
  s.org.change(s.org.of("Lead")[0]!, { Title: "VP" });
  await runPull(opts(s.org), s.src);
  assert.equal(await blocked(s.ws, "ana@fern.io"), null, "a person's own sign-up wins over the old tick");
  s.org.refuse = undefined;
  await q(`update source_links set consent_try_at = now() - $2::interval where source_id = $1`, [s.src, FAR_FUTURE]);
  await runPull(opts(s.org), s.src);
  assert.equal(s.org.of("Lead")[0]!.HasOptedOutOfEmail, false);
  assert.equal(await blocked(s.ws, "ana@fern.io"), null);
});

test("To Salesforce still reads opt-outs, bounces and deletes, and brings nobody in", async () => {
  const s = await start({ ...SYNC, direction: "out", objects: { contacts: "both", companies: "off" } });
  for (const n of ["ana", "ben", "cal"]) await person(s.ws, `${n}@fern.io`, { title: "Buyer" });
  await runPush(opts(s.org), s.src);
  const [ana, ben, cal] = ["ana", "ben", "cal"].map((n) => s.org.of("Lead").find((r) => r.Email === `${n}@fern.io`)!);
  s.org.change(ana!, { HasOptedOutOfEmail: true, Title: "Chief" });
  s.org.change(ben!, { EmailBouncedReason: "550 no such user" });
  s.org.change(cal!, { IsDeleted: true });
  s.org.add("Lead", { Email: "new@acme.com", LastName: "New" });
  await q(`select sources_due()`);
  assert.ok((await q(`select 1 from jobs where workspace_id = $1 and kind = 'crm_sync_in'`, [s.ws])).length, "the cron queues the read");
  await runPull(opts(s.org), s.src);
  assert.deepEqual([await blocked(s.ws, "ana@fern.io"), await blocked(s.ws, "ben@fern.io")], ["unsubscribed", "bounced"]);
  assert.equal((await contact(s.ws, "ana@fern.io"))!.title, "Buyer", "no field comes in");
  assert.equal(await contact(s.ws, "new@acme.com"), undefined);
  assert.equal((await q(`select 1 from source_links where source_id = $1 and external_id = $2 and deleted_at is null`, [s.src, cal!.Id])).length, 0);
  // Two-way later still reads everyone from the start.
  await q(`update sources set settings = settings || '{"direction": "both"}' where id = $1`, [s.src]);
  await runPull(opts(s.org), s.src);
  assert.ok(await contact(s.ws, "new@acme.com"));
});

test("a Lead that lost its email and opted out still stops the emails", async () => {
  const s = await start();
  await person(s.ws, "ana@fern.io");
  await runPush(opts(s.org), s.src);
  s.org.change(s.org.of("Lead")[0]!, { Email: null, HasOptedOutOfEmail: true });
  await runPull(opts(s.org), s.src);
  assert.equal(await blocked(s.ws, "ana@fern.io"), "unsubscribed");
});

// Do not sync -----------------------------------------------------------------------------------------------------

test("a ticked record is never written, linked or not, and a read-only box counts", async () => {
  const s = await start({ ...SYNC, direction: "out" });
  s.org.fields = [{ name: BOX, updateable: false, createable: false }];
  const lead = s.org.add("Lead", { Email: "ana@fern.io", LastName: "Diaz", [BOX]: true });
  const id = await person(s.ws, "ana@fern.io", { title: "Buyer" });
  await runPush(opts(s.org), s.src);
  assert.deepEqual([s.org.writes().length, s.org.of("Lead").length, lead.Title], [0, 1, undefined]);
  assert.ok((await form(s, id, {}))?.skipped);
  assert.ok((await logOf(s.src)).some((r) => r.action === "skip" && r.reason === "do_not_sync"));

  // Ticked after it was linked, before any read.
  await person(s.ws, "ben@fern.io");
  await runPush(opts(s.org), s.src);
  s.org.change(s.org.of("Lead").find((r) => r.Email === "ben@fern.io")!, { [BOX]: true });
  const before = s.org.writes().length;
  await edit((await contact(s.ws, "ben@fern.io"))!.id, { title: "Buyer" });
  await optOut(s.ws, "ben@fern.io");
  await runPush(opts(s.org), s.src);
  assert.equal(s.org.writes().length, before);
});

test("held-back records stay held back when the box can't be read", async () => {
  const s = await start();
  s.org.fields = [{ name: BOX }];
  const lead = s.org.add("Lead", { Email: "ana@fern.io", LastName: "Diaz" });
  await runPull(opts(s.org), s.src);
  s.org.change(lead, { [BOX]: true });
  await runPull(opts(s.org), s.src);
  const held = async () => (await q(`select blocked_at from source_links where source_id = $1`, [s.src]))[0]!.blocked_at !== null;
  assert.ok(await held());
  // The box is hidden from the sign-in now.
  await newHost(s.ws, s.src);
  s.org.fields = [];
  s.org.change(lead, { Title: "VP" });
  await runPull(opts(s.org), s.src);
  assert.ok(await held(), "not seen is not unticked");
});

test("with the field list down, the box itself is asked for", async () => {
  const s = await start();
  s.org.fields = [{ name: BOX }];
  s.org.describeDown = true;
  s.org.add("Lead", { Email: "ana@fern.io", LastName: "Diaz", [BOX]: true });
  await runPull(opts(s.org), s.src);
  assert.equal(await contact(s.ws, "ana@fern.io"), undefined);
});

// Who goes out ----------------------------------------------------------------------------------------------------

test("New people sends form fills from now on, never an uploaded list, until one of them fills a form", async () => {
  const s = await start({ ...SYNC, sync: false });
  await person(s.ws, "old@fern.io", { created_at: "2026-01-01" });
  await asOwner(s.owner, `select source_settings_save($1, 'Salesforce', $2)`, [s.src, JSON.stringify({ ...SYNC, push_new: "new" })]);
  const listed = await person(s.ws, "listed@fern.io", { source: "import" });
  await person(s.ws, "app-user@fern.io", { source: "api" });
  await person(s.ws, "ana@fern.io");
  await runPush(opts(s.org), s.src);
  assert.deepEqual(s.org.of("Lead").map((r) => r.Email), ["ana@fern.io"]);
  await q(`insert into contact_events (workspace_id, contact_id, kind, source, data) values ($1, $2, 'form.submitted', 'form', '{}')`, [s.ws, listed]);
  await edit(listed, { title: "Buyer" });
  await runPush(opts(s.org), s.src);
  assert.deepEqual(s.org.of("Lead").map((r) => r.Email).sort(), ["ana@fern.io", "listed@fern.io"]);
});

test("one list, or everyone, goes out only once the owner picks it, with the count first", async () => {
  const s = await start({ ...SYNC, push_new: "new", push_since: new Date().toISOString() });
  const a = await person(s.ws, "a@fern.io", { source: "import" });
  await person(s.ws, "b@fern.io", { source: "import" });
  const list = (await q(`insert into lists (workspace_id, name) values ($1, 'Fair') returning id`, [s.ws]))[0]!.id;
  await q(`insert into list_members (list_id, contact_id, workspace_id) values ($1, $2, $3)`, [list, a, s.ws]);
  await runPush(opts(s.org), s.src);
  assert.equal(s.org.of("Lead").length, 0);
  const count = async (mode: string, l: string | null) => (await asOwner(s.owner, `select push_new_count($1, $2, $3) n`, [s.src, mode, l]))[0].n;
  assert.deepEqual([await count("list", list), await count("all", null), await count("new", null)], [1, 2, 0]);
  await asOwner(s.owner, `select source_settings_save($1, 'Salesforce', $2)`, [s.src, JSON.stringify({ ...SYNC, push_new: "list", push_list: list })]);
  await runPush(opts(s.org), s.src);
  assert.deepEqual(s.org.of("Lead").map((r) => r.Email), ["a@fern.io"]);
  await asOwner(s.owner, `select source_settings_save($1, 'Salesforce', $2)`, [s.src, JSON.stringify({ ...SYNC, push_new: "all" })]);
  await runPush(opts(s.org), s.src);
  assert.equal(s.org.of("Lead").length, 2);
});

// Random days -----------------------------------------------------------------------------------------------------
// Seeded, so a failure names a world that plays back the same. After each world settles: one record per email, no
// opted-out person still open to email, nothing written to a held-back record, and quiet once nobody changes anything.

const WORLDS = Number(process.env.SF_WORLDS ?? 60);
const STEPS = 25;
const AT_ONCE = 6;
function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 1_103_515_245 + 12_345) & 0x7fffffff) / 0x7fffffff);
}

async function world(seed: number) {
  const r = rng(seed * 7_919 + 13);
  for (let i = 0; i < 5; i++) r();
  const one = <T,>(xs: T[]): T | undefined => xs[Math.floor(r() * xs.length)];
  // Phone keeps its default, Salesforce unless empty: one a rep typed is never replaced.
  const s = await start({ ...SYNC, direction: one(["both", "both", "out"]), fields: { title: one(["both", "sf_unless_empty", "claritia"]) } });
  const { org, ws, src } = s;
  org.fields = [{ name: BOX }];
  let n = 0;
  const wrongs: string[] = [];
  const live = () => org.recs.filter((x) => ["Lead", "Contact"].includes(x.type) && !x.IsDeleted && !x.IsConverted);
  const ours = () => q(`select id, email_clean from contacts where workspace_id = $1 and deleted_at is null order by email_clean`, [ws]);
  const job = (kind: "crm_sync_in" | "crm_sync_out") => crmSync(kind, pool, rpc, opts(org))({ id: "1", workspace_id: ws, kind, key: src, payload: { source_id: src }, attempts: 1, max_attempts: 5 }, new AbortController().signal);
  org.refuse = (_, x, method) => {
    const at = method === "PATCH" ? org.recs.find((y) => y.Id === x.id) : null;
    if (at?.[BOX]) wrongs.push(`wrote held-back ${at.Email}`);
    if (at?.Phone && x.Phone && x.Phone !== at.Phone) wrongs.push(`replaced the phone on ${at.Email}`);
    return null;
  };
  const steps: [number, () => Promise<unknown> | unknown][] = [
    [3, () => person(ws, `h${(n += 1)}@x.io`, { title: "Buyer" })],
    [2, () => org.add(one(["Lead", "Contact"])!, { Email: `t${(n += 1)}@x.io`, LastName: "Okafor" })],
    [1, async () => person(ws, `both${(n += 1)}@x.io`).then(() => org.add("Lead", { Email: `both${n}@x.io`, LastName: "Okafor", Title: "Chief" }))],
    [3, async () => { const c = one(await ours()); if (c) await edit(c.id, { title: `T${Math.floor(r() * 99)}`, phone: `+1415555${1000 + Math.floor(r() * 8999)}` }); }],
    [3, () => { const x = one(live()); if (x) org.change(x, { Phone: `+1212555${1000 + Math.floor(r() * 8999)}` }); }],
    [2, async () => { const c = one(await ours()); if (c) await optOut(ws, c.email_clean); }],
    [2, () => { const x = one(live()); if (x) org.change(x, { HasOptedOutOfEmail: true }); }],
    [1, () => { const x = one(live()); if (x) org.change(x, { [BOX]: true }); }],
    [1, () => { const x = one(live().filter((y) => y.type === "Lead")); if (x) { const c = org.add("Contact", { ...x, Id: undefined, type: "Contact" }); c.Id = `003${String(9_000 + (n += 1)).padStart(12, "0")}`; org.change(x, { IsConverted: true, ConvertedContactId: c.Id }); } }],
    [4, () => job("crm_sync_in")],
    [2, () => job("crm_sync_out")],
    [1, () => Promise.all([job("crm_sync_in"), job("crm_sync_out")])],
    // One write lands and its answer is lost; one never lands.
    [1, async () => { org.after = (c) => (c.method === "POST" ? slow() : undefined); await job("crm_sync_out"); org.after = undefined; }],
    [1, async () => { org.hook = (c) => (c.method === "POST" ? slow() : undefined); await job("crm_sync_out"); org.hook = undefined; }],
  ];
  const bag = steps.flatMap(([k, f]) => Array.from({ length: k }, () => f));
  for (let i = 0; i < STEPS; i++) await one(bag)!();
  await later(src);
  for (let i = 0; i < 3; i++) await job("crm_sync_in");
  org.calls = [];
  await job("crm_sync_in");
  if (org.writes().length) wrongs.push(`still writing: ${JSON.stringify(org.writes()[0])}`);
  const emails = live().map((x) => String(x.Email));
  for (const e of new Set(emails)) if (emails.filter((x) => x === e).length > 1) wrongs.push(`two records for ${e}`);
  for (const x of live().filter((y) => !y[BOX])) {
    const b = await blocked(ws, x.Email);
    if ((x.HasOptedOutOfEmail === true) !== (b === "unsubscribed")) wrongs.push(`opt-out differs for ${x.Email}: there ${x.HasOptedOutOfEmail}, here ${b}`);
  }
  return wrongs.map((w) => `world ${seed}: ${w}`);
}

test("random days keep both sides safe", async () => {
  const wrongs: string[] = [];
  let next = 1;
  await Promise.all(Array.from({ length: AT_ONCE }, async () => { while (next <= WORLDS) wrongs.push(...(await world(next++))); }));
  assert.deepEqual(wrongs, []);
});
