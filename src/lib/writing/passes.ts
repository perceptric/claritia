// The writing skills Tia reads on each editing pass of a post (docs/writing-skills.md), grouped the way Arrowsterr's
// writer uses them (perceptric/arrowsterr docs/agentic-writing.md, section 6). A team can turn any skill off.

import { SKILL_TEXT, type WritingSkill } from "./skillText.ts";

export type WritingPass = "style" | "claims" | "polish";

export const PASSES: Record<
  WritingPass,
  { label: string; skills: WritingSkill[] }
> = {
  // Takes out what makes a draft read as AI-written, without adding anything or changing what it claims.
  style: {
    label: "Style review",
    skills: ["humanizer", "humanizeWriting", "antiAi", "enforcer", "proofread"],
  },
  // Holds every claim to what the notes and sources support, and keeps words like "usually" and "most".
  claims: { label: "Claim check", skills: ["claims", "proofCheck"] },
  // Shapes the post and fits it to the brand's voice: plain words, the intro and call to action, answers people can lift.
  polish: {
    label: "Polish",
    skills: [
      "proseshape",
      "brandReview",
      "plain",
      "orwell",
      "redline",
      "copyEdit",
      "answerReady",
    ],
  },
};

/** Off by default: strict reviews that are slow on long posts. A team can turn them on. */
export const OFF_BY_DEFAULT: WritingSkill[] = ["antiAi", "copyEdit"];

/** The skills a pass reads, less the ones the team turned off (and those off by default unless turned on). */
export function passSkills(
  pass: WritingPass,
  set: { off?: WritingSkill[]; on?: WritingSkill[] } = {},
): WritingSkill[] {
  const off = new Set(set.off ?? []);
  const on = new Set(set.on ?? []);
  return PASSES[pass].skills.filter(
    (s) => !off.has(s) && (!OFF_BY_DEFAULT.includes(s) || on.has(s)),
  );
}

/** The pass's skills as one block for Tia's system prompt, each under its own heading. */
export function passText(
  pass: WritingPass,
  set?: { off?: WritingSkill[]; on?: WritingSkill[] },
): string {
  return passSkills(pass, set)
    .map((s) => `<skill name="${s}">\n${SKILL_TEXT[s]}\n</skill>`)
    .join("\n\n");
}
