// Writes src/lib/writing/skillText.ts from the writing skills in .claude/skills (docs/writing-skills.md), the same
// skills Arrowsterr's writer uses (perceptric/arrowsterr skills/, scripts/skills.mjs). Each skill keeps its LICENSE
// next to it. Run after changing one: node scripts/writing-skills.mjs
import { readFileSync, writeFileSync } from "node:fs";

/** Each skill and its files, front matter left off. Tia reads the ones a pass needs. */
const SKILLS = {
  humanizer: ["humanizer/SKILL.md"],
  antiAi: ["anti-ai-writing/SKILL.md"],
  enforcer: [
    "writing-enforcer/SKILL.md",
    "writing-enforcer/ai-pattern-taxonomy.md",
  ],
  claims: [
    "claim-boundary-checker/SKILL.md",
    "claim-boundary-checker/classification.md",
  ],
  proofread: ["proofread/SKILL.md"],
  proseshape: ["proseshape/SKILL.md"],
  brandReview: ["brand-review/SKILL.md"],
  plain: ["plain-language/SKILL.md"],
  orwell: ["orwells-rules/SKILL.md"],
  redline: ["redline-edit/SKILL.md", "redline-edit/wordy-phrases.md"],
  humanizeWriting: [
    "humanize-writing/SKILL.md",
    "humanize-writing/patterns.md",
    "humanize-writing/examples.md",
  ],
  proofCheck: ["copy-proof-check/SKILL.md", "copy-proof-check/proof-types.md"],
  copyEdit: [
    "copy-edit/SKILL.md",
    "copy-edit/edit-rules.md",
    "copy-edit/stock-phrasing.md",
    "copy-edit/claims.md",
  ],
  answerReady: ["answer-readiness/SKILL.md"],
};
const read = (f) =>
  readFileSync(new URL(`../.claude/skills/${f}`, import.meta.url), "utf8")
    .replace(/^---\n[\s\S]*?\n---\n/, "")
    .trim();
const body = Object.entries(SKILLS)
  .map(
    ([key, files]) =>
      `  ${key}: ${JSON.stringify(files.map(read).join("\n\n"))},`,
  )
  .join("\n");
writeFileSync(
  new URL("../src/lib/writing/skillText.ts", import.meta.url),
  `// Made by scripts/writing-skills.mjs from .claude/skills (see each skill's LICENSE). Do not edit by hand.\nexport const SKILL_TEXT = {\n${body}\n} as const;\n\nexport type WritingSkill = keyof typeof SKILL_TEXT;\n`,
);
console.log("src/lib/writing/skillText.ts written");
