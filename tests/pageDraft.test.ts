// What's typed in a campaign's doc, brief or task description is never lost and never written over someone else's
// (src/lib/campaigns/pageDraft.ts), and someone's own quick changes to a task aren't taken for another person's.
import assert from "node:assert/strict";
import { test } from "node:test";
import { PageDrafts, type Copy, type PageIO } from "../src/lib/campaigns/pageDraft.ts";
import type { DocJson, TaskRow } from "../src/lib/campaigns/shape.ts";
import { writeTask } from "../src/lib/campaigns/taskWrites.ts";
import { QueryCache } from "../src/lib/queryCache.ts";

const doc = (text: string): DocJson => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
/** A page on the server, and the copy one screen has of it. */
function page() {
  const s = { server: { doc: doc("old"), rev: 1 } as Copy, screen: { doc: doc("old"), rev: 1 } as Copy, fail: false, reads: 0, d: new PageDrafts() };
  const io: PageIO = {
    known: () => s.screen,
    read: async () => (s.reads++, { ...s.server }),
    write: async (d, rev) => {
      await new Promise((r) => setTimeout(r, 5));
      if (s.fail) throw new Error("Offline");
      if (rev !== s.server.rev) return { rev, conflict: true };
      s.server = { doc: d, rev: rev + 1 };
      return { rev: rev + 1, conflict: false };
    },
    saved: (c) => void (s.screen = c),
  };
  return { s, io, type: (text: string, base: DocJson | null) => s.d.type("p", io, doc(text), base) };
}

test("typing saves, and the screen's copy becomes what was saved, so reopening the page shows it", async () => {
  const { s, type } = page();
  await type("new", doc("old"));
  assert.deepEqual([s.server, s.screen, s.d.get("p"), s.reads], [{ doc: doc("new"), rev: 2 }, { doc: doc("new"), rev: 2 }, undefined, 0]);
});

test("someone else saved the page meanwhile: theirs stays, what's typed is kept, and the person picks", async () => {
  for (const pick of ["theirs", "mine"] as const) {
    const { s, io, type } = page();
    s.server = { doc: doc("Tia's"), rev: 2 };
    await type("mine", doc("old"));
    await type("mine, more", doc("mine"));
    assert.deepEqual([s.server.doc, s.d.get("p")?.conflict, s.d.get("p")?.doc], [doc("Tia's"), true, doc("mine, more")]);
    await s.d[pick]("p", io);
    assert.deepEqual([s.server.doc, s.screen.doc, s.d.get("p")], pick === "mine" ? [doc("mine, more"), doc("mine, more"), undefined] : [doc("Tia's"), doc("Tia's"), undefined]);
  }
});

test("a newer copy already on the screen, but typed over the old one, is still someone else's change", async () => {
  const { s, type } = page();
  s.server = s.screen = { doc: doc("Tia's"), rev: 2 };
  await type("mine", doc("old"));
  assert.deepEqual([s.server.doc, s.d.get("p")?.conflict], [doc("Tia's"), true]);
});

test("a change to another field, like the title, isn't a conflict", async () => {
  const { s, type } = page();
  s.server.rev = 5;
  await type("new", doc("old"));
  assert.deepEqual([s.server, s.d.get("p")], [{ doc: doc("new"), rev: 6 }, undefined]);
});

test("typing while a save is out saves both in turn", async () => {
  const { s, type } = page();
  await Promise.all([type("one", doc("old")), type("two", doc("one")), type("three", doc("two"))]);
  assert.deepEqual([s.server.doc, s.d.get("p")], [doc("three"), undefined]);
});

test("a save that fails keeps what's typed, says so, and saves on the next try", async () => {
  const { s, io, type } = page();
  s.fail = true;
  await type("new", doc("old"));
  assert.deepEqual([s.d.get("p")?.doc, s.d.get("p")?.error], [doc("new"), "Offline"]);
  s.fail = false;
  await s.d.save("p", io);
  assert.deepEqual([s.server.doc, s.d.get("p")], [doc("new"), undefined]);
});

/** Just enough of supabase-js for saveTask: an update that lands only at its rev. */
function tasks(row: { id: string; rev: number }) {
  const from = () => {
    let at = -1;
    const o = {
      update: () => o,
      eq: (k: string, v: unknown) => ((at = k === "rev" ? (v as number) : at), o),
      select: async () => {
        await new Promise((r) => setTimeout(r, 5));
        return { data: at === row.rev ? [{ rev: ++row.rev }] : [], error: null };
      },
    };
    return o;
  };
  return { from } as unknown as Parameters<typeof writeTask>[0];
}

test("a description and two quick changes to one task all save, and every list gets the new rev", async () => {
  const row = { id: "t", rev: 3 };
  const c = new QueryCache();
  for (const key of ["campaign_tasks:w:", "campaign_tasks:w:p"]) c.set(key, [{ id: "t", rev: 3 }] as TaskRow[]);
  const rev = () => c.get<TaskRow[]>("campaign_tasks:w:p").data![0]!.rev;
  const sb = tasks(row);
  const out = await Promise.all([writeTask(sb, "w", "t", { doc: doc("x") }, rev, c), writeTask(sb, "w", "t", { status: "done" }, rev, c), writeTask(sb, "w", "t", { due: null }, rev, c)]);
  assert.deepEqual(out.map((r) => r.conflict), [false, false, false]);
  assert.deepEqual([rev(), c.get<TaskRow[]>("campaign_tasks:w:").data![0]!.rev], [6, 6]);
  row.rev++; // Someone else.
  assert.equal((await writeTask(sb, "w", "t", { status: "todo" }, rev, c)).conflict, true);
});
