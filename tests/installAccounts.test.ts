// Identity's setup uses only the sign-in that came back to the browser that started it (src/lib/visitors/installAccounts.ts):
// Composio also lists one that somebody else finished from a link they were sent, and that account is never touched.
process.env.COMPOSIO_API_KEY = "ck_test";
process.env.SECRETS_KEY ||= "test-secrets-key-that-is-long-enough-1234";
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { accountFor, keepAccount } from "../src/lib/visitors/installAccounts.ts";

const WS = "0b000000-0000-4000-8000-000000000001";
const real = globalThis.fetch;
afterEach(() => void (globalThis.fetch = real));

/** Composio with these accounts for the workspace, and what was removed there. */
function composio(list: { id: string; status: string; user_id?: string; toolkit?: string }[]) {
  const dropped: string[] = [];
  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    const u = new URL(String(input));
    const id = /connected_accounts\/([^/]+)$/.exec(u.pathname)?.[1];
    if (id && init?.method === "DELETE") return dropped.push(id), new Response("{}");
    const shape = (a: (typeof list)[number]) => ({ id: a.id, status: a.status, user_id: a.user_id ?? WS, toolkit: { slug: a.toolkit ?? "github" } });
    if (id) {
      const a = list.find((x) => x.id === id);
      return a ? Response.json(shape(a)) : new Response("{}", { status: 404 });
    }
    const q = u.searchParams;
    return Response.json({ items: list.filter((a) => (a.user_id ?? WS) === q.get("user_ids") && (a.toolkit ?? "github") === q.get("toolkit_slugs")).map(shape) });
  }) as typeof fetch;
  return dropped;
}

/** The workspace's saved sign-ins, kept by tool. */
function base(saved: Record<string, string> = {}) {
  const db = {
    from: (table: string) => {
      let tool = "";
      const q = {
        select: () => q,
        eq: (k: string, v: string) => ((k === "tool" && (tool = v)), q),
        in: () => q,
        maybeSingle: async () => ({ data: table === "install_accounts" && saved[tool] ? { account: saved[tool] } : null, error: null }),
        upsert: async (r: { tool: string; account: string }) => ((saved[r.tool] = r.account), { error: null }),
      };
      return q;
    },
  };
  return { db: db as unknown as SupabaseClient, saved };
}

test("a working sign-in nobody finished here doesn't count", async () => {
  composio([{ id: "ca_stranger", status: "ACTIVE" }]);
  assert.equal(await accountFor(base().db, "github", WS), null);
  assert.equal(await accountFor(base({ github: "ca_mine" }).db, "github", WS), null, "ours was removed at Composio");
  composio([{ id: "ca_stranger", status: "ACTIVE" }, { id: "ca_mine", status: "ACTIVE" }]);
  assert.equal(await accountFor(base({ github: "ca_mine" }).db, "github", WS), "ca_mine");
  composio([{ id: "ca_mine", status: "EXPIRED" }]);
  assert.equal(await accountFor(base({ github: "ca_mine" }).db, "github", WS), null);
});

test("the sign-in that comes back is saved and replaces the last one", async () => {
  const dropped = composio([{ id: "ca_old1", status: "ACTIVE" }, { id: "ca_new1", status: "ACTIVE" }]);
  const b = base({ github: "ca_old1" });
  await keepAccount(b.db, "github", WS, "u", "ca_new1");
  assert.equal(b.saved.github, "ca_new1");
  assert.deepEqual(dropped, ["ca_old1"]);
});

test("another workspace's account, another tool's or a made-up one is refused", async () => {
  composio([{ id: "ca_other", status: "ACTIVE", user_id: "someone-else" }, { id: "ca_webflow", status: "ACTIVE", toolkit: "webflow" }]);
  const b = base();
  for (const id of ["ca_other", "ca_webflow", "ca_madeup", "../x", ""]) await assert.rejects(keepAccount(b.db, "github", WS, "u", id), id);
  assert.deepEqual(b.saved, {});
});
