// A form's own page must open the app on reload, while the form script keeps its address (src/lib/appPaths.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { appShellPath } from "../src/lib/appPaths.ts";

test("a form's page goes to the app; the script and everything else stay", () => {
  const id = "d1569387-1b2c-4d3e-8f90-a1b2c3d4e5f6";
  assert.equal(appShellPath(`/forms/${id}`), `/app-shell/forms/${id}`);
  assert.equal(appShellPath("/forms/new"), "/app-shell/forms/new");
  assert.equal(appShellPath("/forms/overview"), "/app-shell/forms/overview");
  assert.equal(appShellPath(`/forms/${id}/share`), `/app-shell/forms/${id}/share`);
  assert.equal(appShellPath("/forms/v1.js"), null, "the script customers paste");
  assert.equal(appShellPath("/forms/v1.3f9a2c.js"), null, "the hashed copy");
  assert.equal(appShellPath("/forms"), null);
  assert.equal(appShellPath("/contacts/abc"), null);
});

test("Landing pages' screens go to the app; the files a published page loads stay", () => {
  assert.equal(appShellPath("/pages/sites"), "/app-shell/pages/sites");
  assert.equal(appShellPath("/pages/d1569387-1b2c-4d3e-8f90-a1b2c3d4e5f6"), "/app-shell/pages/d1569387-1b2c-4d3e-8f90-a1b2c3d4e5f6");
  assert.equal(appShellPath("/pages/site.css"), null);
  assert.equal(appShellPath("/pages/embed.js"), null);
  assert.equal(appShellPath("/pages/inter.woff2"), null);
  assert.equal(appShellPath("/pages"), null);
});
