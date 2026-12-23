import assert from "node:assert/strict";
import { test } from "node:test";
import { dockHere, groupChats, groupOf } from "../src/lib/agent/chats.ts";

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

test("chats fall under Today, Yesterday, Previous 7 days and Older by local day", () => {
  const now = new Date(2026, 11, 21, 15, 0);
  assert.equal(
    groupOf(new Date(2026, 11, 21, 0, 5).toISOString(), now),
    "Today",
  );
  assert.equal(
    groupOf(new Date(2026, 11, 20, 23, 59).toISOString(), now),
    "Yesterday",
  );
  assert.equal(
    groupOf(new Date(2026, 11, 15, 9, 0).toISOString(), now),
    "Previous 7 days",
  );
  assert.equal(groupOf(new Date(2026, 10, 1).toISOString(), now), "Older");
});

test("the list is newest first, drops empty groups and searches titles and places by every word", () => {
  const now = new Date(2026, 11, 21, 15, 0);
  const at = (d: number, h: number) => new Date(2026, 11, d, h).toISOString();
  const chats = [
    { id: "a", title: "Welcome emails", updatedAt: at(21, 9), place: null },
    {
      id: "b",
      title: "Spring plan",
      updatedAt: at(21, 14),
      place: { title: "Spring launch" },
    },
    {
      id: "c",
      title: "Old idea",
      updatedAt: new Date(2026, 5, 1).toISOString(),
      place: null,
    },
  ];
  const all = groupChats(chats, "", now);
  assert.deepEqual(
    all.map((x) => [x.g, x.rows.map((r) => r.id)]),
    [
      ["Today", ["b", "a"]],
      ["Older", ["c"]],
    ],
  );
  assert.deepEqual(
    groupChats(chats, "spring LAUNCH", now).flatMap((x) =>
      x.rows.map((r) => r.id),
    ),
    ["b"],
  );
  assert.deepEqual(groupChats(chats, "emails old", now), []);
});
