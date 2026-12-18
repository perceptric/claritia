// Field rules and cleaned values for the Salesforce sync (docs/salesforce-hygiene-plan.md H1 and H2): which side wins
// a field, which fields a push writes, and web addresses reduced to their domain.
import assert from "node:assert/strict";
import { test } from "node:test";
import { goesOut, pick, ruleOf, RULE_FIELDS } from "../src/lib/sources/fieldRules.ts";
import { domainOf } from "../src/lib/sources/normalize.ts";
import { changeLines } from "../src/lib/sources/logWords.ts";

const EARLY = 1_000;
const LATE = 2_000;
const NOT_TEXT = 42;

test("a saved rule wins only when the field allows it; email is always both ways", () => {
  assert.equal(ruleOf(undefined, "title"), "sf_unless_empty");
  assert.equal(ruleOf({ title: "claritia" }, "title"), "claritia");
  assert.equal(ruleOf({ owner_crm: "claritia" }, "owner_crm"), "sf", "owner can't be Claritia's");
  assert.equal(ruleOf({ email: "off" }, "email"), "both");
  assert.equal(ruleOf({ first_name: "off" }, "name"), "off", "name follows first name");
  assert.equal(ruleOf({}, "score"), null, "no rule for fields outside the list");
  assert.equal(RULE_FIELDS.filter((f) => f.locked).length, 1);
});

test("pick: each mode keeps the side it says", () => {
  assert.equal(pick("off", "a", "b", EARLY, LATE), "skip");
  assert.equal(pick("claritia", "a", "b", EARLY, LATE), "ours");
  assert.equal(pick("sf", "a", "", LATE, EARLY), "theirs");
  assert.equal(pick("sf_unless_empty", "a", "", EARLY, LATE), "ours", "Salesforce has nothing");
  assert.equal(pick("sf_unless_empty", "a", "  ", EARLY, LATE), "ours", "blank counts as nothing");
  assert.equal(pick("sf_unless_empty", "a", "b", LATE, EARLY), "theirs");
  assert.equal(pick("both", "a", "b", LATE, EARLY), "ours", "ours is newer");
  assert.equal(pick("both", "a", "b", EARLY, LATE), "theirs");
  assert.equal(pick("both", "a", "b", EARLY, EARLY), "theirs", "a tie goes to Salesforce");
  assert.equal(pick("both", "a", "b", null, LATE), "theirs", "no time here: Salesforce's change is newer");
});

test("goesOut: new records get every field that isn't off; Salesforce's records only where Claritia may win", () => {
  assert.equal(goesOut("off", false, null), false);
  assert.equal(goesOut("sf", false, null), true);
  assert.equal(goesOut("sf", true, null), false);
  assert.equal(goesOut("sf_unless_empty", true, ""), true);
  assert.equal(goesOut("sf_unless_empty", true, "Sales"), false);
  assert.equal(goesOut("both", true, "Sales"), true);
  assert.equal(goesOut("claritia", true, "Sales"), true);
  assert.equal(goesOut(null, true, "x"), true, "fields with no rule go as before");
});

test("domainOf: any web address to its domain; anything else is null", () => {
  assert.equal(domainOf("https://www.Acme.com/about?x=1"), "acme.com");
  assert.equal(domainOf("acme.co.uk"), "acme.co.uk");
  assert.equal(domainOf("http://acme.com:8080"), "acme.com");
  assert.equal(domainOf("www.acme.com."), "acme.com");
  assert.equal(domainOf("acme"), null);
  assert.equal(domainOf("ac me.com"), null);
  assert.equal(domainOf(NOT_TEXT), null);
});

test("the log shows each changed field from before to after", () => {
  assert.deepEqual(changeLines({ title: "Sales" }, { title: "Head of sales", phone: "+15551234" }), ["title: Sales → Head of sales", "phone: – → +15551234"]);
  assert.deepEqual(changeLines(null, null), []);
});
