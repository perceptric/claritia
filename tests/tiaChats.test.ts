import assert from "node:assert/strict";
import { test } from "node:test";
import { dockHere, groupChats } from "../src/lib/agent/chats.ts";

const ID = "3f2b8c1e-9a7d-4c2b-8e1f-0a1b2c3d4e5f";

test("the box shows on lists and settings, not where Tia already is or in full-page editors", () => {
  for (const [route, id] of [
    ["emails", "automations"],
    ["audiences", ""],
    ["forms", ""],
    ["templates", "forms"],
    ["blog", ""],
    ["identity", ""],
    ["identity", "accounts"],
    ["settings", "brand"],
  ])
    assert.equal(dockHere(route, id), true, `${route}/${id}`);
  for (const [route, id] of [
    ["chat", ""],
    ["chat", ID],
    ["campaigns", ""],
    ["social", "calendar"],
    ["forms", ID],
    ["forms", `${ID}/results`],
    ["blog", ID],
    ["pages", ID],
    ["emails", "campaigns/group/x"],
  ])
    assert.equal(dockHere(route, id), false, `${route}/${id}`);
});

const at = (d: number) => new Date(Date.UTC(2026, 11, d)).toISOString();
const chat = (id: string, day: number, more: object = {}) => ({ id, title: id, updatedAt: at(day), place: null, ...more });
const ids = (groups: { label: string; rows: { id: string }[] }[]) => groups.map((g) => [g.label, g.rows.map((r) => r.id)]);

test("chats group by what they're about: Pinned first, the newest topic next, Recents last", () => {
  const chats = [
    chat("form", 3, { topic: "forms" }),
    chat("mail-old", 1, { topic: "emails" }),
    chat("other", 20, { topic: "other" }),
    chat("mail", 9, { topic: "emails" }),
    chat("pin-old", 2, { topic: "emails", pinnedAt: at(4) }),
    chat("pin", 1, { topic: "forms", pinnedAt: at(5) }),
  ];
  assert.deepEqual(ids(groupChats(chats)), [
    ["Pinned", ["pin", "pin-old"]],
    ["Email writing", ["mail", "mail-old"]],
    ["Form building", ["form"]],
    ["Recents", ["other"]],
  ]);
});

test("a chat with no topic yet goes by the page it started on, else Recents", () => {
  const chats = [chat("a", 3, { place: { route: "blog", title: "Blog" } }), chat("b", 2, { place: { route: "settings", title: "Settings" } }), chat("c", 1)];
  assert.deepEqual(ids(groupChats(chats)), [
    ["Blog writing", ["a"]],
    ["Recents", ["b", "c"]],
  ]);
});

test("the search reads names and pages by every word", () => {
  const chats = [chat("Welcome emails", 2), chat("Plan", 3, { place: { title: "Spring launch" } })];
  assert.deepEqual(groupChats(chats, "spring PLAN").flatMap((g) => g.rows.map((r) => r.id)), ["Plan"]);
  assert.deepEqual(groupChats(chats, "emails plan"), []);
});
