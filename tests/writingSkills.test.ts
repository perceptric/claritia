import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { SKILL_TEXT } from "../src/lib/writing/skillText.ts";
import {
  OFF_BY_DEFAULT,
  PASSES,
  passSkills,
  passText,
} from "../src/lib/writing/passes.ts";

test("all 14 writing skills are in, each with its words and no front matter", () => {
  assert.equal(Object.keys(SKILL_TEXT).length, 14);
  for (const [k, t] of Object.entries(SKILL_TEXT)) {
    assert.ok(t.length > 500, k);
    assert.ok(!t.startsWith("---"), k);
  }
});

test("skillText.ts matches the skills in .claude/skills", () => {
  const file = new URL("../src/lib/writing/skillText.ts", import.meta.url);
  const before = readFileSync(file, "utf8");
  execFileSync(process.execPath, [
    new URL("../scripts/writing-skills.mjs", import.meta.url).pathname,
  ]);
  assert.equal(
    readFileSync(file, "utf8"),
    before,
    "run node scripts/writing-skills.mjs",
  );
});

test("every skill is read by exactly one pass", () => {
  const used = Object.values(PASSES).flatMap((p) => p.skills);
  assert.deepEqual([...used].sort(), Object.keys(SKILL_TEXT).sort());
  for (const s of OFF_BY_DEFAULT) assert.ok(used.includes(s));
});

test("a pass leaves out skills turned off, and strict ones unless turned on", () => {
  assert.ok(!passSkills("style").includes("antiAi"));
  assert.ok(passSkills("style", { on: ["antiAi"] }).includes("antiAi"));
  assert.deepEqual(passSkills("claims", { off: ["claims"] }), ["proofCheck"]);
  const text = passText("claims");
  assert.match(text, /<skill name="claims">/);
  assert.match(text, /<skill name="proofCheck">/);
});
