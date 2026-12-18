// The app structure's pure parts (docs/app-structure.md): routing's company types, Deal 20 leads and Read it back.
import assert from "node:assert/strict";
import { test } from "node:test";
import { decide } from "../src/lib/router/engine.ts";
import { dealPreview } from "../src/lib/router/deal.ts";
import { readBack } from "../src/lib/router/readback.ts";
import { cleanBody, problems } from "../src/lib/router/check.ts";
import { segmentsOf } from "../src/lib/router/conditions.ts";
import { emptyBody, type Facts, type Queue, type RouterBody } from "../src/lib/router/types.ts";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";

function facts(values: Record<string, unknown>): Facts {
  const rep = (name: string) => ({ name, member: true, tz: "UTC", pausedUntil: null, outUntil: null, backup: null, capDay: null, capWeek: null, today: 0, week: 0, meetingsWeek: 0, inHours: true });
  return { now: 0, lead: { id: "c", name: "Dana", email: "d@acme.com", emailClass: "work", domain: "acme.com", firstName: "Dana", lastName: null, recent: 1, disposable: false }, values, owner: null, company: null, reps: { [A]: rep("Ana"), [B]: rep("Ben") }, counts: {}, lists: { allow: [], block: [] } };
}

test("company types: worked out before the rules, tested by name, checked and renamed with care", () => {
  const b = emptyBody();
  b.account.on = false;
  b.keep.on = false;
  b.segments = [
    { id: "s_ent", name: "Enterprise", match: "all", conds: [{ field: "company.size", op: "gt", value: 1000 }] },
    { id: "s_fin", name: "Finance", match: "all", conds: [{ field: "company.industry", op: "contains", value: ["bank", "finance"] }] },
  ];
  b.queues = [
    { id: "q_ent", name: "Enterprise", method: "rr", strict: false, hoursOnly: false, members: [{ user: A, weight: 1 }] },
    { id: "q_all", name: "Everyone", method: "rr", strict: false, hoursOnly: false, members: [{ user: B, weight: 1 }] },
  ];
  b.rules.list = [{ id: "r1", name: "Big", match: "all", conds: [{ field: "company.type", op: "one_of", value: ["Enterprise"] }], queue: "q_ent" }];
  b.fallback = { kind: "queue", id: "q_all" };
  assert.deepEqual(segmentsOf(b.segments, { "company.size": "5,001-10,000", "company.industry": "Banking" }, []), ["Enterprise", "Finance"]);
  const big = decide(b, facts({ "company.size": "5,001-10,000" }));
  assert.deepEqual(big.result, { kind: "owner", user: A, by: "queue", queue: "q_ent", rule: "r1" });
  const small = decide(b, facts({ "company.size": "51-200" }));
  assert.equal(small.result.kind === "owner" && small.result.user, B);
  const skipped = small.steps.find((s) => s.step === "rules") as Extract<(typeof small.steps)[number], { step: "rules" }>;
  assert.deepEqual(skipped.skipped[0]?.failed?.actual, [], "the run shows the lead had no company type");
  // A rule naming a type that's gone, and a type with no conditions, stop Make live.
  const broken: RouterBody = { ...b, segments: [{ id: "s_x", name: "Empty", match: "all", conds: [] }] };
  assert.deepEqual(problems(broken, { members: new Set([A, B]) }).map((p) => p.text), ["Empty has no conditions", `"Big" uses a company type that's gone`]);
  // Names are unique; a type can't test company types.
  const clean = cleanBody({ ...b, segments: [...b.segments, { id: "s_dup", name: "enterprise", match: "all", conds: [{ field: "company.type", op: "filled" }] }] });
  assert.deepEqual(clean.segments?.map((s) => s.name), ["Enterprise", "Finance"]);
});

test("Deal 20 leads: take turns ends even, some get more follows the shares, away reps get none", () => {
  const q: Queue = { id: "q", name: "Team", method: "rr", strict: false, hoursOnly: false, members: [{ user: A, weight: 1 }, { user: B, weight: 1 }, { user: C, weight: 1 }] };
  const tally = (xs: string[]) => xs.reduce<Record<string, number>>((m, u) => ({ ...m, [u]: (m[u] ?? 0) + 1 }), {});
  assert.deepEqual(tally(dealPreview(q, 21)), { [A]: 7, [B]: 7, [C]: 7 });
  const weighted = tally(dealPreview({ ...q, method: "weighted", members: [{ user: A, weight: 2 }, { user: B, weight: 1 }] }, 21));
  assert.deepEqual(weighted, { [A]: 14, [B]: 7 });
  assert.equal(tally(dealPreview(q, 20, { away: [C] }))[C], undefined);
  const load = tally(dealPreview({ ...q, method: "load" }, 15, { meetings: { [A]: 6, [B]: 0, [C]: 0 } }));
  assert.deepEqual(load, { [B]: 7, [C]: 7, [A]: 1 }, "the rep with a full week waits until the others catch up");
});

test("Read it back: the whole setup as a paragraph", () => {
  const b = emptyBody();
  b.queues = [{ id: "q", name: "US", method: "rr", strict: false, hoursOnly: false, members: [{ user: A, weight: 1 }] }];
  b.rules.list = [{ id: "r", name: "US", match: "all", conds: [{ field: "lead.country", op: "one_of", value: ["US"] }], queue: "q" }];
  b.fallback = { kind: "user", id: B };
  b.sla = { on: true, minutes: 60, nudge: 30, next: "route", manager: null };
  const text = readBack(b, { names: { [B]: "Ben" } });
  assert.match(text, /^Leads with throwaway emails, made-up names or too many forms from one person wait for you to review\./);
  assert.match(text, /A lead from a company you already work with goes to the owner of its open deal, or else the company's owner\./);
  assert.match(text, /When country is United States, it goes to the US team, who take turns\./);
  assert.match(text, /Fallback: assign to Ben\. Team members must reach out within 1 hour, or it goes to someone else\.$/);
});
