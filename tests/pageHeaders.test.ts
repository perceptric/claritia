// Which pages may be shown inside another site (src/lib/pageHeaders.ts): a team's forms and landing pages always, the
// app never.
import assert from "node:assert/strict";
import { test } from "node:test";
import { pageHeaders } from "../src/lib/pageHeaders.ts";

test("the app's pages can't be framed; a team's forms and landing pages can", () => {
  for (const p of ["/chat", "/forms/1/build", "/oauth/authorize", "/settings/api", "/", "/u/token", "/lists", "/forms"])
    assert.equal(pageHeaders(p, true)["X-Frame-Options"], "DENY", p);
  for (const p of ["/f/1", "/l/summer", "/l/summer/html", "/lp/x", "/m/1/a"]) assert.deepEqual(pageHeaders(p, true), {}, p);
});

test("only the app's own domain is kept to https", () => {
  assert.ok(pageHeaders("/chat", true)["Strict-Transport-Security"]);
  assert.equal(pageHeaders("/chat", false)["Strict-Transport-Security"], undefined);
});
