import assert from "node:assert/strict";
import { test } from "node:test";
import { SETTINGS_GROUPS, settingsTab } from "../src/lib/settingsTabs.ts";

test("settings list the demo's order: workspace, team, fields, tags, sender, brand, business, billing, developers; Integrations is the Apps page", () => {
  assert.deepEqual(
    SETTINGS_GROUPS.flatMap((g) => g.tabs.map((t) => t.id)),
    ["workspace", "team", "fields", "tags", "sender", "brand", "business", "link_domain", "billing", "keys", "webhooks", "profile"],
  );
  const ids = SETTINGS_GROUPS.flatMap((g) => g.tabs.map((t) => t.id));
  assert.equal(new Set(ids).size, ids.length, "each page once");
  for (const gone of ["project", "github", "test_alerts", "plan", "sources"]) assert.ok(!(ids as string[]).includes(gone), `${gone} no longer exists`);
});

test("old and unknown settings addresses land on a real page", () => {
  assert.equal(settingsTab("team"), "team");
  assert.equal(settingsTab("fields"), "fields", "Fields and Tags are Settings pages");
  assert.equal(settingsTab("tags"), "tags");
  assert.equal(settingsTab("members"), "team");
  assert.equal(settingsTab("sending"), "sender", "sending domains are Emails › Domains");
  assert.equal(settingsTab("webhooks"), "webhooks", "meeting webhooks moved here from Meeting settings");
  assert.equal(settingsTab("github"), "workspace");
  assert.equal(settingsTab(""), "workspace");
});

test("pages that moved out of Settings aren't listed there", () => {
  const ids = SETTINGS_GROUPS.flatMap((g) => g.tabs.map((t) => t.id)) as string[];
  for (const moved of ["calendar", "calendars", "payments", "sites", "identity", "account_alerts", "imports", "sync_log", "data_model", "lead_scoring", "icp"]) assert.ok(!ids.includes(moved), `${moved} isn't listed`);
  assert.equal(settingsTab("data_model"), "workspace", "the CRM's old pages open the first page");
  assert.equal(settingsTab("lead_scoring"), "workspace");
});
