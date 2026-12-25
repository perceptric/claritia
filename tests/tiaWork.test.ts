// What a campaign's Overview shows of Tia's work (src/lib/campaigns/tiaWork.ts): a draft shows once, with its piece; an
// approved one leaves; a task is done when the last of its drafts is approved.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Item, TaskRow } from "../src/lib/campaigns/shape.ts";
import { countOf, finishedBy, handedBack, openFor, stuck, working } from "../src/lib/campaigns/tiaWork.ts";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const item = (n: number, o: Partial<Item> = {}) => ({ id: id(n), plan_id: id(99), kind: "email", app: "claritia", title: `Email ${n}`, channel: "", goes_out: `2027-01-0${n}T09:00:00Z`, status: "draft", ref: id(n + 10), ...o }) as Item;
const mail = (n: number) => ({ kind: "Email", name: `Email ${n}: draft`, href: `/emails/campaigns/${id(n + 10)}` });
const task = (o: Partial<TaskRow>) => ({ id: "t", assignee: "tia", status: "review", text: "Write the emails", tia_note: "Wrote them.\nCheck: the price", tia_made: [], item_id: null, ...o }) as TaskRow;

test("each draft shows once, under its piece's name, with what to check", () => {
  const items = [item(1), item(2), item(3, { status: "idea", ref: "" })];
  const made = [mail(1), { kind: "Email", name: "Email 1", href: `/campaigns/${id(99)}/piece/${id(1)}` }, mail(2), mail(7), { kind: "Task", name: "x", href: "/campaigns/a/task/b" }, { kind: "Email", name: "Email 3", href: `/campaigns/${id(99)}/piece/${id(3)}` }];
  const [h] = handedBack([task({ tia_made: made })], items);
  assert.deepEqual(h!.drafts.map((d) => [d.name, d.item?.id ?? null, d.emailId]), [["Email 1", id(1), id(11)], ["Email 2", id(2), id(12)], ["Email 7: draft", null, id(17)]]);
  assert.deepEqual([h!.summary, h!.checks], ["Wrote them.", ["The price"]]);
  assert.equal(countOf(h!.drafts), "3 emails");
  assert.equal(countOf([{ ...h!.drafts[0]!, emailId: null, kind: "Form" }]), "1 form");
});

test("a task for one piece shows that piece even with nothing listed, and an approved draft leaves", () => {
  const [h] = handedBack([task({ item_id: id(1) })], [item(1)]);
  assert.equal(h!.drafts.length, 1);
  assert.equal(handedBack([task({ item_id: id(1) })], [item(1, { status: "ready" })])[0]!.drafts.length, 0);
});

test("approving the last draft finishes the task, and one that isn't on the plan keeps it open", () => {
  const items = [item(1), item(2)];
  const h = handedBack([task({ id: "a", tia_made: [mail(1), mail(2)] }), task({ id: "b", tia_made: [mail(1), mail(8)] })], items);
  assert.deepEqual(finishedBy(h, [items[0]!]), []);
  assert.deepEqual(finishedBy(h, items).map((t) => t.id), ["a"]);
});

test("the next to go out is the first to look at, and what she's on is known by piece", () => {
  const items = [item(1), item(2), item(4, { status: "idea", ref: "" })];
  const tasks = [task({ id: "late", item_id: id(2) }), task({ id: "soon", item_id: id(1) }), task({ id: "on", item_id: id(4), status: "doing" }), task({ id: "help", status: "blocked" }), task({ id: "ana", assignee: id(50), status: "review" })];
  assert.deepEqual(handedBack(tasks, items).map((h) => h.task.id), ["soon", "late"]);
  assert.deepEqual([...openFor(tasks).keys()], [id(4)]);
  assert.deepEqual(stuck(tasks).map((t) => t.id), ["help"]);
  assert.ok(working(tasks) && !working(tasks.filter((t) => t.id !== "on")));
});
