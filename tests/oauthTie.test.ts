// A sign-in at another tool only finishes in the browser that started it (src/lib/sources/oauthTie.ts), and a tool's
// hook asks to be sent again when the database doesn't answer (src/lib/sources/hooks.ts).
process.env.SECRETS_KEY ||= "test-secrets-key-that-is-long-enough-1234";
import assert from "node:assert/strict";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { seal } from "../src/lib/seal.ts";
import { sourceHook } from "../src/lib/sources/hooks.ts";
import { signState } from "../src/lib/sources/oauth.ts";
import { stateHere, tieTo } from "../src/lib/sources/oauthTie.ts";

const at = (path: string, cookie?: string) => new Request(`https://app.test${path}`, { headers: cookie ? { cookie } : {} });
const start = (cookie?: string) => {
  const { tied, headers } = tieTo(at("/api/sources/connect", cookie));
  return { cookie: headers["set-cookie"].split(";")[0]!, back: `/api/sources/callback?state=${signState({ ws: "w", user: "u", kind: "hubspot", tied })}` };
};

test("a sign-in finishes in the browser that started it, and nowhere else", () => {
  const mine = start();
  assert.equal(stateHere(at(mine.back, `a=1; ${mine.cookie}`))?.ws, "w");
  assert.equal(stateHere(at(mine.back)), null, "a browser that started nothing");
  assert.equal(stateHere(at(mine.back, start().cookie)), null, "a browser that started its own");
  assert.equal(stateHere(at(`/x?state=${signState({ ws: "w", user: "u", kind: "hubspot" })}`, mine.cookie)), null, "a link tied to no browser");
  // A second tab doesn't break the first.
  const second = start(mine.cookie);
  assert.ok(stateHere(at(mine.back, second.cookie)));
  assert.ok(stateHere(at(second.back, second.cookie)));
});

test("a hook gets 503 when the database doesn't answer, so the tool sends it again", async () => {
  const UNAVAILABLE = 503;
  const db = (down: boolean, found = true) =>
    ({
      from: (table: string) => {
        const row = table === "sources" ? { kind: "typeform", status: "active" } : { hook_sealed: seal('{"token":"t","secret":null}') };
        const b = { select: () => b, eq: () => b, maybeSingle: async () => (down ? { data: null, error: { message: "timeout" } } : { data: found ? row : null, error: null }) };
        return b;
      },
      rpc: async () => ({ data: 1, error: null }),
    }) as unknown as SupabaseClient;
  const req = { url: "https://a.test/api/hooks/typeform/x?t=t", body: "{}", headers: new Headers(), method: "POST" };
  const id = "0b000000-0000-4000-8000-000000000001";
  assert.equal((await sourceHook(db(true), "typeform", id, req)).status, UNAVAILABLE);
  assert.notEqual((await sourceHook(db(false), "typeform", id, req)).status, UNAVAILABLE);
  const NOT_FOUND = 404;
  assert.equal((await sourceHook(db(false, false), "typeform", id, req)).status, NOT_FOUND);
});
