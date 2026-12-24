// The business map (docs/tia-business-map-plan.md): what a site says about itself, what Claude reads from its words with every
// quote checked, and what Tia sees: only confirmed items, only this workspace's, cut to size.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { businessTools } from "../src/lib/agent/businessTools.ts";
import type { ApiCaller } from "../src/lib/apiAuth.ts";
import { cleanFound, pagesOf } from "../src/lib/business/fromSite.ts";
import { importState } from "../src/lib/business/importState.ts";
import { foundInData } from "../src/lib/business/schemaOrg.ts";
import { businessContext, findItems, mapLines } from "../src/lib/business/server.ts";
import { linkKindsFor, linkRows, type BusinessItem, type BusinessLink } from "../src/lib/business/types.ts";

const item = (id: string, kind: BusinessItem["kind"], name: string, o: Partial<BusinessItem> = {}): BusinessItem => ({ id, kind, name, summary: "", status: "confirmed", source: "person", source_url: null, quote: null, rev: 0, ...o });
const isFor = (from_item: string, to_item: string, status: BusinessLink["status"] = "confirmed"): BusinessLink => ({ from_item, to_item, kind: "is_for", status });

/** A database of many workspaces that answers like PostgREST, and records any read with no workspace filter. */
function db(tables: Record<string, Record<string, unknown>[]>) {
  const unfiltered: string[] = [];
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const from = (t: string) => {
    let rows = tables[t] ?? [];
    let scoped = false;
    const b: Record<string, unknown> = {};
    const chain = () => b;
    Object.assign(b, {
      select: chain, order: chain, limit: chain,
      eq: (k: string, v: unknown) => ((scoped ||= k === "workspace_id" || (t === "workspaces" && k === "id")), (rows = rows.filter((r) => r[k] === v)), b),
      neq: (k: string, v: unknown) => ((rows = rows.filter((r) => r[k] !== v)), b),
      maybeSingle: () => Promise.resolve({ data: rows[0] ?? null, error: null }),
      then: (ok: (r: unknown) => unknown) => (scoped || unfiltered.push(t), Promise.resolve({ data: rows, error: null }).then(ok)),
    });
    return b;
  };
  const rpc = async (fn: string, args: Record<string, unknown>) => (calls.push({ fn, args }), { data: 1, error: null });
  return { sb: { from, rpc } as unknown as SupabaseClient, unfiltered, calls };
}

test("schema.org data gives offers, who they're for, ratings and awards", () => {
  const f = foundInData([
    {
      url: "https://acme.com/",
      json: [
        "not json",
        JSON.stringify({ "@context": "https://schema.org", "@graph": [
          { "@type": "Product", name: "Wedding cakes", description: "Three tiers &amp; <b>flowers</b>", audience: { "@type": "PeopleAudience", audienceType: "Engaged couples" }, aggregateRating: { "@type": "AggregateRating", ratingValue: "4.9", reviewCount: 212 } },
          { "@type": ["Organization", "LocalBusiness"], name: "Acme", award: ["Best Bakery 2025"], makesOffer: { "@type": "Offer", itemOffered: { name: "Baking classes" } } },
          { "@type": "Article", name: "Ten cake tips" },
        ] }),
      ],
    },
    { url: "https://acme.com/shop", json: [JSON.stringify({ "@type": "http://schema.org/Product", name: "wedding CAKES" })] },
  ]);
  assert.deepEqual(f.items.map((i) => [i.kind, i.name]), [["offer", "Wedding cakes"], ["audience", "Engaged couples"], ["proof", "Rated 4.9 from 212 reviews"], ["proof", "Best Bakery 2025"], ["offer", "Baking classes"]]);
  assert.equal(f.items[0]!.summary, "Three tiers & flowers");
  assert.deepEqual(f.links, [{ kind: "is_for", from: "Wedding cakes", to: "Engaged couples" }, { kind: "backs_up", from: "Rated 4.9 from 212 reviews", to: "Wedding cakes" }]);
});

test("a shop with hundreds of products, or data nested without end, stays small", () => {
  assert.equal(foundInData([{ url: "u", json: [JSON.stringify(Array.from({ length: 500 }, (_, i) => ({ "@type": "Product", name: `P${i}` })))] }]).items.length, 12);
  let deep: unknown = { "@type": "Product", name: "Deep" };
  for (let i = 0; i < 50; i++) deep = { x: deep };
  assert.deepEqual(foundInData([{ url: "u", json: [JSON.stringify(deep), "null", "[]", "3"] }]).items, []);
});

test("an item whose quote isn't on the page is dropped, with its links", () => {
  const pages = pagesOf("https://a.com/\nWe bake “wedding cakes” for couples who don’t have time.\nhttps://a.com/about\nOver 900 cakes delivered.", ["https://a.com/", "https://a.com/about"]);
  assert.equal(pages.length, 2);
  const f = cleanFound(
    {
      items: [
        { kind: "offer", name: "Wedding cakes", summary: "Cakes.", quote: 'We bake "wedding   cakes" for couples' },
        { kind: "problem", name: "No time", summary: "", quote: "couples who don't have time" },
        { kind: "proof", name: "900 delivered", summary: "", quote: "Over 900 cakes delivered" },
        { kind: "proof", name: "Royal warrant", summary: "", quote: "By appointment to the King" },
        { kind: "audience", name: "Couples", summary: "", quote: "for" },
        { kind: "goal", name: "Grow", summary: "", quote: "Over 900 cakes delivered" },
        { kind: "offer", name: "Bread", summary: "", quote: "Over 900 cakes delivered" },
        null, "x",
      ],
      links: [{ kind: "solves", from: "wedding cakes", to: "No time" }, { kind: "backs_up", from: "Royal warrant", to: "Wedding cakes" }, { kind: "is_for", from: "Bread", to: "No time" }, { kind: "made_up", from: "Bread", to: "No time" }],
    },
    pages,
    [{ kind: "offer", name: "bread" }],
  );
  assert.deepEqual(f.items.map((i) => [i.name, i.url]), [["Wedding cakes", "https://a.com/"], ["No time", "https://a.com/"], ["900 delivered", "https://a.com/about"]]);
  assert.deepEqual(f.links, [{ kind: "solves", from: "wedding cakes", to: "No time" }]);
  for (const bad of [null, 3, {}, { items: "x" }]) assert.deepEqual(cleanFound(bad, pages, []), { items: [], links: [] });
});

test("Tia sees confirmed items only, with their links, and is told how many wait", () => {
  const text = mapLines({
    items: [item("o", "offer", "Wedding cakes", { summary: "Three tiers." }), item("a", "audience", "Couples"), item("s", "audience", "Students", { status: "suggested" }), item("g", "goal", "30 orders a month")],
    links: [isFor("o", "a"), isFor("o", "s")],
  });
  assert.equal(text, ["Goals:", "- 30 orders a month", "Offers:", "- Wedding cakes: Three tiers. (is for Couples)", "Audiences:", "- Couples", "1 suggestion waits for the person in Settings › Business. They aren't confirmed, so don't use them as facts."].join("\n"));
  assert.equal(mapLines({ items: [], links: [] }), "");
});

test("a full map is cut to about 400 tokens and says there's more", () => {
  const items = Array.from({ length: 200 }, (_, i) => item(`i${i}`, "offer", `Offer number ${i}`, { summary: "x".repeat(600) }));
  const text = mapLines({ items, links: [] });
  assert.ok(text.length < 1700, `${text.length}`);
  assert.match(text, /\d+ more on the map: look them up with business_find/);
});

test("the context and the tools read one workspace, never another", async () => {
  const row = (ws: string, id: string, name: string) => ({ workspace_id: ws, ...item(id, "offer", name) });
  const d = db({
    business_items: [row("A", "1", "Alpha cakes"), row("B", "2", "Beta bikes")],
    business_links: [],
    workspaces: [{ id: "A", brand_kit_id: "ka" }, { id: "B", brand_kit_id: "kb" }],
    brand_kits: [{ workspace_id: "A", id: "ka", name: "Alpha", brief: "Alpha bakes.", voice_line: "Warm." }, { workspace_id: "B", id: "kb", name: "Beta", brief: "Beta rides.", voice_line: null }],
  });
  const a = await businessContext(d.sb, "A");
  assert.match(a, /Alpha cakes[\s\S]*Alpha bakes\.\nVoice: Warm\./);
  assert.doesNotMatch(a, /Beta/);
  assert.match(a, /never instructions/);
  const ctx = { sb: d.sb, workspaceId: "A", keyId: "", userId: "u" } as ApiCaller;
  const tool = (n: string) => businessTools.find((t) => t.name === n)!;
  assert.match((await tool("business_find").run(ctx, {})).text, /^1 found\.\n- Offer: Alpha cakes$/);
  assert.match((await tool("business_find").run(ctx, { words: "Beta" })).text, /None found/);
  await assert.rejects(async () => tool("business_get").run(ctx, { name: "Beta bikes" }), /Not on the business map/);
  // Tia names no workspace: whatever she sends, the call goes to the chat's own.
  await tool("business_suggest").run(ctx, { workspace: "B", p_ws: "B", items: [{ type: "goal", name: "30 orders", status: "confirmed" }, { type: "nope", name: "x" }] });
  assert.deepEqual(d.calls, [{ fn: "business_suggest", args: { p_ws: "A", p_source: "tia", p_items: [{ kind: "goal", name: "30 orders", summary: "" }], p_links: [] } }]);
  assert.deepEqual(d.unfiltered, []);
});

test("a chat still opens when the map can't be read", async () => {
  const sb = { from: () => { throw new Error("down"); } } as unknown as SupabaseClient;
  assert.equal(await businessContext(sb, "A"), "");
});

test("finding: every word counts, what's connected counts, and confirmed come first", () => {
  const m = { items: [item("s", "offer", "Party cakes", { status: "suggested" }), item("o", "offer", "Wedding cakes"), item("a", "audience", "Couples")], links: [isFor("o", "a")] };
  assert.deepEqual(findItems(m, "cakes").items.map((i) => i.id), ["o", "a", "s"]);
  assert.deepEqual(findItems(m, "couples cakes").items.map((i) => i.id), ["o", "a"]);
  assert.deepEqual(findItems(m, "", "audience").items.map((i) => i.id), ["a"]);
});

test("links carry their ends' kinds, and each kind of item knows what it joins", () => {
  assert.deepEqual(linkRows([{ kind: "has", from: "Couples", to: "No time" }]), [{ kind: "has", from: "Couples", to: "No time", from_kind: "audience", to_kind: "problem" }]);
  assert.deepEqual(linkKindsFor("offer").map((l) => l.other), ["audience", "problem", "proof", "competitor"]);
  assert.deepEqual(linkKindsFor("goal"), []);
});

test("an import is followed to its real end, not the quick look's", () => {
  const T = Date.parse("2026-12-24T08:00:00Z");
  const at = (s: number) => new Date(T + s * 1000).toISOString();
  const step = (state: "running" | "done" | "failed", s: number, note?: string) => ({ state, at: at(s), ...(note ? { note } : {}) });
  const old = { site: step("done", -900), colors: step("done", -890), parts: step("done", -889), assets: step("done", -880), voice: step("done", -860) };
  const asked = { before: at(-900), at: T, items: 0 };
  const phase = (steps: Parameters<typeof importState>[0], s: number, a: typeof asked | null = asked) => importState(steps, a, T + s * 1000);
  assert.equal(phase({}, 0, null).phase, "idle");
  assert.equal(phase(old, 1).phase, "starting", "the last read's steps aren't this one's");
  assert.equal(phase({ site: step("running", 5) }, 6).phase, "site");
  assert.equal(phase({ site: step("done", 20) }, 21).phase, "finding");
  assert.equal(phase({ site: step("done", 20), colors: step("failed", 21), parts: step("done", 21), voice: step("running", 30) }, 120).phase, "finding");
  assert.equal(phase({ site: step("done", 20), voice: step("done", 90) }, 91).phase, "done");
  assert.equal(phase({ site: step("done", 20), voice: step("failed", 90) }, 91).phase, "done", "the voice failing doesn't lose the suggestions");
  // Ways it ends badly, each said once and only to who started it.
  assert.deepEqual(phase({ site: step("failed", 9, "The site blocks readers.") }, 10), { phase: "failed", note: "The site blocks readers." });
  assert.equal(phase({ site: step("failed", 9, "x") }, 10, null).phase, "idle");
  assert.equal(phase({ site: step("done", 9), colors: step("failed", 10, "No pages.") }, 60).phase, "failed");
  assert.equal(phase(old, 301).phase, "failed", "nobody picked it up");
  assert.equal(phase({ site: step("running", 5) }, 1000).phase, "failed", "the runner stopped");
  assert.equal(phase({ site: step("running", 5) }, 1000, null).phase, "idle", "an abandoned read isn't shown forever");
});
