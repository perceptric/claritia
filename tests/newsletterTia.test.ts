import { test } from "node:test";
import assert from "node:assert/strict";
import { ideasInput, readIdeas } from "../src/lib/newsletters/tia.ts";

// Tia's post ideas (docs/newsletter-v3-plan.md): only the JSON asked for counts, three at most, and the facts the
// model reads stay the same for the same posts, so the day's cache key holds.

const TWO_IDEAS = 2;
const MAX_IDEAS = 3;

test("reads ideas from an answer with words around the JSON", () => {
  const ideas = readIdeas('Here you go:\n{"ideas":[{"title":"  Why  we moved ","why":"Your move post was opened most."},{"title":"Q&A","why":""}]}\nDone.');
  assert.equal(ideas.length, TWO_IDEAS);
  assert.deepEqual(ideas[0], { title: "Why we moved", why: "Your move post was opened most." });
});

test("drops ideas without a title and keeps three at most", () => {
  const many = { ideas: [{ title: "" }, { title: "a" }, { title: "b" }, { title: "c" }, { title: "d" }] };
  const ideas = readIdeas(JSON.stringify(many));
  assert.equal(ideas.length, MAX_IDEAS);
  assert.equal(ideas[0]!.title, "a");
});

test("an answer that isn't the JSON asked for gives no ideas", () => {
  assert.deepEqual(readIdeas("Sorry, I can't."), []);
  assert.deepEqual(readIdeas('{"ideas": "none"}'), []);
  assert.deepEqual(readIdeas("{broken"), []);
});

test("the facts read the same for the same posts and mark web-only posts", () => {
  const x = { name: "Field Notes", description: null, posts: [{ title: "One", subtitle: "", at: null, sent: 0, opened: 0, views: 4, likes: 1, joined: 0 }] };
  assert.equal(ideasInput(x), ideasInput(structuredClone(x)));
  assert.match(ideasInput(x), /web only/);
  assert.doesNotMatch(ideasInput(x), /About:/);
});
