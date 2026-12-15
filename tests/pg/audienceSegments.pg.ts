// Audiences on a real database (supabase/migrations/202, docs/transactional-newsletter-v4-plan.md K8 to K10): a
// segment's count matches the hand-written SQL and a quote in a value is only a value; a field holding data needs a
// second confirm; tags merge; an import adds tags and clears blank cells; a big export builds its file, emails the link
// once and never twice on a retry. The setup still makes a topic through the newsletter tables (178 to 209), which stay
// in the database.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import pg from "pg";
import type { Job } from "../../src/lib/jobs.ts";
import { readerExport } from "../../src/lib/emails/readerExport.ts";
import { pgRpc } from "../../worker-intel/rpc.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const POOL_SIZE = 6;
const TAG_LENGTH = 8;
const SECRET_LENGTH = 40;
const SECRET = "s".repeat(SECRET_LENGTH);
const ATTEMPTS = 3;
const TWO = 2;
const THREE = 3;
const FOUR = 4;
const pool = new pg.Pool({ connectionString: url, max: POOL_SIZE });
const rpc = pgRpc(pool);
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
const one = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await q(sql, p))[0] as T;
after(() => pool.end());
before(() => {
  process.env.SECRETS_KEY = SECRET;
});

const job = (ws: string, kind = "send", payload: Record<string, unknown> = {}, attempts = 1): Job => ({ id: randomUUID(), workspace_id: ws, kind, key: ws, payload, attempts, max_attempts: ATTEMPTS });
const signal = () => new AbortController().signal;
const refusal = async (p: Promise<unknown>) => {
  try {
    await p;
    return "";
  } catch (e) {
    return (e as Error).message;
  }
};
/** Refused with words that include `words`. */
const refusedWith = async (p: Promise<unknown>, words: string) => {
  const msg = await refusal(p);
  assert.ok(msg.includes(words), msg);
};
/** Runs each in turn. */
const inTurn = async <T>(items: T[], fn: (x: T) => Promise<unknown>) => items.reduce<Promise<unknown>>(async (prev, x) => (await prev, fn(x)), Promise.resolve());

async function as<T>(user: string, sql: string, p: unknown[] = []): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user]);
    return (await c.query(sql, p)).rows[0] as T;
  } finally {
    await c.query(`select set_config('request.jwt.claim.sub', '', false)`);
    c.release();
  }
}

async function setup(values: Record<string, unknown> = {}) {
  const ws = randomUUID();
  const owner = randomUUID();
  const member = randomUUID();
  const tag = ws.slice(0, TAG_LENGTH);
  const dom = `w${tag}.acme.com`;
  await q(`insert into workspaces (id, name) values ($1, 'Juniper')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2), ($3, $4)`, [owner, `${owner}@t.io`, member, `${member}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner'), ($1, $3, 'member')`, [ws, owner, member]);
  await q(`insert into workspace_billing (workspace_id, plan) values ($1, 'pro')`, [ws]);
  await q(`insert into sending_domains (workspace_id, domain, mail_from, tracking_host, status) values ($1, $2, $3, $4, 'verified')`, [ws, dom, `bounce.${dom}`, `t.${dom}`]);
  await q(`insert into send_settings (workspace_id, from_name, from_email, address, quiet_start, quiet_end) values ($1, 'Juniper', $2, '14 Elm St', 0, 0)`, [ws, `news@${dom}`]);
  const topic = (await as<{ id: string }>(owner, `select publication_save($1, null, $2) id`, [ws, { name: `Field Notes ${tag}`, ...values }])).id;
  const pub = await one<{ slug: string; list_id: string }>(`select slug, list_id from publications where topic_id = $1`, [topic]);
  const address = (name: string) => `${name}@${tag}.io`;
  const signup = async (name: string, source = "embed") =>
    (await one<{ r: { contact_id: string } }>(`select newsletter_subscribe($1, $2, $3) r`, [pub.slug, { email: address(name), email_clean: address(name), email_class: "free", first_name: name }, source])).r.contact_id;
  return { ws, owner, member, tag, topic, ...pub, address, signup };
}

const rule = (groups: unknown[]) => ({ groups });

test("a segment counts what the hand-written SQL counts; Leave out works; a quote in a value is only a value", async () => {
  const s = await setup();
  const seed: [string, string, string | null][] = [["ana", "US", "O'Brien & Co"], ["ben", "CA", "Acme"], ["cy", "US", null], ["dee", "FR", "o'brien & co ltd"]];
  await inTurn(seed, ([n, country, company]) =>
    q(`insert into contacts (workspace_id, email, email_clean, first_name, country, fields) values ($1, $2, $2, $3, $4, $5)`, [s.ws, s.address(n), n, country, company ? { company } : {}]),
  );
  const vip = (await as<{ id: string }>(s.member, `select audience_tag_save($1, null, 'VIP') id`, [s.ws])).id;
  const ids = (await q(`select id from contacts where workspace_id = $1 and first_name in ('ana', 'ben', 'cy')`, [s.ws])).map((r) => r.id);
  assert.equal((await as<{ n: number }>(s.member, `select contacts_tag($1, $2, $3, true) n`, [s.ws, ids, vip])).n, THREE);
  const r1 = rule([
    { match: "all", exclude: false, conds: [{ kind: "tag", op: "is", tag: vip }] },
    { match: "any", exclude: true, conds: [{ kind: "country", op: "is", value: "US" }] },
  ]);
  const hand = await one<{ n: number }>(
    `select count(*)::int n from contacts c where c.workspace_id = $1 and c.id in (select contact_id from contact_tags where tag_id = $2) and upper(coalesce(c.country, '')) <> 'US'`,
    [s.ws, vip],
  );
  const preview = (await as<{ r: { count: number; rows: { email: string }[] } }>(s.member, `select audience_rule_preview($1, $2, 20) r`, [s.ws, r1])).r;
  assert.equal(preview.count, hand.n);
  assert.deepEqual(preview.rows.map((x) => x.email), [s.address("ben")]);
  const quoted = rule([{ match: "all", exclude: false, conds: [{ kind: "field", op: "contains", key: "company", value: "o'brien & co" }] }]);
  assert.equal((await as<{ r: { count: number } }>(s.member, `select audience_rule_preview($1, $2, 20) r`, [s.ws, quoted])).r.count, TWO);
  const evil = rule([{ match: "all", exclude: false, conds: [{ kind: "field", op: "is", key: "company", value: "x') or true --" }] }]);
  assert.equal((await as<{ r: { count: number } }>(s.member, `select audience_rule_preview($1, $2, 20) r`, [s.ws, evil])).r.count, 0);
  const badKey = rule([{ match: "all", exclude: false, conds: [{ kind: "field", op: "is", key: "a') or (1=1", value: "x" }] }]);
  assert.equal(await refusal(as(s.member, `select audience_rule_preview($1, $2, 20)`, [s.ws, badKey])), "Pick a field");
  assert.equal(await refusal(as(s.member, `select audience_rule_preview($1, $2, 20)`, [s.ws, rule([{ match: "all", conds: [{ kind: "sql", value: "1" }] }])])), "Check the conditions");
  const seg = (await as<{ id: string }>(s.member, `select audience_segment_save($1, null, 'Not US VIPs', $2) id`, [s.ws, r1])).id;
  const list = (await as<{ r: { id: string; count: number }[] }>(s.member, `select audience_segments($1) r`, [s.ws])).r;
  assert.deepEqual(list.map((x) => [x.id, x.count]), [[seg, 1]]);
  assert.equal(await refusal(as(randomUUID(), `select audience_rule_preview($1, $2, 20)`, [s.ws, r1])), "Workspace not found");
});

test("a field holding data needs a second confirm with the count; tags merge without repeats", async () => {
  const s = await setup();
  const key = (await as<{ k: string }>(s.member, `select audience_field_save($1, null, 'Plan', 'select', '["Free","Pro"]') k`, [s.ws])).k;
  assert.equal(key, "plan");
  await q(`insert into contacts (workspace_id, email, email_clean, fields) values ($1, $2, $2, '{"plan":"Pro"}'), ($1, $3, $3, '{"plan":"Free"}')`, [s.ws, s.address("a"), s.address("b")]);
  await refusedWith(as(s.member, `select audience_field_delete($1, 'plan', 0)`, [s.ws]), "2 people have this field");
  await as(s.member, `select audience_field_delete($1, 'plan', $2)`, [s.ws, TWO]);
  assert.equal((await one<{ n: number }>(`select count(*)::int n from contacts where workspace_id = $1 and fields ? 'plan'`, [s.ws])).n, 0);
  const a = (await as<{ id: string }>(s.member, `select audience_tag_save($1, null, 'Customer') id`, [s.ws])).id;
  const b = (await as<{ id: string }>(s.member, `select audience_tag_save($1, null, 'Customers') id`, [s.ws])).id;
  await refusedWith(as(s.member, `select audience_tag_save($1, null, 'customer')`, [s.ws]), "a tag with that name");
  const people = (await q(`select id from contacts where workspace_id = $1 order by email`, [s.ws])).map((r) => r.id);
  await as(s.member, `select contacts_tag($1, $2, $3, true)`, [s.ws, people, a]);
  await as(s.member, `select contacts_tag($1, $2, $3, true)`, [s.ws, [people[0]], b]);
  await as(s.member, `select audience_tag_merge($1, $2, $3)`, [s.ws, b, a]);
  const tags = (await as<{ r: { name: string; count: number }[] }>(s.member, `select audience_tags($1) r`, [s.ws])).r;
  assert.deepEqual(tags.map((t) => [t.name, t.count]), [["Customer", TWO]]);
});

test("a file import adds its tags, joins the newsletter with consent, and blank cells clear only what was picked", async () => {
  const s = await setup();
  await q(`insert into contacts (workspace_id, email, email_clean, first_name, phone, fields) values ($1, $2, $2, 'Old', '555', '{"team":"Red"}')`, [s.ws, s.address("ana")]);
  const fid = randomUUID();
  const head = ["email", "first_name", "phone", "team"];
  const fields = ["email", "first_name", "phone", "custom"];
  await refusedWith(as(s.member, `select contact_file_start($1, $2, $3, 'a.csv', 10, 1, $4, $5, false, '{}'::text[], $6, null)`, [s.ws, fid, s.list_id, JSON.stringify(head), JSON.stringify(fields), s.topic]), "Tick that they agreed");
  await as(s.member, `select contact_file_start($1, $2, $3, 'a.csv', 10, 1, $4, $5, true, $6::text[], $7, $8)`, [s.ws, fid, s.list_id, JSON.stringify(head), JSON.stringify(fields), ["Imported Dec 15, 2026", "Fair"], s.topic, { cols: ["first_name"], custom: ["team"] }]);
  const rows = [
    { email: s.address("ana"), email_clean: s.address("ana"), email_class: "free", phone: "" },
    { email: s.address("ben"), email_clean: s.address("ben"), email_class: "free", first_name: "Ben", fields: { team: "Blue" } },
  ];
  await one(`select contact_file_apply($1, 0, 2, 10, $2, '{}')`, [fid, JSON.stringify(rows)]);
  const ana = await one<{ first_name: string | null; phone: string | null; fields: Record<string, string> }>(`select first_name, phone, fields from contacts where workspace_id = $1 and email_clean = $2`, [s.ws, s.address("ana")]);
  assert.deepEqual([ana.first_name, ana.phone, ana.fields.team], [null, "555", undefined], "first name and team cleared; phone wasn't picked");
  const tagged = await q(`select t.name from contact_tags ct join tags t on t.id = ct.tag_id join contacts c on c.id = ct.contact_id where c.email_clean = $1 order by 1`, [s.address("ben")]);
  assert.deepEqual(tagged.map((r) => r.name), ["Fair", "Imported Dec 15, 2026"]);
  const subs = await q(`select c.first_name from subscriptions s join contacts c on c.id = s.contact_id where s.topic_id = $1 and s.status = 'subscribed' order by c.email`, [s.topic]);
  assert.equal(subs.length, TWO);
  const counts = (await one<{ counts: { joined: number; added: number } }>(`select counts from contact_files where id = $1`, [fid])).counts;
  assert.deepEqual([counts.added, counts.joined], [TWO, TWO]);
});

test("a big export builds its file, emails the link once, and a retry never sends a second email", async () => {
  const s = await setup();
  await inTurn(["ana", "ben", "cy"], s.signup);
  await as(s.member, `select audience_field_save($1, null, 'Team', 'text', null)`, [s.ws]);
  await q(`update contacts set fields = '{"team":"Red, \\"A\\""}' where workspace_id = $1 and first_name = 'ana'`, [s.ws]);
  const id = (await as<{ id: string }>(s.member, `select reader_export_start($1, $2, null, 'active') id`, [s.ws, s.topic])).id;
  const files = new Map<string, string>();
  const mails: { to: string; raw: string }[] = [];
  let failMail = true;
  const opts = {
    storage: { put: async (path: string, csv: string) => void files.set(path, csv), sign: async (path: string) => `https://files.test/${path}?t=1` },
    mailer: {
      send: async (m: { to: string; raw: string }) => {
        if (failMail) throw new Error("mail down");
        mails.push(m);
        return "m1";
      },
    },
    from: "system@mail.test",
  };
  // The first run builds the file, marks it mailed, and then the send fails: the retry doesn't email again.
  await refusedWith(readerExport(rpc, opts)(job(s.ws, "reader_export", { export: id }), signal()), "mail down");
  const x = await one<{ state: string; rows: number; path: string; mailed_at: string | null }>(`select state, rows, path, mailed_at from reader_exports where id = $1`, [id]);
  assert.deepEqual([x.state, x.rows, x.path], ["done", THREE, `${s.ws}/${id}.csv`]);
  const csv = files.get(x.path)!;
  assert.equal(csv.split("\r\n")[0], "email,name,status,stars,joined,source,tags,Team");
  assert.ok(csv.includes(`"Red, ""A"""`), "a comma and quotes are kept in one cell");
  assert.equal(csv.trim().split("\r\n").length, FOUR);
  failMail = false;
  await readerExport(rpc, opts)(job(s.ws, "reader_export", { export: id }, TWO), signal());
  assert.equal(mails.length, 0, "marked before the send, so never twice");
  // A fresh export emails once; running it again sends nothing more.
  const id2 = (await as<{ id: string }>(s.member, `select reader_export_start($1, $2, null, 'active') id`, [s.ws, s.topic])).id;
  await readerExport(rpc, opts)(job(s.ws, "reader_export", { export: id2 }), signal());
  await readerExport(rpc, opts)(job(s.ws, "reader_export", { export: id2 }, TWO), signal());
  assert.equal(mails.length, 1);
  assert.equal(mails[0]!.to, `${s.member}@t.io`);
  const decoded = mails[0]!.raw.split("\r\n\r\n").map((part) => Buffer.from(part.split("\r\n--")[0]!.split("\r\n").join(""), "base64").toString("utf8"));
  assert.ok(decoded.some((d) => d.includes(`files.test/${s.ws}/${id2}.csv`)), "the link is in the email");
  assert.equal(await refusal(as(randomUUID(), `select reader_export_start($1, $2, null, 'active')`, [s.ws, s.topic])), "Workspace not found");
});
