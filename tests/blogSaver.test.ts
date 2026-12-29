// The post editor's saving (src/lib/blog/saver.ts): nothing written is lost when a save fails.
import assert from "node:assert/strict";
import { test } from "node:test";
import { makeSaver } from "../src/lib/blog/saver.ts";

type Change = Record<string, unknown>;
const refusal = (status: number) => Object.assign(new Error(`no ${status}`), { status });

/** A server that keeps one post. `next` holds what the coming saves do: fail with an error, or work. */
function setup(next: (Error | null | ((c: Change) => Error | null))[] = []) {
  const kept: Change = {};
  const sent: Change[] = [];
  const errors: unknown[] = [];
  const s = { rev: 0, conflicts: 0 };
  const saver = makeSaver({
    rev: 0,
    waitMs: 10_000,
    send: async (c, rev) => {
      sent.push(c);
      const n = next.shift() ?? null;
      const e = typeof n === "function" ? n(c) : n;
      if (e) throw e;
      if (rev !== s.rev) throw refusal(409);
      Object.assign(kept, c);
      return { rev: ++s.rev };
    },
    onSaved: () => {},
    onConflict: async () => void (s.conflicts += 1),
    onError: (e) => void errors.push(e),
  });
  return { saver, kept, sent, errors, s };
}

test("a save lost on the way is sent again by itself, under what was written since", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const x = setup([new TypeError("Failed to fetch"), refusal(503)]);
  x.saver.change({ body: "one", title: "T" });
  assert.equal(await x.saver.flush(), false);
  x.saver.change({ body: "two" });
  assert.equal(await x.saver.flush(), false);
  t.mock.timers.tick(4000);
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(x.kept, { body: "two", title: "T" });
  assert.equal(x.saver.unsaved(), false);
  // Said once, not at every try.
  assert.equal(x.errors.length, 1);
});

test("a slug someone else has doesn't hold back the words, and publishing waits for it", async () => {
  const taken = (c: Change) => ("slug" in c ? refusal(400) : null);
  const x = setup([taken, taken, taken, taken]);
  x.saver.change({ body: "words", slug: "taken", title: "T" });
  assert.equal(await x.saver.flush(), false);
  assert.deepEqual(x.kept, { body: "words", title: "T" });
  assert.equal(x.errors.length, 1);
  // Still not saved, and not sent over and over.
  const n = x.sent.length;
  assert.equal(await x.saver.flush(), false);
  assert.equal(x.sent.length, n);
  x.saver.change({ slug: "free" });
  assert.equal(await x.saver.flush(), true);
  assert.equal(x.kept.slug, "free");
});

test("when fields go one by one and the network drops, the rest wait", async () => {
  const x = setup([refusal(400), null, new TypeError("Failed to fetch")]);
  x.saver.change({ a: 1, b: 2, c: 3 });
  assert.equal(await x.saver.flush(), false);
  assert.deepEqual(x.kept, { a: 1 });
  assert.equal(await x.saver.flush(), true);
  assert.deepEqual(x.kept, { a: 1, b: 2, c: 3 });
});

test("a save someone beat loads the post again and drops ours", async () => {
  const x = setup();
  x.s.rev = 5;
  x.saver.change({ body: "mine" });
  await x.saver.flush();
  assert.equal(x.s.conflicts, 1);
  assert.equal(x.saver.unsaved(), false);
  assert.deepEqual(x.kept, {});
});
