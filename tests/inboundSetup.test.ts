// Inbound set up like a sales team (Routing with Sales reps): "Try a lead" through the real engine with who the lead
// already works with (including a flaky facts read and an away rep with a backup).
import assert from "node:assert/strict";
import { test } from "node:test";
import { resetNewer } from "../src/lib/forms/newer.ts";
import type { Rpc } from "../src/lib/jobs.ts";
import { decide } from "../src/lib/router/engine.ts";
import { testRoute, withTryOwners } from "../src/lib/router/server.ts";
import { emptyBody, type Facts, type RepFacts, type RouterBody } from "../src/lib/router/types.ts";

const DAN = "11111111-1111-4111-8111-111111111111";
const PRIYA = "22222222-2222-4222-8222-222222222222";
const SAM = "33333333-3333-4333-8333-333333333333";
const VIN = "44444444-4444-4444-8444-444444444444";
const NOW = Date.UTC(2026, 9, 30, 15, 0);
const MEET_DEMO = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const MEET_INTRO = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";

const rep = (name: string, o: Partial<RepFacts> = {}): RepFacts => ({ name, member: true, tz: "UTC", pausedUntil: null, outUntil: null, backup: null, capDay: null, capWeek: null, today: 0, week: 0, meetingsWeek: 0, inHours: true, ...o });
const names: Record<string, string> = { [DAN]: "Dan Reyes", [PRIYA]: "Priya Nair", [SAM]: "Sam Lee", [VIN]: "Vincent Nguyen" };
const name = (id: string) => names[id] ?? "Someone";

function body(): RouterBody {
  const b = emptyBody();
  b.queues = [
    { id: "q_smb", name: "SMB team", method: "rr", strict: false, hoursOnly: false, members: [{ user: PRIYA, weight: 1 }, { user: SAM, weight: 1 }, { user: DAN, weight: 1 }] },
    { id: "q_ent", name: "Enterprise team", method: "load", strict: false, hoursOnly: false, members: [{ user: DAN, weight: 1 }, { user: VIN, weight: 1 }] },
  ];
  b.rules.list = [
    { id: "r1", name: "Big", match: "all", conds: [{ field: "company.size", op: "gt", value: 199 }], queue: "q_ent", meet: MEET_DEMO },
    { id: "r2", name: "US", match: "all", conds: [{ field: "lead.country", op: "one_of", value: ["US"] }], queue: "q_smb", meet: MEET_INTRO },
  ];
  b.fallback = { kind: "queue", id: "q_smb", meet: MEET_INTRO };
  return b;
}

function facts(o: Partial<Facts> = {}): Facts {
  return {
    now: NOW,
    lead: { id: "c1", name: "Maya Chen", email: "maya@globex.com", emailClass: "work", domain: "globex.com", firstName: "Maya", lastName: "Chen", recent: 1, disposable: false },
    values: { "company.size": 800, "lead.country": "US" },
    owner: null,
    company: null,
    reps: { [DAN]: rep("Dan Reyes"), [PRIYA]: rep("Priya Nair"), [SAM]: rep("Sam Lee"), [VIN]: rep("Vincent Nguyen") },
    counts: {},
    lists: { allow: [], block: [] },
    ...o,
  };
}

// Try a lead --------------------------------------------------------------------------------------------------------

test("try a lead: who the company works with is tried as typed, and left out it stays as read", () => {
  const f = facts();
  assert.equal(withTryOwners(f, undefined), f, "nothing typed: the facts as read");
  const made = withTryOwners(f, { company: SAM });
  assert.deepEqual(made.company, { id: "try", name: "globex.com", domain: "globex.com", owner: SAM, ownerCrm: null, oppOwner: null, oppName: null }, "a company not in the CRM yet is made from the domain");
  assert.equal(f.company, null, "the read facts aren't changed");
  const d = decide(body(), made);
  assert.deepEqual(d.result, { kind: "owner", user: SAM, by: "account" });
  // A real company's own owner and its open deal's rep give way to the one typed; "Nobody yet" clears them.
  const real = facts({ company: { id: "co", name: "Globex", domain: "globex.com", owner: DAN, ownerCrm: "crm1", oppOwner: PRIYA, oppName: "Deal" }, owner: { user: DAN, crm: null } });
  const cleared = withTryOwners(real, { company: null, contact: null });
  assert.equal(cleared.company?.owner, null);
  assert.equal(cleared.company?.oppOwner, null);
  assert.equal(cleared.owner?.user, null);
  assert.equal(decide(body(), cleared).result.kind === "owner" && (decide(body(), cleared).result as { rule?: string }).rule, "r1", "with nobody, the rules decide");
  // A bad id is never a rep.
  assert.equal(withTryOwners(f, { company: "nope" }).company, null);
  // No domain and no company: nothing to match.
  assert.equal(withTryOwners(facts({ lead: { ...f.lead, domain: null, email: null } }), { company: SAM }).company, null);
});

test("try a lead through testRoute: the reps typed are read too (with their backups), a flaky read fails loudly, nothing is written", async () => {
  resetNewer();
  const calls: { fn: string; users?: unknown }[] = [];
  let fail = 1;
  const rpc: Rpc = async (fn, args) => {
    calls.push({ fn, users: args.p_users });
    if (fn === "routing_facts" || fn === "router_facts_full") {
      if (fail-- > 0) return { data: null, error: { message: "connection reset" } };
      const r = (n: string, o: Record<string, unknown> = {}) => ({ name: n, member: true, tz: "UTC", availability: null, paused_until: null, out_dates: [], calendar_out_until: null, backup: null, cap_day: null, cap_week: null, today: 0, week: 0, meetings_week: 0, ...o });
      return {
        data: {
          contact: { id: null, email: "maya@globex.com", email_clean: "maya@globex.com", email_class: "work", fields: {} },
          domain: "globex.com",
          owner: { user: null, crm: null },
          company: null,
          submission: null,
          recent: 0,
          // Vincent is out until tomorrow; his backup Priya is in.
          reps: { [DAN]: r("Dan Reyes"), [PRIYA]: r("Priya Nair"), [SAM]: r("Sam Lee"), [VIN]: r("Vincent Nguyen", { out_dates: [{ from: "2026-10-29", to: "2026-10-31" }], backup: PRIYA }) },
          counts: {},
          lists: { allow: [], block: [] },
          more: {},
        },
        error: null,
      };
    }
    return { data: null, error: null };
  };
  const b = body();
  b.queues = b.queues.filter((q) => q.id === "q_smb");
  const o = { ws: "w1", email: "maya@globex.com", body: b, owners: { company: VIN }, now: NOW };
  await assert.rejects(() => testRoute(rpc, o), /connection reset/, "a failed read is an error, never a made-up answer");
  const r = await testRoute(rpc, o);
  assert.ok(r);
  assert.ok((calls.at(-1)!.users as string[]).includes(VIN), "the rep typed is read with the team's");
  assert.deepEqual(r!.decision.result, { kind: "owner", user: PRIYA, by: "account" }, "away, so their backup takes it");
  assert.ok(!calls.some((c) => c.fn === "router_commit" || c.fn === "routing_commit" || c.fn === "enqueue_job"), "trying writes nothing");
});

