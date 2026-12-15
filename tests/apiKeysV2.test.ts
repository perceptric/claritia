// API keys v2 (src/lib/apiKeys.ts, docs/transactional-newsletter-v4-plan.md T2, T6): a test key starts clr_test_ and
// still reads as a key; Settings shows a longer start for it; scopes are the fixed list.
import assert from "node:assert/strict";
import { test } from "node:test";
import { isScope, keyFromHeader, makeKey, SCOPES } from "../src/lib/apiKeys.ts";

test("a test key starts clr_test_, reads from the header, and shows its first 12 characters", () => {
  const t = makeKey({ test: true });
  assert.match(t.key, /^clr_test_[A-Za-z0-9_-]{35}$/);
  assert.equal(keyFromHeader(`Bearer ${t.key}`), t.key);
  assert.equal(t.prefix, t.key.slice(0, 12));
  const live = makeKey();
  assert.equal(live.prefix.length, 8);
  assert.notEqual(live.key.slice(0, 9), "clr_test_");
});

test("scopes are the 10 left after Transactional and Newsletters, and nothing else", () => {
  assert.equal(SCOPES.length, 10);
  assert.equal(isScope("events:write"), true);
  assert.equal(isScope("emails:send"), false, "went with Transactional");
  assert.equal(isScope("newsletters:read"), false, "went with Newsletters");
  assert.equal(isScope("emails:delete"), false);
  assert.equal(isScope(null), false);
});
