import assert from "node:assert/strict";
import { test } from "node:test";
import {
  docText,
  docWords,
  metaFit,
  postUrl,
  readMinutes,
  slugify,
  statusOf,
} from "../src/lib/blog/post.ts";

const doc = {
  type: "doc" as const,
  content: [
    {
      type: "heading",
      attrs: { level: 2 },
      content: [{ type: "text", text: "What's working?" }],
    },
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Find the ten pages " },
        {
          type: "text",
          marks: [{ type: "bold" }],
          text: "that bring signups.",
        },
      ],
    },
    {
      type: "bulletList",
      content: [
        {
          type: "listItem",
          content: [
            {
              type: "paragraph",
              content: [{ type: "text", text: "Keep them fresh" }],
            },
          ],
        },
      ],
    },
    { type: "paragraph" },
  ],
};

test("reads every block's text a line, marks joined", () => {
  assert.equal(
    docText(doc),
    "What's working?\nFind the ten pages that bring signups.\nKeep them fresh",
  );
  assert.equal(docText(null), "");
});

test("counts words, not dashes or bullets", () => {
  assert.equal(docWords(doc), 12);
  assert.equal(
    docWords({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "one — two - 3" }],
        },
      ],
    }),
    3,
  );
});

test("reads at least a minute", () => {
  assert.equal(readMinutes(0), 1);
  assert.equal(readMinutes(1150), 5);
});

test("makes a clean slug", () => {
  assert.equal(slugify("The 3-question audit!"), "the-3-question-audit");
  assert.equal(slugify("  Café & crème brûlée  "), "cafe-and-creme-brulee");
  assert.equal(slugify("a".repeat(100) + " b").length, 80);
  assert.equal(slugify("x".repeat(79) + " y"), "x".repeat(79));
});

test("checks the meta description's length", () => {
  assert.equal(metaFit("short"), "short");
  assert.equal(metaFit("x".repeat(140)), "ok");
  assert.equal(metaFit("x".repeat(161)), "long");
});

test("is scheduled with a future date, published once live in a CMS, else a draft", () => {
  const live = { cms: "wordpress" as const, url: "x", live: true };
  assert.equal(
    statusOf({ published: live, date: "2026-12-21" }, "2026-12-21"),
    "published",
  );
  assert.equal(
    statusOf({ published: live, date: "2027-01-01" }, "2026-12-21"),
    "scheduled",
  );
  assert.equal(
    statusOf({ published: { ...live, live: false }, date: null }, "2026-12-21"),
    "draft",
  );
  assert.equal(
    statusOf({ published: null, date: "2026-12-28" }, "2026-12-21"),
    "scheduled",
  );
  assert.equal(
    statusOf({ published: null, date: null }, "2026-12-21"),
    "draft",
  );
});

test("builds the post's address", () => {
  assert.equal(postUrl("momos.com/", "x"), "momos.com/blog/x");
});
