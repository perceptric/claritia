// The meeting workflows (src/lib/workflows/meetingFlows.ts; docs/workflows-plan.md, Part A): each starts with the
// emails Claritia sends for a meeting, reads back through the checks unchanged, needs nothing fixed, and tells the
// worker which emails go and when reminders go; the emails with the invite always go.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanBody, problems } from "../src/lib/workflows/check.ts";
import { flowKeys, flowReminders, flowsFor, hourly, keyOn, lockedStep, MEETING_FLOW_KINDS, meetingFlow, meetingFlowsPayload, reminderMinutes } from "../src/lib/workflows/meetingFlows.ts";
import { SYSTEM_KEYS } from "../src/lib/meetings/systemEmails.ts";

test("every meeting email belongs to exactly one meeting workflow, and each reads back unchanged with nothing to fix", () => {
  const all = MEETING_FLOW_KINDS.flatMap((k) => flowKeys(meetingFlow(k).body));
  assert.deepEqual([...new Set(all)].sort(), [...SYSTEM_KEYS].sort(), "every System email has its workflow");
  assert.equal(all.filter((k) => k !== "reminder").length, SYSTEM_KEYS.length - 1, "and only one");
  for (const k of MEETING_FLOW_KINDS) {
    const b = meetingFlow(k).body;
    assert.deepEqual(cleanBody(JSON.parse(JSON.stringify(b))), b, `${k} survives the checks`);
    assert.deepEqual(problems(b), [], `${k} has nothing to fix`);
  }
  assert.equal(meetingFlowsPayload().length, 7);
});

test("reminders: each Reminder after a Before-the-meeting Delay goes that long before", () => {
  assert.deepEqual(reminderMinutes(meetingFlow("reminders").body), [1440, 60]);
  assert.deepEqual(reminderMinutes(meetingFlow("reminders", [2880, 120, 2880]).body), [2880, 120]);
  // A Reminder with no Delay before it doesn't go; a Delay with no Reminder after it does nothing.
  assert.deepEqual(reminderMinutes({ steps: [{ id: "r", kind: "meeting_email", key: "reminder" }, { id: "w", kind: "wait", days: 1, hours: 0, before: "meeting" }] }), []);
  assert.deepEqual(flowReminders(null), null, "no Reminders workflow: the meeting type's times");
  assert.deepEqual(flowReminders([{ kind: "reminders", status: "paused", body: meetingFlow("reminders").body }]), [], "paused: none");
  assert.deepEqual(hourly([15, 60, 1440, 90]), [60, 1440, 120], "a Delay counts hours, so 15 minutes becomes an hour");
});

test("which emails go: a paused workflow or a step taken out stops it; the ones with the invite always go", () => {
  const confirmed = meetingFlow("confirmed").body;
  const flows = [{ kind: "confirmed", status: "live", body: { ...confirmed, steps: confirmed.steps.filter((s) => !(s.kind === "meeting_email" && s.key === "host_booked")) } }, { kind: "after", status: "paused", body: meetingFlow("after").body }];
  assert.equal(keyOn(flows, "host_booked"), false, "taken out");
  assert.equal(keyOn(flows, "after"), false, "paused");
  assert.equal(keyOn(flows, "no_show"), true, "no such workflow: as before");
  assert.equal(keyOn(null, "reminder"), true);
  assert.equal(keyOn([{ kind: "confirmed", status: "paused", body: { steps: [] } }], "confirm"), true, "the invite always goes");
  assert.equal(lockedStep({ id: "x", kind: "meeting_email", key: "cancel" }), true);
  assert.equal(lockedStep({ id: "x", kind: "meeting_email", key: "host_canceled" }), false);
});

test("flowsFor: a meeting type's own workflows count first, then the workspace's; other types' never", () => {
  const f = (kind: string, type: string | null, status = "live") => ({ kind, status, body: { steps: [] }, type });
  const flows = [f("confirmed", null), f("reminders", null, "paused"), f("pick_time", null), f("reminders", "a"), f("after", "a", "paused"), f("reminders", "b", "paused")];
  const a = flowsFor(flows, "a")!;
  assert.deepEqual(a.map((x) => `${x.kind}:${x.type ?? "ws"}:${x.status}`).sort(), ["after:a:paused", "confirmed:ws:live", "pick_time:ws:live", "reminders:a:live"]);
  const b = flowsFor(flows, "b")!;
  assert.equal(b.find((x) => x.kind === "reminders")!.type, "b");
  assert.ok(!b.some((x) => x.type === "a"));
  // No type: only the workspace's own.
  assert.deepEqual(flowsFor(flows, null)!.map((x) => x.type ?? null), [null, null, null]);
  // Before 218 nothing has a type: the same as before.
  const old = [{ kind: "after", status: "paused", body: {} }];
  assert.deepEqual(flowsFor(old, "a"), old);
  assert.equal(flowsFor(undefined, "a"), undefined);
});

test("keyOn and flowReminders follow the meeting type's own workflows", () => {
  const rem = (type: string | null, minutes: number[]) => ({ kind: "reminders", status: "live", body: meetingFlow("reminders", minutes).body, type });
  const flows = [rem(null, [1440]), rem("a", [120]), { kind: "after", status: "paused", body: meetingFlow("after").body, type: "a" }, { kind: "after", status: "live", body: meetingFlow("after").body, type: null }];
  assert.deepEqual(flowReminders(flowsFor(flows, "a")), [120]);
  assert.deepEqual(flowReminders(flowsFor(flows, "z")), [1440], "a type with no copy uses the workspace's");
  assert.equal(keyOn(flowsFor(flows, "a"), "after"), false);
  assert.equal(keyOn(flowsFor(flows, "z"), "after"), true);
});
