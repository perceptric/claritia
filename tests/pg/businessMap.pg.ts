// The business map (docs/tia-business-map-plan.md): two workspaces never mix, even on the server's full-access connection; only a
// person confirms; a read never repeats or brings back what a person settled; and the limits hold.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import pg from "pg";
import type { SupabaseClient } from "@supabase/supabase-js";
import { uuid7 } from "./ids.ts";
import type { SiteRead } from "../../src/lib/brand/scan.ts";
import type { BusinessReader } from "../../src/lib/business/fromSite.ts";
import { LINKS, ITEM_KINDS } from "../../src/lib/business/types.ts";
import { pgRpc } from "../../worker-intel/rpc.ts";
import { readBusiness } from "../../worker/businessRead.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const pool = new pg.Pool({ connectionString: url, max: 6 });
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
after(() => pool.end());
const sb = { rpc: pgRpc(pool) } as unknown as SupabaseClient;

/** Runs as a signed-in person, with row security on. */
async function as(user: string, sql: string, p: unknown[] = [], role = "authenticated") {
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)`, [user, JSON.stringify({ sub: user, role })]);
    await c.query(`set local role ${role}`);
    const r = await c.query(sql, p);
    await c.query("commit");
    return r.rows;
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
}

async function team() {
  const ws = uuid7();
  const user = uuid7();
  await q(`insert into workspaces (id, name) values ($1, 'map')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2)`, [user, `${user}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')`, [ws, user]);
  const kit = (await q(`select brand_scan_start($1, $2, 'https://www.acme.com/', null, null) as id`, [user, ws]))[0].id as string;
  return { ws, user, kit };
}
const save = async (t: { ws: string; user: string }, kind: string, name: string, links: unknown = null, id: string | null = null, rev: number | null = null) =>
  (await as(t.user, `select business_save($1, $2, $3, $4, '', $5::jsonb, $6) as id`, [t.ws, id, kind, name, links === null ? null : JSON.stringify(links), rev]))[0].id as string;
const suggest = async (ws: string, items: unknown[], links: unknown[] = [], kit: string | null = null) =>
  (await q(`select business_suggest($1, 'website', $2::jsonb, $3::jsonb, $4) as n`, [ws, JSON.stringify(items), JSON.stringify(links), kit]))[0].n as number;
const items = (ws: string) => q(`select id, kind, name, status, source, rev, confirmed_by from business_items where workspace_id = $1 order by kind, name`, [ws]);
const decide = (t: { ws: string; user: string }, ids: string[], status: string) => as(t.user, `select business_decide($1, $2, $3) as n`, [t.ws, ids, status]);

test("two workspaces with the same names never mix", async () => {
  const [a, b] = [await team(), await team()];
  const offerA = await save(a, "offer", "Wedding cakes");
  const whoB = await save(b, "audience", "Engaged couples");
  await save(b, "offer", "Wedding cakes");
  assert.equal((await as(a.user, `select * from business_items`)).length, 1);
  assert.equal((await as(b.user, `select * from business_items where workspace_id = $1`, [a.ws])).length, 0);
  // The database itself refuses a link across, whichever workspace it claims, with no row security in the way.
  for (const ws of [a.ws, b.ws]) await assert.rejects(q(`insert into business_links (workspace_id, from_item, to_item, kind) values ($1, $2, $3, 'is_for')`, [ws, offerA, whoB]), /Item not found|foreign key/);
  await assert.rejects(q(`update business_items set workspace_id = $1 where id = $2`, [b.ws, offerA]), /keeps its workspace/);
  await assert.rejects(save(a, "offer", "Wedding cakes", [{ kind: "is_for", item: whoB }], offerA), /Item not found/);
  await assert.rejects(save(b, "offer", "Mine now", null, offerA), /Item not found/);
  await assert.rejects(as(b.user, `select business_save($1, null, 'offer', 'x', '')`, [a.ws]), /Workspace not found/);
  await assert.rejects(as(b.user, `select business_decide($1, $2, 'dismissed')`, [a.ws, [offerA]]), /Workspace not found/);
  await decide(b, [offerA], "dismissed");
  assert.equal((await items(a.ws))[0]!.status, "confirmed");
});

test("only a person confirms, and people write only through the functions", async () => {
  const a = await team();
  await assert.rejects(q(`insert into business_items (workspace_id, kind, name, status) values ($1, 'offer', 'Cakes', 'confirmed')`, [a.ws]), /Only a person/);
  assert.equal(await suggest(a.ws, [{ kind: "offer", name: "Cakes", status: "confirmed" }]), 1);
  const [it] = await items(a.ws);
  assert.equal(it!.status, "suggested");
  await assert.rejects(q(`update business_items set status = 'confirmed' where id = $1`, [it!.id]), /Only a person/);
  await assert.rejects(as(a.user, `insert into business_items (workspace_id, kind, name) values ($1, 'offer', 'x')`, [a.ws]), /permission denied/);
  await assert.rejects(as(a.user, `update business_items set name = 'x'`), /permission denied/);
  await assert.rejects(as(a.user, `select business_suggest($1, 'tia', '[]')`, [a.ws]), /permission denied/);
  await assert.rejects(as(a.user, `select business_known($1)`, [a.ws]), /permission denied/);
  await assert.rejects(as(a.user, `select * from business_items`, [], "anon"), /permission denied/);
  await decide(a, [it!.id], "confirmed");
  assert.equal((await items(a.ws))[0]!.confirmed_by, a.user);
});

test("confirming an item confirms its links once both ends are, and editing dismisses the ones left out", async () => {
  const a = await team();
  const found = [{ kind: "offer", name: "Cakes" }, { kind: "audience", name: "Couples" }, { kind: "problem", name: "No time" }];
  const link = { kind: "is_for", from: "Cakes", to: "Couples", from_kind: "offer", to_kind: "audience" };
  await suggest(a.ws, found, [link, { kind: "solves", from: "Cakes", to: "No time", from_kind: "offer", to_kind: "problem" }]);
  const id = async (n: string) => (await items(a.ws)).find((i) => i.name === n)!.id as string;
  const links = () => q(`select kind, status from business_links where workspace_id = $1 order by kind`, [a.ws]);
  await decide(a, [await id("Cakes")], "confirmed");
  assert.deepEqual((await links()).map((l) => l.status), ["suggested", "suggested"]);
  await decide(a, [await id("Couples")], "confirmed");
  assert.deepEqual(await links(), [{ kind: "is_for", status: "confirmed" }, { kind: "solves", status: "suggested" }]);
  // Saved from the audience's end, the link still points from the offer.
  await save(a, "audience", "Couples", [], await id("Couples"));
  assert.equal((await links())[0]!.status, "dismissed");
  await suggest(a.ws, found, [link]);
  assert.equal((await links())[0]!.status, "dismissed");
  await save(a, "audience", "Couples", [{ kind: "is_for", item: await id("Cakes") }], await id("Couples"));
  assert.equal((await links())[0]!.status, "confirmed");
  await assert.rejects(save(a, "audience", "Couples", [{ kind: "backs_up", item: await id("Cakes") }], await id("Couples")), /can't be connected/);
});

test("a second read adds only what's new and never brings back a dismissed item", async () => {
  const a = await team();
  await suggest(a.ws, [{ kind: "offer", name: "Cakes" }, { kind: "offer", name: "Bread" }]);
  const bread = (await items(a.ws)).find((i) => i.name === "Bread")!;
  await decide(a, [bread.id], "dismissed");
  assert.equal(await suggest(a.ws, [{ kind: "offer", name: "  bread " }, { kind: "offer", name: "CAKES" }, { kind: "offer", name: "Pies" }]), 1);
  assert.deepEqual((await items(a.ws)).map((i) => [i.name, i.status]), [["Bread", "dismissed"], ["Cakes", "suggested"], ["Pies", "suggested"]]);
  // Another brand's site isn't this workspace's business.
  await q(`update workspaces set brand_kit_id = $1 where id = $2`, [a.kit, a.ws]);
  assert.equal(await suggest(a.ws, [{ kind: "offer", name: "Other brand" }], [], uuid7()), 0);
  assert.equal(await suggest(a.ws, [{ kind: "offer", name: "Own brand" }], [], a.kit), 1);
});

test("two people editing: the second is told", async () => {
  const a = await team();
  const id = await save(a, "offer", "Cakes");
  await save(a, "offer", "Wedding cakes", null, id, 0);
  await assert.rejects(save(a, "offer", "Party cakes", null, id, 0), /Someone changed/);
  await assert.rejects(save(a, "offer", "wedding CAKES"), /already have/);
});

test("200 items, also with reads running at once", async () => {
  const a = await team();
  const lot = (p: string) => Array.from({ length: 60 }, (_, i) => ({ kind: "offer", name: `${p}${i}` }));
  await Promise.all(["a", "b", "c", "d", "e"].map((p) => suggest(a.ws, lot(p))));
  assert.equal((await items(a.ws)).length, 200);
  await assert.rejects(save(a, "offer", "One more"), /Up to 200/);
  const [one] = await items(a.ws);
  await decide(a, [one!.id], "dismissed");
  await save(a, "offer", "One more");
  await assert.rejects(decide(a, [one!.id], "suggested"), /Up to 200/);
});

test("the database and the code agree on which items connect", async () => {
  for (const [kind, l] of Object.entries(LINKS))
    for (const from of ITEM_KINDS)
      for (const to of ITEM_KINDS) {
        const [r] = await q(`select business_link_fits($1, $2, $3) as ok`, [kind, from, to]);
        assert.equal(r.ok, l.from === from && l.to === to, `${kind} ${from} ${to}`);
      }
});

test("the runner reads a site once, replays it from the step cache, and drops what the page doesn't say", async () => {
  const a = await team();
  const read = {
    pages: [{ url: "https://acme.com/", raw: {} }],
    shots: [],
    text: "https://acme.com/\nWe bake wedding cakes for engaged couples in Leeds. Over 900 cakes delivered on time.",
    data: [{ url: "https://acme.com/", json: ['{"@type":"Product","name":"Wedding cakes","audience":{"@type":"Audience","audienceType":"Couples"}}'] }],
  } as unknown as SiteRead;
  let calls = 0;
  const reader = (async () => {
    calls++;
    return {
      raw: {
        items: [
          { kind: "proof", name: "900 cakes delivered", summary: "", quote: "Over 900 cakes delivered on time" },
          { kind: "proof", name: "Michelin star", summary: "", quote: "Awarded a Michelin star in 2025" },
          { kind: "goal", name: "Sell more", summary: "", quote: "We bake wedding cakes" },
        ],
        links: [{ kind: "backs_up", from: "900 cakes delivered", to: "Wedding cakes" }, { kind: "backs_up", from: "Michelin star", to: "Wedding cakes" }],
      },
      usage: { input_tokens: 0, output_tokens: 0 },
    };
  }) as unknown as BusinessReader;
  assert.equal(await readBusiness(sb, a.ws, a.kit, "https://acme.com/", read, reader), 3);
  assert.deepEqual((await items(a.ws)).map((i) => [i.kind, i.name, i.status, i.source]), [
    ["audience", "Couples", "suggested", "website"],
    ["offer", "Wedding cakes", "suggested", "website"],
    ["proof", "900 cakes delivered", "suggested", "website"],
  ]);
  assert.equal((await q(`select 1 from business_links where workspace_id = $1`, [a.ws])).length, 2);
  assert.equal(await readBusiness(sb, a.ws, a.kit, "https://acme.com/", read, reader), 0);
  assert.equal(calls, 1);
  // A model that fails still leaves what the site's own data says.
  const b = await team();
  await assert.rejects(readBusiness(sb, b.ws, b.kit, "https://acme.com/", read, (async () => { throw new Error("overloaded"); }) as BusinessReader), /overloaded/);
  assert.equal((await items(b.ws)).length, 2);
});
