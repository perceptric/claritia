// Social accounts built in (docs/tia-campaigns-plan.md Part 6): reading the network's return, the partner API's
// answers and errors, and making a workspace's brand only once.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beganCookie, beganElsewhere, REASON_TEXT, returnOf, returnUrl } from "../src/lib/social/shape.ts";
import { brandName, ensureBrand, partnerCall, socialView } from "../src/lib/social/partner.ts";
import { seal } from "../src/lib/seal.ts";

const HTTP_OK = 200;
const HTTP_NO_CONTENT = 204;
const HTTP_CONFLICT = 409;
const LONG_NAME = 80;
const NAME_MAX = 60;

test("the network's return reads as connected, a pick or an error", () => {
  assert.deepEqual(returnOf(new URLSearchParams("cb_status=connected&network=linkedin")), { status: "connected", network: "linkedin", pick: "", reason: "" });
  assert.equal(returnOf(new URLSearchParams("cb_status=pick&pick=tok_1")).pick, "tok_1");
  assert.equal(returnOf(new URLSearchParams("cb_status=error&reason=taken")).reason, "taken");
  assert.equal(returnOf(new URLSearchParams("cb_status=weird")).status, "none");
  assert.equal(returnOf(new URLSearchParams("")).status, "none");
  assert.equal(returnUrl("https://app.tryclaritia.com"), "https://app.tryclaritia.com/social/accounts");
});

test("every reason the network can send has words, and none names the tool behind it", () => {
  for (const r of ["cancelled", "failed", "expired", "used", "no_accounts", "taken", "plan_limit"]) assert.ok(REASON_TEXT[r], r);
  for (const t of Object.values(REASON_TEXT)) assert.ok(!/capybaroar/i.test(t), t);
});

test("brand names are trimmed to what the partner API takes", () => {
  assert.equal(brandName("  Acme  "), "Acme");
  assert.equal(brandName("x".repeat(LONG_NAME)).length, NAME_MAX);
  assert.equal(brandName("  "), "Claritia workspace");
});

test("partner calls send the partner key and turn errors into plain words", async () => {
  const seen: { url: string; auth: string }[] = [];
  const ok = (async (url: string, init: RequestInit) => {
    seen.push({ url, auth: new Headers(init.headers).get("authorization") ?? "" });
    return new Response(JSON.stringify({ id: "b1" }), { status: HTTP_OK });
  }) as typeof fetch;
  assert.deepEqual(await partnerCall("/brands", { method: "POST", body: {} }, { fetcher: ok, base: "https://cb.test", key: "cb_partner_x" }), { id: "b1" });
  assert.deepEqual(seen[0], { url: "https://cb.test/api/partner/brands", auth: "Bearer cb_partner_x" });

  const gone = (async () => new Response(null, { status: HTTP_NO_CONTENT })) as typeof fetch;
  assert.equal(await partnerCall("/brands/b1/channels/c1", { method: "DELETE" }, { fetcher: gone, base: "https://cb.test", key: "k" }), undefined);

  const taken = (async () => new Response(JSON.stringify({ error: { code: "taken", message: "That account is in use." } }), { status: HTTP_CONFLICT })) as typeof fetch;
  await assert.rejects(partnerCall("/x", {}, { fetcher: taken, base: "https://cb.test", key: "k" }), /That account is in use\./);
  await assert.rejects(partnerCall("/x", {}, { fetcher: taken, base: "https://cb.test", key: "" }), /aren't available/);
});

/** A database with no saved social brand yet. */
const emptyDb = () => {
  const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: null, error: null }) };
  return { from: () => q } as unknown as SupabaseClient;
};

test("the first connect makes a brand for the workspace and saves its key", async () => {
  const calls: { path: string; body: unknown }[] = [];
  const call = (async (path: string, init: { body?: unknown } = {}) => {
    calls.push({ path, body: init.body });
    return path === "/brands" ? { id: "brand_9" } : { key: "cbr_brand_abc" };
  }) as typeof partnerCall;
  const saved: unknown[] = [];
  const got = await ensureBrand(emptyDb(), { ws: "ws_1", wsName: "Acme", user: "u1", owner: true, call, save: async (c) => saved.push(c) });
  assert.deepEqual(got, { brandId: "brand_9", key: "cbr_brand_abc" });
  assert.deepEqual(calls, [
    { path: "/brands", body: { name: "Acme", external_id: "ws_1" } },
    { path: "/brands/brand_9/keys", body: undefined },
  ]);
  assert.deepEqual(saved, [{ type: "key", values: { api_key: "cbr_brand_abc", brand_id: "brand_9" } }]);
});

test("a brand the social service no longer has shows no accounts, and connecting makes it again", async () => {
  process.env.SECRETS_KEY ||= "test-secret-key-0123456789-abcdefghijklmnop";
  process.env.CAPYBAROAR_PARTNER_KEY ||= "k";
  const rows: Record<string, unknown> = { sources: { id: "s1", status: "connected" }, source_secrets: { sealed: seal(JSON.stringify({ type: "key", values: { api_key: "old", brand_id: "b_old" } })) } };
  const db = { from: (t: string) => { const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: rows[t], error: null }) }; return q; } } as unknown as SupabaseClient;
  const service = (status: number) =>
    ((path: string, init: { method?: string; body?: unknown }) =>
      partnerCall(path, init, { base: "https://cb.test", key: "k", fetcher: (async (url: string) => {
        if (url.endsWith("/networks")) return Response.json({ networks: [] });
        if (url.endsWith("/brands/b_old")) return Response.json({ error: { message: "Brand not found." } }, { status });
        return Response.json(url.endsWith("/keys") ? { key: "new" } : { id: "b_new" });
      }) as typeof fetch })) as typeof partnerCall;
  const make = (status: number, owner = true) => ensureBrand(db, { ws: "w", wsName: "Acme", user: "u", owner, call: service(status), save: async () => null });
  assert.deepEqual((await socialView(db, "w", service(404))).channels, []);
  assert.deepEqual(await make(404), { brandId: "b_new", key: "new" });
  await assert.rejects(make(404, false), /workspace owner/);
  // The service being down isn't the brand being gone.
  await assert.rejects(socialView(db, "w", service(503)), /Brand not found/);
  await assert.rejects(make(503), /Brand not found/);
});

test("a sign-in finishes in the workspace that began it", () => {
  const cookie = beganCookie("ws_1").split(";")[0]!;
  assert.equal(beganElsewhere(`theme=dark; ${cookie}`, "ws_1"), false);
  assert.equal(beganElsewhere(cookie, "ws_2"), true);
  assert.equal(beganElsewhere(null, "ws_2"), false);
});
