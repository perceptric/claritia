// The draft Tia writes is the piece on the campaign's calendar (src/lib/campaigns/pieceLink.ts, docs/tia-works-plan.md),
// against a stand-in database: the piece takes its draft's id once however many times or at once it's asked, a failed
// save leaves no dead id, a retry goes on with the draft it had, and a campaign's email isn't written loose.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { draftIdFor, dropDraftId, emailAround, pieceOf, pieceWritten } from "../src/lib/campaigns/pieceLink.ts";
import { unwritten } from "../src/lib/campaigns/pieces.ts";
import { writePieces } from "../src/lib/campaigns/server.ts";
import type { Item } from "../src/lib/campaigns/shape.ts";
import { emailTools } from "../src/lib/emails/mcp.ts";
import { newBlock, newSection, readEmailDoc } from "../src/lib/design/email/doc.ts";

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const [WS, PLAN, OWNER] = [randomUUID(), randomUUID(), randomUUID()];

/** Enough of the database's query builder for these reads and writes; `fail` turns the next insert into a table down. */
function world(items: Partial<Item>[]) {
  const db: Record<string, Row[]> = {
    campaign_items: items.map((i, n) => ({ id: randomUUID(), plan_id: PLAN, workspace_id: WS, kind: "email", app: "claritia", title: `Email ${n + 1}`, status: "idea", ref: "", goes_out: `2027-01-0${n + 1}T09:00:00Z`, position: n, ...i })),
    campaign_tasks: [],
    emails: [],
    workspace_members: [{ workspace_id: WS, user_id: OWNER, role: "owner" }],
  };
  const jobs: Row[] = [];
  const fail: { insert?: string } = {};
  const from = (table: string) => {
    const filters: ((r: Row) => boolean)[] = [];
    let patch: Row | null = null;
    let add: Row | null = null;
    let one = false;
    const run = () => {
      const rows = (db[table] ??= []);
      if (add) {
        if (fail.insert === table) return { data: null, error: { message: "disk full" } };
        if (add.id && rows.some((r) => r.id === add!.id)) return { data: null, error: { code: "23505", message: "duplicate" } };
        const row: Row = { id: randomUUID(), rev: 0, status: "todo", ...add };
        rows.push(row);
        return { data: one ? { ...row } : [{ ...row }], error: null };
      }
      const hit = rows.filter((r) => filters.every((f) => f(r)));
      if (patch) hit.forEach((r) => Object.assign(r, patch, { rev: (r.rev ?? 0) + 1 }));
      const data = hit.map((r) => ({ ...r }));
      return { data: one ? (data[0] ?? null) : data, count: data.length, error: null };
    };
    const q: Row = {
      select: () => q, order: () => q, limit: () => q,
      insert: (r: Row) => ((add = r), q),
      update: (r: Row) => ((patch = r), q),
      eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), q),
      is: (k: string, v: unknown) => (filters.push((r) => (r[k] ?? null) === v), q),
      in: (k: string, v: unknown[]) => (filters.push((r) => v.includes(r[k])), q),
      single: () => ((one = true), q),
      maybeSingle: () => ((one = true), q),
      then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve().then(run).then(ok, no),
    };
    return q;
  };
  const sb = { from, rpc: async (fn: string, args: Row) => (jobs.push({ fn, ...args }), { data: randomUUID(), error: null }) } as never;
  const ctx = (campaignId?: string) => ({ sb, workspaceId: WS, keyId: "", userId: OWNER, ...(campaignId ? { campaignId } : {}) });
  return { db, sb, ctx, jobs, fail, items: db.campaign_items as Item[] };
}
const refusal = (p: Promise<unknown>) => p.then(() => assert.fail("expected a refusal"), (e: Error) => e.message);
const create = emailTools.find((t) => t.name === "create_email")!;

test("a piece takes one draft id, however many ask at once", async () => {
  const w = world([{}]);
  const read = { ...w.items[0]! };
  const ids = await Promise.all(Array.from({ length: 5 }, () => draftIdFor(w.sb, WS, read)));
  assert.equal(new Set(ids).size, 1);
  assert.equal(w.items[0]!.ref, ids[0]);
  await dropDraftId(w.sb, WS, w.items[0]!, randomUUID());
  assert.equal(w.items[0]!.ref, ids[0], "only the id that failed is taken off");
  await dropDraftId(w.sb, WS, w.items[0]!, ids[0]!);
  assert.equal(w.items[0]!.ref, "");
});

test("a campaign's email is written for its piece, or refused with the list before anything is written", async () => {
  const w = world([{ title: "Email 1: The offer" }, { title: "Email 2: The week" }, { title: "Sign-up", kind: "form" }]);
  const [one] = w.items;
  assert.equal((await pieceOf(w.ctx(), "email", one!.id, ""))?.id, one!.id);
  assert.equal((await pieceOf(w.ctx(PLAN), "email", undefined, " email 1: the offer "))?.id, one!.id, "its own name is enough");
  assert.equal(await pieceOf(w.ctx(PLAN), "email", "new", "Another"), null);
  assert.equal(await pieceOf(w.ctx(), "email", undefined, "Another"), null, "outside a campaign nothing changes");
  assert.equal(await pieceOf(w.ctx(PLAN), "page", undefined, "Another"), null, "no page is planned");
  assert.match(await refusal(pieceOf(w.ctx(PLAN), "email", undefined, "Another")), /Email 1: The offer [0-9a-f-]{36}\n- Email 2: The week/);
  assert.match(await refusal(pieceOf(w.ctx(), "email", w.items[2]!.id, "")), /Sign-up on the plan is Form, not Email/);
  assert.match(await refusal(Promise.resolve(create.run(w.ctx(PLAN) as never, { about: "The audit is open for orders." }))), /pieces nobody has written/);
  assert.equal(w.db.emails!.length, 0);
});

test("a retry goes on with the first try's draft, and a written one is never written again", async () => {
  const w = world([{ title: "The offer" }]);
  const piece = w.items[0]!;
  const go = () => create.run(w.ctx(PLAN) as never, { about: "The audit is open for orders.", piece: piece.id });
  // No model on this machine: both tries stop at the writing, after the draft is saved.
  assert.match(await refusal(Promise.resolve(go())), /AI isn't set up/);
  assert.match(await refusal(Promise.resolve(go())), /AI isn't set up/);
  assert.equal(w.db.emails!.length, 1);
  assert.equal(piece.ref, w.db.emails![0]!.id);
  assert.ok(unwritten(piece), "nothing is written yet, so the plan still says so");
  // A person wrote it meanwhile.
  w.db.emails![0]!.doc = { ...readEmailDoc({}), sections: [newSection([{ ...newBlock("text"), html: "<p>Mine</p>" } as never])] };
  const r = await go();
  assert.match(r.text, /written already/);
  assert.equal((r.data as { made: { href: string }[] }).made[0]!.href, `/emails/campaigns/${piece.ref}`);
  assert.match(JSON.stringify(w.db.emails![0]!.doc), /Mine/);
});

test("a draft that can't be saved leaves the piece with nothing behind it", async () => {
  const w = world([{}]);
  w.fail.insert = "emails";
  await refusal(Promise.resolve(create.run(w.ctx(PLAN) as never, { about: "The audit is open for orders.", piece: w.items[0]!.id })));
  assert.equal(w.items[0]!.ref, "");
});

test("a written draft moves its piece on, and never back", async () => {
  const w = world([{ ref: "a" }, { ref: "b", status: "ready" }]);
  await pieceWritten(w.sb, WS, "a");
  await pieceWritten(w.sb, WS, "b");
  assert.deepEqual(w.items.map((i) => i.status), ["draft", "ready"]);
});

test("the writer hears which email of the campaign it is, by date", async () => {
  const w = world([{ title: "Last", goes_out: "2027-02-01T09:00:00Z" }, { title: "First" }, { title: "Form", kind: "form" }]);
  assert.deepEqual(await emailAround(w.sb, WS, w.items[0]!), { titles: ["First", "Last"], at: 1 });
});

test("nothing is written until there's a draft: a form or email on the plan with no draft counts as unwritten", () => {
  const i = { kind: "email", app: "claritia", ref: "", status: "draft" } as const;
  assert.ok(unwritten(i) && unwritten({ ...i, status: "idea", ref: "x" }));
  assert.ok(!unwritten({ ...i, ref: "x" }) && !unwritten({ ...i, kind: "social", app: "capybaroar" }) && !unwritten({ ...i, status: "ready" }));
});

test("Write all gives Tia one task per unwritten piece, and asking twice adds none", async () => {
  const w = world([{ title: "One" }, { title: "Two" }, { title: "Done", status: "draft", ref: randomUUID() }]);
  const ids = w.items.map((i) => i.id);
  const first = await writePieces(w.sb, WS, PLAN, ids);
  assert.deepEqual(first.map((t) => [t.text, t.assignee, t.item_id]), [["Write One", "tia", ids[0]], ["Write Two", "tia", ids[1]]]);
  await writePieces(w.sb, WS, PLAN, ids);
  assert.equal(w.db.campaign_tasks!.length, 2);
  w.db.campaign_tasks![0]!.status = "blocked";
  const [again] = await writePieces(w.sb, WS, PLAN, [ids[0]!]);
  assert.equal(again!.status, "todo");
  assert.equal(w.db.campaign_tasks!.length, 2);
  assert.ok(w.jobs.length >= 3, "each has her job");
});
