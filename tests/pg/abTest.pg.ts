// A/B tests on a real database (supabase/migrations/176_ab_tests.sql), through the real send worker: the split is even
// and frozen; each version's messages carry its subject and links; a click maps to the links of the version it was in;
// the rest never go before the pick; two picks at once pick once; a tie and no signal pick A; Pause and Resume during
// the test keep the rest held; a test held back by warm-up waits; too few people refuses and leaves the draft as it was.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import pg from "pg";
import type { Outgoing } from "../../src/lib/email/provider.ts";
import type { Job } from "../../src/lib/jobs.ts";
import { send, type Sender } from "../../worker-intel/jobs/email.ts";
import { abPick } from "../../worker-intel/jobs/abPick.ts";
import { pgRpc } from "../../worker-intel/rpc.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const POOL_SIZE = 6;
const pool = new pg.Pool({ connectionString: url, max: POOL_SIZE });
const rpc = pgRpc(pool);
const q = async (sql: string, p: unknown[] = []) =>
  (await pool.query(sql, p)).rows;
const one = async <T = Record<string, unknown>>(
  sql: string,
  p: unknown[] = [],
) => (await q(sql, p))[0] as T;
after(() => pool.end());
const SECRET_LENGTH = 40;
const SECRET = "s".repeat(SECRET_LENGTH);
before(() => {
  process.env.SECRETS_KEY = SECRET;
});

const PEOPLE = 100;
const HALF = 50;
const PER_VERSION = 25;
const TOO_FEW = 40;
const ROUND_MS = 5_000;
const TAG_LENGTH = 8;
const SEND_TRIES = 3;
const MAX_ATTEMPTS = 5;
const WAIT_HOURS = 4;
const B_CLICKS = 3;
const TIED_CLICKS = 2;
const SPREAD_HOURS = 2;

let sent: Outgoing[] = [];
const sender: Sender = {
  send: async (m) => (sent.push(m), `p-${randomUUID()}`),
  batch: async (items) => (
    items.forEach((i) => sent.push(i.out)),
    items.map(() => `p-${randomUUID()}`)
  ),
};
const job = (
  ws: string,
  kind: string,
  payload: Record<string, unknown> = {},
): Job => ({
  id: randomUUID(),
  workspace_id: ws,
  kind,
  key: ws,
  payload,
  attempts: 1,
  max_attempts: SEND_TRIES,
});
const runSend = (ws: string) =>
  send(rpc, {
    sender,
    base: "https://app.test",
    secret: SECRET,
    roundMs: ROUND_MS,
    sleep: async () => {},
  })(job(ws, "send"), new AbortController().signal);
const pick = (ws: string, email: string) =>
  abPick(rpc)(
    { ...job(ws, "ab_pick", { email }), max_attempts: MAX_ATTEMPTS },
    new AbortController().signal,
  );
const mine = (ws: string) =>
  sent.filter((m) => m.to.endsWith(`@${ws.slice(0, TAG_LENGTH)}.io`));

/** A workspace ready to send and a list of `n` people in the US (no consent record is enough there). */
async function setup(n = PEOPLE) {
  const ws = randomUUID();
  const user = randomUUID();
  const tag = ws.slice(0, TAG_LENGTH);
  const dom = `w${tag}.acme.com`;
  await q(`insert into workspaces (id, name) values ($1, 'Juniper')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2)`, [
    user,
    `${user}@t.io`,
  ]);
  await q(
    `insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')`,
    [ws, user],
  );
  await q(
    `insert into workspace_billing (workspace_id, plan) values ($1, 'pro')`,
    [ws],
  );
  await q(
    `insert into sending_domains (workspace_id, domain, mail_from, tracking_host, status) values ($1, $2, $3, $4, 'verified')`,
    [ws, dom, `bounce.${dom}`, `t.${dom}`],
  );
  await q(
    `insert into send_settings (workspace_id, from_name, from_email, address, quiet_start, quiet_end) values ($1, 'Juniper', $2, '14 Elm St', 0, 0)`,
    [ws, `news@${dom}`],
  );
  const list = (
    await one<{ id: string }>(
      `insert into lists (workspace_id, name) values ($1, 'Workshop') returning id`,
      [ws],
    )
  ).id;
  await q(
    `with c as (insert into contacts (workspace_id, email, email_clean, first_name, country)
       select $1, 'p' || i || '@' || $2 || '.io', 'p' || i || '@' || $2 || '.io', 'P' || i, 'US' from generate_series(1, $3) i returning id)
     insert into list_members (list_id, contact_id, workspace_id) select $4, id, $1 from c`,
    [ws, tag, n, list],
  );
  const draft = (
    await one<{ id: string }>(
      `insert into emails (workspace_id, name, kind, subject, html, text, status) values ($1, 'Spring', 'broadcast', '', '', '', 'draft') returning id`,
      [ws],
    )
  ).id;
  return { ws, user, list, draft };
}
type Setup = Awaited<ReturnType<typeof setup>>;

const versionB = {
  subject: "B: Spring is here",
  preheader: "B early",
  html: '<p>B <a href="https://b.test/x">go</a></p>',
  text: "B",
  links: ["https://b.test/x"],
};
const values = (s: Setup, o: Record<string, unknown> = {}) => ({
  subject: "A: Spring reset",
  preheader: "A early",
  html: '<p>A <a href="https://a.test/y">go</a></p>',
  text: "A",
  links: ["https://a.test/y"],
  lists: [s.list],
  ab: {
    share: HALF,
    wait_hours: WAIT_HOURS,
    by: "clicks",
    versions: [versionB],
  },
  ...o,
});
const doSend = async (s: Setup, o: Record<string, unknown> = {}) =>
  (
    await one<{ r: Record<string, unknown> }>(
      `select email_campaign_send($1, $2, $3, $4) r`,
      [s.ws, s.user, s.draft, values(s, o)],
    )
  ).r;
const split = async (s: Setup) =>
  Object.fromEntries(
    (
      await q(
        `select coalesce(variant, 'rest') k, count(*)::int n from email_messages where email_id = $1 group by 1`,
        [s.draft],
      )
    ).map((r) => [r.k, r.n]),
  );
const ab = async (s: Setup) =>
  (
    await one<{ ab: Record<string, unknown> }>(
      `select ab from emails where id = $1`,
      [s.draft],
    )
  ).ab;
/** The test is due: its wait is over. */
const due = (s: Setup) =>
  q(
    `update emails set ab = jsonb_set(ab, '{pick_at}', to_jsonb(now() - interval '1 minute')) where id = $1`,
    [s.draft],
  );
/** Some of a version's people clicked. */
const clicks = (s: Setup, key: string, n: number) =>
  q(
    `update email_messages set first_click_at = now() where id in (select id from email_messages where email_id = $1 and variant = $2 and sent_at is not null order by id limit $3)`,
    [s.draft, key, n],
  );
/** Fails with an error whose message holds these words. */
const failsWith = (p: Promise<unknown>, words: string) =>
  assert.rejects(p, (e: Error) => e.message.includes(words));

test("the split is even and frozen; each version goes with its own subject; the rest wait", async () => {
  sent = [];
  const s = await setup();
  const r = await doSend(s);
  assert.equal(r.test, HALF);
  assert.deepEqual(await split(s), {
    A: PER_VERSION,
    B: PER_VERSION,
    rest: HALF,
  });
  const before1 = await q(
    `select contact_id, variant from email_messages where email_id = $1 order by contact_id`,
    [s.draft],
  );
  assert.equal((await doSend(s)).already, true, "a repeat queues nothing new");
  assert.deepEqual(
    await q(
      `select contact_id, variant from email_messages where email_id = $1 order by contact_id`,
      [s.draft],
    ),
    before1,
  );
  assert.equal(
    (
      await one<{ status: string }>(
        `select status from email_campaigns($1) where id = $2`,
        [s.ws, s.draft],
      )
    ).status,
    "testing",
  );
  await runSend(s.ws);
  const got = mine(s.ws);
  assert.equal(got.length, HALF, "only the test goes before the pick");
  const subjects = got.reduce<Record<string, number>>(
    (acc, m) => ({ ...acc, [m.subject]: (acc[m.subject] ?? 0) + 1 }),
    {},
  );
  assert.deepEqual(subjects, {
    "A: Spring reset": PER_VERSION,
    "B: Spring is here": PER_VERSION,
  });
  assert.ok(
    got
      .filter((m) => m.subject.startsWith("B"))
      .every((m) => m.html.includes("B ") && !m.html.includes("a.test")),
  );
});

test("a click opens the link of the version it was in, and results count links across versions", async () => {
  sent = [];
  const s = await setup();
  await doSend(s);
  await runSend(s.ws);
  await q(
    `update email_messages set sent_at = now() - interval '1 minute' where email_id = $1 and sent_at is not null`,
    [s.draft],
  );
  const msg = async (key: string) =>
    (
      await one<{ id: string }>(
        `select id from email_messages where email_id = $1 and variant = $2 limit 1`,
        [s.draft, key],
      )
    ).id;
  const open = async (key: string) =>
    (
      await one<{ u: string }>(`select email_click($1, 0, true) u`, [
        await msg(key),
      ])
    ).u;
  assert.equal(await open("A"), "https://a.test/y");
  assert.equal(await open("B"), "https://b.test/x");
  const res = (
    await one<{
      r: {
        links: { url: string; people: number }[];
        versions: { key: string; sent: number; clicked: number }[];
      };
    }>(
      `select set_config('request.jwt.claim.sub', $3, true), email_campaign_results($1, $2) r`,
      [s.ws, s.draft, s.user],
    )
  ).r;
  assert.deepEqual(
    res.links.map((l) => [l.url, l.people]),
    [
      ["https://a.test/y", 1],
      ["https://b.test/x", 1],
    ],
  );
  assert.deepEqual(
    res.versions.map((v) => [v.key, v.sent, v.clicked]),
    [
      ["A", PER_VERSION, 1],
      ["B", PER_VERSION, 1],
    ],
  );
});

test("the best rate wins and goes to the rest; two picks at once pick once", async () => {
  sent = [];
  const s = await setup();
  await doSend(s);
  await runSend(s.ws);
  await clicks(s, "A", 1);
  await clicks(s, "B", B_CLICKS);
  await due(s);
  await Promise.all([pick(s.ws, s.draft), pick(s.ws, s.draft)]);
  const a = await ab(s);
  assert.deepEqual([a.winner, a.reason], ["B", "best_rate"]);
  assert.equal(
    (
      await one<{ n: number }>(
        `select count(*)::int n from email_messages where email_id = $1 and ab_hold`,
        [s.draft],
      )
    ).n,
    0,
  );
  sent = [];
  await runSend(s.ws);
  const rest = mine(s.ws);
  assert.equal(rest.length, HALF);
  assert.ok(
    rest.every(
      (m) => m.subject === "B: Spring is here" && m.html.includes("B "),
    ),
  );
  // A click from the rest opens the winner's link.
  const restMsg = (
    await one<{ id: string }>(
      `select id from email_messages where email_id = $1 and variant is null limit 1`,
      [s.draft],
    )
  ).id;
  await q(
    `update email_messages set sent_at = now() - interval '1 minute' where id = $1`,
    [restMsg],
  );
  assert.equal(
    (await one<{ u: string }>(`select email_click($1, 0, true) u`, [restMsg]))
      .u,
    "https://b.test/x",
  );
  await pick(s.ws, s.draft);
  assert.deepEqual(
    (await ab(s)).picked_at,
    a.picked_at,
    "a later pick changes nothing",
  );
});

test("a tie and no signal both send A", async () => {
  sent = [];
  const quiet = await setup();
  await doSend(quiet);
  await runSend(quiet.ws);
  await due(quiet);
  await pick(quiet.ws, quiet.draft);
  assert.deepEqual(
    [(await ab(quiet)).winner, (await ab(quiet)).reason],
    ["A", "no_signal"],
  );
  const tied = await setup();
  await doSend(tied);
  await runSend(tied.ws);
  await clicks(tied, "A", TIED_CLICKS);
  await clicks(tied, "B", TIED_CLICKS);
  await due(tied);
  await pick(tied.ws, tied.draft);
  assert.deepEqual(
    [(await ab(tied)).winner, (await ab(tied)).reason],
    ["A", "tie"],
  );
});

test("Pause and Resume during the test keep the rest held, and a paused test waits to pick", async () => {
  sent = [];
  const s = await setup();
  await doSend(s);
  const pause = (on: boolean) =>
    q(
      `select set_config('request.jwt.claim.sub', $1, true), email_campaign_pause($2, $3, $4)`,
      [s.user, s.ws, s.draft, on],
    );
  await pause(true);
  await due(s);
  await pick(s.ws, s.draft);
  assert.equal((await ab(s)).winner, undefined, "no pick while paused");
  assert.equal(
    (
      await one<{ n: number }>(
        `select count(*)::int n from jobs where workspace_id = $1 and kind = 'ab_pick' and status = 'queued'`,
        [s.ws],
      )
    ).n,
    1,
  );
  await pause(false);
  const held = await one<{ n: number; open: number }>(
    `select count(*) filter (where ab_hold)::int n, count(*) filter (where ab_hold and send_after <> 'infinity')::int open from email_messages where email_id = $1`,
    [s.draft],
  );
  assert.deepEqual([held.n, held.open], [HALF, 0]);
  await runSend(s.ws);
  assert.equal(mine(s.ws).length, HALF);
});

test("a test warm-up held back waits for half of it to go, then picks", async () => {
  sent = [];
  const s = await setup();
  await doSend(s);
  await due(s);
  await pick(s.ws, s.draft);
  assert.equal((await ab(s)).winner, undefined, "nothing went yet: wait");
  await q(
    `update emails set ab = jsonb_set(ab, '{pick_at}', to_jsonb(now() - interval '25 hours')) where id = $1`,
    [s.draft],
  );
  await pick(s.ws, s.draft);
  assert.deepEqual(
    [(await ab(s)).winner, (await ab(s)).late],
    ["A", true],
    "a day late: picks from what went",
  );
});

test("too few people, or Gradual Send with a test, refuses and leaves the draft as it was", async () => {
  const s = await setup(TOO_FEW);
  await failsWith(doSend(s), "at least 25 people");
  await failsWith(
    doSend(s, { spread_hours: SPREAD_HOURS }),
    "don't work with an A/B test",
  );
  await failsWith(doSend(s, { ab: { versions: [] } }), "Add a version B");
  await failsWith(
    doSend(s, { ab: { versions: [versionB, versionB, versionB, versionB] } }),
    "up to 4 versions",
  );
  const d = await one<{ status: string; ab: unknown; subject: string }>(
    `select status, ab, subject from emails where id = $1`,
    [s.draft],
  );
  assert.deepEqual([d.status, d.ab, d.subject], ["draft", null, ""]);
  assert.equal(
    (
      await one<{ n: number }>(
        `select count(*)::int n from email_messages where email_id = $1`,
        [s.draft],
      )
    ).n,
    0,
  );
  assert.equal(
    (
      await one<{ n: number }>(
        `select count(*)::int n from email_variants where email_id = $1`,
        [s.draft],
      )
    ).n,
    0,
  );
});
