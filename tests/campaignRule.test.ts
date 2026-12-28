// A campaign's rule in words and from words (src/lib/emails/campaignRule.ts): the Overview's lines, the filter
// dialog's empty-groups cleanup, the left-out line, and Tia's answer kept only when the whitelist takes it and every id
// in it is the workspace's own.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanRule, condWords, leftOutWords, readRuleAnswer, ruleMessage, ruleWords, RULE_CHOICES_MAX, withCap, type RuleChoices } from "../src/lib/emails/campaignRule.ts";
import type { Rule } from "../src/lib/emails/segmentSql.ts";

const LIST = "11111111-1111-4111-8111-111111111111";
const TAG = "22222222-2222-4222-8222-222222222222";
const FORM = "33333333-3333-4333-8333-333333333333";
const MADE_UP = "99999999-9999-4999-8999-999999999999";
const DAYS = 90;
const MANY = 250;
const BOUNCED = 1200;
const OFF_TOPIC = 3;
const BOTH = 2;

const choices: RuleChoices = {
  tags: [{ value: TAG, label: "churned" }],
  fields: [{ value: "plan", label: "Plan" }],
  lists: [{ value: LIST, label: "Newsletter" }],
  segments: [],
  forms: [{ value: FORM, label: "Contact us" }],
  workflows: [],
  posts: [],
  events: [{ value: "signed_up", label: "signed_up" }],
  topics: [],
};

test("each condition reads as its kind, operator and the names selected", () => {
  assert.deepEqual(condWords({ kind: "list", op: "is", list: LIST }, choices), { kind: "list", head: "List", op: "is in", value: "Newsletter" });
  assert.deepEqual(condWords({ kind: "recent", op: "opened", days: DAYS }, choices), { kind: "recent", head: "Any email", op: "opened", value: "in the last 90 days" });
  assert.deepEqual(condWords({ kind: "field", op: "is", key: "plan", value: "Pro" }, choices), { kind: "field", head: "Plan", op: "is", value: "Pro" });
  assert.equal(condWords({ kind: "form", op: "did", form: FORM }, choices).value, "Contact us ever");
  assert.equal(condWords({ kind: "form", op: "did_not", days: 1 }, choices).value, "any form in the last 1 day");
  assert.equal(condWords({ kind: "tag", op: "is_not", tag: MADE_UP }, choices).value, "a tag", "a name not loaded yet reads plainly");
});

test("a rule with no conditions is everyone, and empty groups are dropped", () => {
  const rule: Rule = { groups: [{ match: "all", exclude: false, conds: [] }] };
  assert.equal(cleanRule(rule), null);
  assert.equal(ruleWords(rule, choices), null);
  assert.equal(ruleWords(null, choices), null);
  const two: Rule = { groups: [{ match: "any", exclude: false, conds: [{ kind: "form", op: "did" }] }, { match: "all", exclude: true, conds: [] }] };
  assert.deepEqual(cleanRule(two), { groups: [two.groups[0]] });
  assert.equal(ruleWords(two, choices)?.[0]?.conds[0]?.head, "Form fill");
});

test("the left-out line names only the reasons that have people", () => {
  assert.deepEqual(leftOutWords({ suppressed: BOUNCED, no_consent: 0, not_subscribed: OFF_TOPIC, invalid: 0 }), ["1,200 unsubscribed or bounced", "3 not on this topic"]);
  assert.deepEqual(leftOutWords({ suppressed: 0, no_consent: 0, not_subscribed: 0, invalid: 0 }), []);
});

test("people at the sending limit leave the count, unless it's scheduled or skips the limits", () => {
  const p = { ready: 10, capped: 4, suppressed: 0, no_consent: 0, not_subscribed: 0, invalid: 0 };
  assert.equal(withCap(p, {}).ready, 6);
  assert.deepEqual(leftOutWords(withCap(p, { when: "smart" })), ["4 at the sending limit"]);
  for (const setup of [{ when: "later" }, { skip_limits: true }, { important: true }]) assert.deepEqual([withCap(p, setup).ready, leftOutWords(withCap(p, setup))], [10, []]);
  assert.equal(withCap({ ready: 3 }, {}).ready, 3, "a count from before this has no capped");
});

test("Tia's answer is kept when the whitelist takes it and its ids are the workspace's", () => {
  const good = `Here it is:\n{"groups":[{"match":"all","exclude":false,"conds":[{"kind":"list","op":"is","list":"${LIST}"},{"kind":"form","op":"did","days":30}]}]}`;
  const r = readRuleAnswer(good, choices);
  assert.ok("rule" in r && r.rule);
  assert.equal(r.rule.groups[0]!.conds.length, BOTH);
  assert.deepEqual(readRuleAnswer(`{"groups":[]}`, choices), { rule: null }, "an empty answer is everyone");
  assert.deepEqual(readRuleAnswer(`{"groups":[{"match":"all","conds":[]}]}`, choices), { rule: null });
});

test("Tia's answer is refused when it names an id the workspace doesn't have, or isn't a rule", () => {
  const made = readRuleAnswer(`{"groups":[{"match":"all","conds":[{"kind":"tag","op":"is","tag":"${MADE_UP}"}]}]}`, choices);
  assert.ok("error" in made);
  const event = readRuleAnswer(`{"groups":[{"match":"all","conds":[{"kind":"event","op":"did","value":"made_up"}]}]}`, choices);
  assert.ok("error" in event);
  const old = readRuleAnswer(`{"groups":[{"match":"all","conds":[{"kind":"paid","op":"is","topic":"${LIST}"}]}]}`, choices);
  assert.ok("error" in old, "kinds the dialog doesn't offer are refused");
  assert.ok("error" in readRuleAnswer("I can't", choices));
  assert.ok("error" in readRuleAnswer("{not json}", choices));
  assert.deepEqual(readRuleAnswer(`{"error":"There's no field for age."}`, choices), { error: "There's no field for age." });
  const bad = readRuleAnswer(`{"groups":[{"match":"all","conds":[{"kind":"recent","op":"opened","days":999}]}]}`, choices);
  assert.ok("error" in bad && bad.error.includes("365"));
});

test("the message lists the workspace's names, at most 200 of each", () => {
  const lots = Array.from({ length: MANY }, (_, i) => ({ value: `${i}`, label: `List\n${i}` }));
  const msg = ruleMessage({ text: "people on the newsletter", rule: null, choices: { ...choices, lists: lots }, today: "2026-12-15" });
  assert.ok(msg.includes("Today is 2026-12-15."));
  assert.ok(msg.includes(`- ${TAG} churned`));
  assert.ok(msg.includes(`- ${RULE_CHOICES_MAX - 1} List ${RULE_CHOICES_MAX - 1}`), "a name stays on one line");
  assert.ok(!msg.includes(`- ${RULE_CHOICES_MAX} List`));
  assert.ok(msg.includes("Segments (id, name): none"));
  assert.ok(msg.endsWith("Sentence: people on the newsletter"));
});
