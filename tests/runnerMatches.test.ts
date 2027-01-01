// A test's own pattern can't stop the runner every team shares (worker/matches.ts): a slow one fails its step in a
// moment, a real one answers as before.
import assert from "node:assert/strict";
import { test } from "node:test";
import { extractLink } from "../worker/mail.ts";
import { matches, SlowPattern } from "../worker/matches.ts";

const SLOW = /^(a+)+$/;
const TEXT = `${"a".repeat(60)}!`;

test("flaky: a pattern that would take years is stopped, and the next one still runs", () => {
  const at = Date.now();
  assert.throws(() => matches(SLOW, TEXT), SlowPattern);
  assert.ok(Date.now() - at < 2000);
  assert.equal(matches(/welcome/i, "Welcome back"), true);
  assert.equal(matches(/^bye/, "Welcome back"), false);
});

test("a link in an email: the first that matches, and a slow pattern stops there too", () => {
  const mail = { subject: "Hi", text: "", html: `<a href="https://a.test/one">1</a><a href="https://a.test/two?x=1&amp;y=2">2</a><a href="https://a.test/${TEXT}">3</a>`, receivedAt: "" };
  assert.equal(extractLink(mail, /two/), "https://a.test/two?x=1&y=2");
  assert.equal(extractLink(mail, /nope/), null);
  assert.throws(() => extractLink(mail, /\/(a+)+$/), SlowPattern);
});
