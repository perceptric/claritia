// Our own products' workspaces on a real database (worker-intel/product.ts): made once however often it runs, on Scale, with
// the sender and the domain; keys only once the domain is ready, and the newest only; nobody else's workspace or domain.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { globSync, readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import pg from "pg";
import { hashKey } from "../../src/lib/apiKeys.ts";
import { openEndpoint } from "../../src/lib/webhooks/endpoints.ts";
import { cleanBody, problems } from "../../src/lib/workflows/check.ts";
import { walk } from "../../src/lib/workflows/tree.ts";
import type { Body } from "../../src/lib/workflows/types.ts";
import { connect, keys, workflows, type Line } from "../../worker-intel/product.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const pool = new pg.Pool({ connectionString: url, max: 6 });
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
after(() => pool.end());
before(() => {
  process.env.SECRETS_KEY = "s".repeat(40);
});
const ns = async () => ["ada.ns.cloudflare.com"];
const get = (l: Line[], what: string) => l.find((x) => x[0] === what)?.slice(1);
const id = () => randomUUID().slice(0, 8);
async function account() {
  const email = `Owner-${id()}@example.com`;
  const [{ id: user }] = await q("insert into auth.users (id, email) values (gen_random_uuid(), $1) returning id", [email]);
  return { email, user, domain: `p${id()}.com` };
}

test("a product's workspace is made once, on Scale, with its sender and domain", async () => {
  const a = await account();
  const o = { name: "Flexmatica", owner: a.email.toLowerCase(), from: `Notifications@${a.domain}` };
  const all = await Promise.all([1, 2, 3].map(() => connect(pool, o, ns)));
  const ws = get(all[0], "workspace")![0];
  assert.deepEqual(new Set(all.map((l) => get(l, "workspace")![0])), new Set([ws]));
  assert.deepEqual([get(all[0], "domain"), get(all[0], "ready"), get(all[0], "nameservers")], [[a.domain], ["no"], ["ada.ns.cloudflare.com"]]);
  const [w] = await q("select w.name, w.named, workspace_plan(w.id) plan, s.from_email, s.from_name, m.user_id from workspaces w join send_settings s on s.workspace_id = w.id join workspace_members m on m.workspace_id = w.id where w.id = $1", [ws]);
  assert.deepEqual(w, { name: "Flexmatica", named: true, plan: "scale", from_email: `notifications@${a.domain}`, from_name: "Flexmatica", user_id: a.user });
  assert.equal((await q("select 1 from jobs where workspace_id = $1 and kind = 'domain_check'", [ws])).length, 1);
});

test("the DNS records are listed as a registrar wants them", async () => {
  const a = await account();
  const o = { name: "App", owner: a.email, from: `hi@mail.${a.domain}` };
  await connect(pool, o, ns);
  const d = `mail.${a.domain}`;
  await q("update sending_domains set records = $2 where domain = $1", [d, JSON.stringify([
    { key: "dkim", type: "CNAME", name: `abc._domainkey.${d}`, value: "abc.dkim.amazonses.com", status: "waiting" },
    { key: "mx", type: "MX", name: `bounce.${d}`, value: "10 feedback-smtp.us-east-2.amazonses.com", status: "wrong", seen: "10 mx.other.com" },
  ])]);
  const l = await connect(pool, o, ns);
  assert.deepEqual(l.filter((x) => x[0] === "record"), [
    ["record", "waiting", "CNAME", "abc._domainkey.mail", "abc.dkim.amazonses.com", "", ""],
    ["record", "wrong", "MX", "bounce.mail", "feedback-smtp.us-east-2.amazonses.com", "10", "10 mx.other.com"],
  ]);
  assert.deepEqual(get(l, "zone"), [a.domain]);
});

test("keys come once the domain is ready, and a second run ends the first ones", async () => {
  const a = await account();
  const o = { name: "Flexmatica", owner: a.email, from: `n@${a.domain}` };
  const k = { name: "Flexmatica", owner: a.email, webhook: "https://app.example.com/api/mail/webhook" };
  await assert.rejects(keys(pool, k), /no workspace named Flexmatica/);
  const ws = get(await connect(pool, o, ns), "workspace")![0];
  await assert.rejects(keys(pool, k), /isn't verified yet/);
  await q("update sending_domains set tx_ready = true where domain = $1", [a.domain]);
  assert.deepEqual(get(await connect(pool, o, ns), "ready"), ["yes"]);
  await assert.rejects(keys(pool, { ...k, webhook: "http://app.example.com" }), /https/);
  assert.deepEqual(get(await connect(pool, o, ns), "key"), ["no"]);
  await keys(pool, k);
  assert.deepEqual(get(await connect(pool, o, ns), "key"), ["yes"]);
  await q("update api_keys set scopes = '{emails:send}' where workspace_id = $1 and revoked_at is null", [ws]);
  assert.deepEqual(get(await connect(pool, o, ns), "key"), ["no"], "a key from before events");
  const l = await keys(pool, k);
  const live = await q("select key_hash, scopes, name from api_keys where workspace_id = $1 and revoked_at is null", [ws]);
  assert.deepEqual(live, [{ key_hash: hashKey(get(l, "key")![0]), scopes: ["emails:send", "events:write"], name: "Flexmatica app" }]);
  const hooks = await q("select sealed, events, active from webhook_endpoints where workspace_id = $1", [ws]);
  assert.equal(hooks.length, 1);
  assert.deepEqual(openEndpoint(hooks[0].sealed), { url: k.webhook, secret: get(l, "secret")![0] });
  assert.deepEqual([hooks[0].active, hooks[0].events.sort()], [true, ["email.bounced", "email.complained", "email.failed", "email.suppressed"]]);
});

test("a stranger, someone else's domain, a paid plan and a bad address", async () => {
  const [a, b] = [await account(), await account()];
  await assert.rejects(connect(pool, { name: "X", owner: "nobody@example.com", from: "n@x.com" }, ns), /No Claritia account/);
  await assert.rejects(connect(pool, { name: "X", owner: a.email, from: "nope" }, ns), /isn't an email address/);
  const ws = get(await connect(pool, { name: "X", owner: a.email, from: `n@${a.domain}` }, ns), "workspace")![0];
  await assert.rejects(connect(pool, { name: "Y", owner: b.email, from: `n@${a.domain}` }, ns), /already in another Claritia workspace/);
  assert.equal((await q("select 1 from workspace_members where user_id = $1", [b.user])).length, 0, "nothing half made");
  await q("update workspace_billing set plan = 'pro', stripe_subscription_id = $2 where workspace_id = $1", [ws, `sub_${id()}`]);
  await connect(pool, { name: "X", owner: a.email, from: `n@${a.domain}` }, ns);
  assert.equal((await q("select workspace_plan($1) p", [ws]))[0].p, "pro");
});

test("every database function used here is one the app calls too, so the live database has it", () => {
  const app = globSync("src/**/*.{ts,tsx}").map((f) => readFileSync(f, "utf8")).join("\n");
  const used = [...readFileSync("worker-intel/product.ts", "utf8").matchAll(/"select ([a-z_0-9]+)\(/g)].map((m) => m[1]);
  assert.deepEqual(used.filter((f) => !app.includes(`"${f}"`) && !["pg_advisory_xact_lock", "set_config", "send_settings_of"].includes(f)), []);
});

test("a product's workflows go in once, as drafts in a folder, with every field they test", async () => {
  const a = await account();
  const o = { name: "Flexmatica", owner: a.email, reply: `Help@${a.domain}`, address: "1 Example Street, City 10001" };
  await assert.rejects(workflows(pool, o), /no workspace named Flexmatica/);
  const ws = get(await connect(pool, { name: o.name, owner: o.owner, from: `n@${a.domain}` }, ns), "workspace")![0];
  await assert.rejects(workflows(pool, { ...o, address: "here" }), /postal address/);
  await assert.rejects(workflows(pool, { ...o, reply: "nope" }), /isn't an email address/);
  await assert.rejects(workflows(pool, { ...o, name: "Other" }), /no workflows here/);
  assert.deepEqual(await workflows(pool, o), [["workflows", "6"]]);

  const rows = () => q("select w.id, w.name, w.status, w.live_version, w.draft, f.name folder from workflows w left join workflow_folders f on f.id = w.folder_id where w.workspace_id = $1 order by w.name", [ws]);
  const made = await rows();
  assert.deepEqual(new Set(made.map((w) => `${w.status} ${w.live_version} ${w.folder}`)), new Set(["draft null Sign-up"]));
  const fields = new Set((await q("select key from fields where workspace_id = $1 and object = 'contact'", [ws])).map((f) => `contact.f.${f.key}`));
  const tested = new Set<string>();
  for (const w of made) {
    const body = cleanBody(w.draft) as Body;
    assert.deepEqual(problems(body), [], w.name);
    walk(body.steps, (s) => {
      if (s.kind === "branch") for (const c of s.conds) tested.add(c.field);
      if (s.kind === "slack") assert.equal(s.to, a.user, "the alert goes to the owner");
    });
  }
  assert.deepEqual([...tested].filter((f) => !fields.has(f)), []);
  assert.deepEqual(await q("select reply_to, address from send_settings where workspace_id = $1", [ws]), [{ reply_to: `help@${a.domain}`, address: o.address }]);
  assert.equal((await q("select 1 from brand_kits where workspace_id = $1 and tokens->>'accent' = '#087a53'", [ws])).length, 1);

  // Run again: a new address is kept, and the team's own edits and deletions stay.
  await q("delete from workflows where id = $1", [made[0]!.id]);
  await q("update workflows set name = 'Ours' where id = $1", [made[1]!.id]);
  assert.deepEqual(await workflows(pool, { ...o, address: "2 Example Street, City 10001" }), [["workflows", "kept"]]);
  assert.equal((await rows()).length, 5);
  await workflows(pool, { ...o, address: "" });
  assert.equal((await q("select address from send_settings where workspace_id = $1", [ws]))[0].address, "2 Example Street, City 10001");
});

test("Arrowsterr's emails: a draft sends nothing, a live one goes as an optional email with its own unsubscribe, a paused one is refused", async () => {
  const a = await account();
  const o = { name: "Arrowsterr", owner: a.email, reply: `help@${a.domain}`, address: "" };
  const ws = get(await connect(pool, { name: o.name, owner: o.owner, from: `n@${a.domain}` }, ns), "workspace")![0];
  await q("update sending_domains set status = 'verified', tx_ready = true where workspace_id = $1", [ws]);
  assert.deepEqual(await workflows(pool, o), [["workflows", "83"]]);
  const folders = await q("select f.name, count(w.id)::int n from workflow_folders f left join workflows w on w.folder_id = f.id where f.workspace_id = $1 group by f.name", [ws]);
  assert.equal(folders.length, 8);
  assert.ok(folders.every((f) => f.n > 0));
  // A folder the workspace doesn't have yet still goes in; the ones it has stay the team's.
  await q("delete from workflows where workspace_id = $1 and folder_id = (select id from workflow_folders where workspace_id = $1 and name = 'Milestones')", [ws]);
  await q("delete from workflow_folders where workspace_id = $1 and name = 'Milestones'", [ws]);
  assert.deepEqual(await workflows(pool, o), [["workflows", "5"]]);
  assert.deepEqual(await workflows(pool, o), [["workflows", "kept"]]);
  const w = (await q("select id, draft from workflows where workspace_id = $1 and name = 'Add your brand'", [ws]))[0]!;
  const body = cleanBody(w.draft) as Body;
  const event = body.trigger.kind === "event" ? body.trigger.name : "";
  const step = body.steps[0]!;
  assert.ok(step.kind === "email");
  const headers = { "List-Unsubscribe": "<https://a.co/stop>" };
  const call = (props: object, opts: object) => q("select api_event_send($1, $2, 'ana@example.com', $3, '{}', false, null, $4, null) r", [ws, event, JSON.stringify(props), JSON.stringify(opts)]);
  await assert.rejects(call({ url: "https://a.co" }, { optional: true, headers }), /transactional_only/, "a draft sends nothing");

  const email = { step: step.id, name: w.name, subject: step.email.subject, preheader: "", doc: step.email.doc, html: "<p>{{event.url}}</p>", text: "{{event.url}}", links: [], tx: true, marketing: false, needs: ["url"] };
  await q("select set_config('request.jwt.claim.sub', $1, false)", [a.user]);
  await q("select workflow_publish($1, $2, $3, $4)", [w.id, a.user, JSON.stringify(body), JSON.stringify([email])]).catch((e) => assert.fail(e.message));
  await assert.rejects(call({}, { optional: true }), /missing_data:url/);
  const [{ r }] = await call({ url: "https://a.co" }, { optional: true, headers, from_name: "Sam at Us" });
  assert.equal(r.emails.length, 1);
  const [m] = await q("select status, tx_optional(tx_extra) optional, tx_extra, from_name from email_messages where id = $1", [r.emails[0].id]);
  assert.deepEqual([m.status, m.optional, m.tx_extra.headers, m.from_name], ["queued", true, headers, "Sam at Us"]);
  await q("update workflows set status = 'paused' where id = $1", [w.id]);
  await assert.rejects(call({ url: "https://a.co" }, { optional: true }), /workflow_paused/);
});

test("Omniscient's emails go in once, as drafts in their folders", async () => {
  const a = await account();
  const o = { name: "Omniscient", owner: a.email, reply: `help@${a.domain}`, address: "" };
  const ws = get(await connect(pool, { name: o.name, owner: o.owner, from: `n@${a.domain}` }, ns), "workspace")![0];
  assert.deepEqual(await workflows(pool, o), [["workflows", "43"]]);
  assert.deepEqual(await workflows(pool, o), [["workflows", "kept"]]);
  const folders = await q("select f.name, count(*)::int n, bool_and(w.status = 'draft') draft from workflows w join workflow_folders f on f.id = w.folder_id where w.workspace_id = $1 group by f.name order by f.name", [ws]);
  assert.deepEqual(folders, [
    { name: "Contracts", n: 9, draft: true },
    { name: "Digests and alerts", n: 6, draft: true },
    { name: "Getting started", n: 10, draft: true },
    { name: "Sign-in and security", n: 17, draft: true },
    { name: "Team", n: 1, draft: true },
  ]);
});
