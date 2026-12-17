// A campaign's own page (docs/campaign-page-plan.md): its tab addresses, and the filter's new kinds of condition as the
// whitelist checks them before the database sees them (211).
import assert from "node:assert/strict";
import { test } from "node:test";
import { CAMPAIGN_KINDS, checkCond, checkRule, KINDS, newCond } from "../src/lib/emails/segmentSql.ts";
import { activeItem, emailsPage, resolveRoute } from "../src/lib/nav.ts";

const ID = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const DAYS = 14;
const TOO_MANY_DAYS = 366;

test("each tab of a campaign has its own address, and a bad tab opens the campaign", () => {
  assert.deepEqual(emailsPage(`campaigns/${ID}`), { page: "campaigns", id: `campaigns/${ID}`, open: ID });
  assert.deepEqual(emailsPage(`campaigns/${ID}/design`), { page: "campaigns", id: `campaigns/${ID}/design`, open: ID, tab: "design" });
  assert.deepEqual(resolveRoute("emails", `campaigns/${ID}/recipients`), { route: "emails", id: `campaigns/${ID}/recipients` }, "the tab survives a reload");
  assert.deepEqual(emailsPage(`campaigns/${ID}/nope`), { page: "campaigns", id: `campaigns/${ID}`, open: ID });
  assert.equal(activeItem("emails", `campaigns/${ID}/performance`)?.label, "Workflows", "a one-time send lights Workflows");
});

test("the filter's menu has three groups, and Audiences' segment menu keeps its own kinds", () => {
  assert.deepEqual(
    CAMPAIGN_KINDS.map((g) => g.group),
    ["Person", "Belongs to", "Did something"],
  );
  const kinds = CAMPAIGN_KINDS.flatMap((g) => g.kinds.map((k) => k.kind));
  ["segment", "form", "meeting", "workflow", "event", "added"].forEach((k) => assert.ok(kinds.includes(k as never), k));
  assert.ok(!KINDS.some((k) => k.kind === "segment"), "a segment can't be built from another segment");
});

test("the new kinds pass with what they need and fail in words without it", () => {
  assert.deepEqual(checkCond({ kind: "segment", op: "is_not", segment: ID }), { kind: "segment", op: "is_not", segment: ID });
  assert.deepEqual(checkCond({ kind: "segment", op: "is" }), { error: "Pick a segment." });
  assert.deepEqual(checkCond({ kind: "form", op: "did", form: ID, days: DAYS }), { kind: "form", op: "did", form: ID, days: DAYS });
  assert.deepEqual(checkCond({ kind: "form", op: "did_not" }), { kind: "form", op: "did_not" }, "any form, ever");
  assert.deepEqual(checkCond({ kind: "form", op: "did", form: "nope" }), { error: "Pick a form." });
  assert.deepEqual(checkCond({ kind: "meeting", op: "did", days: TOO_MANY_DAYS }), { error: "Pick 1 to 365 days." });
  assert.deepEqual(checkCond({ kind: "workflow", op: "is", workflow: OTHER }), { kind: "workflow", op: "is", workflow: OTHER });
  assert.deepEqual(checkCond({ kind: "event", op: "did", value: "trial.started" }), { kind: "event", op: "did", value: "trial.started" });
  assert.deepEqual(checkCond({ kind: "event", op: "did", value: "" }), { error: "Pick an event." });
  assert.deepEqual(checkCond({ kind: "added", op: "before", value: "2027-01-05" }), { kind: "added", op: "before", value: "2027-01-05" });
  assert.deepEqual(checkCond({ kind: "added", op: "sometime", value: "2027-01-05" }), { error: "Check the conditions." });
  assert.deepEqual(checkCond({ kind: "recent", op: "opened", days: DAYS }), { kind: "recent", op: "opened", days: DAYS }, "any email, no topic needed");
});

test("a new condition of each filter kind starts filled in, and a rule with groups to leave out checks clean", () => {
  const meeting = newCond("meeting", {});
  assert.equal(meeting.kind, "meeting");
  assert.ok("error" in checkCond(newCond("segment", {})), "a segment has to be picked");
  assert.ok(!("error" in checkCond(newCond("segment", { segment: ID }))));
  const rule = checkRule({
    groups: [
      { match: "any", exclude: false, conds: [{ kind: "segment", op: "is", segment: ID }, { kind: "form", op: "did", days: DAYS }] },
      { match: "all", exclude: true, conds: [{ kind: "list", op: "is", list: OTHER }] },
    ],
  });
  assert.ok("rule" in rule);
  assert.equal(rule.rule.groups[1]!.exclude, true);
  assert.equal(rule.rule.groups[0]!.match, "any");
});
