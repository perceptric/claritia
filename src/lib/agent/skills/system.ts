// Claritia's own skills (docs/tia-skills-plan.md Part 7): each Def becomes a Skill with a full SKILL.md, the Always
// section built from the shared rules. They're code, so an update improves them for every team at once.

import {
  buildSkillMd,
  metaOf,
  SKILL_FILE,
  type Skill,
  type SkillMeta,
} from "./format.ts";
import { CAMPAIGNS } from "./defs/campaigns.ts";
import { EMAIL } from "./defs/email.ts";
import { HELPERS } from "./defs/helpers.ts";
import { LEADS } from "./defs/leads.ts";
import { RESULTS } from "./defs/results.ts";
import { RULES, type Def, type Rule } from "./defs/shared.ts";
import { WRITING } from "./defs/writing.ts";

export const DEFS: Def[] = [
  ...LEADS,
  ...EMAIL,
  ...CAMPAIGNS,
  ...WRITING,
  ...RESULTS,
  ...HELPERS,
];

const always = (d: Def) => {
  const rules: Rule[] = [
    "FACTS",
    ...(d.always ?? []).filter((r) => r !== "FACTS" && r !== "EDITS"),
    "EDITS",
  ];
  return `## Always\n${rules.map((r) => `- ${RULES[r]}`).join("\n")}`;
};

export function skillOfDef(d: Def): Skill {
  const md = buildSkillMd(
    {
      name: d.slug,
      description: d.description,
      speed: d.speed,
      result: d.result,
      tools: d.tools,
    },
    `# ${d.title}\n\n${d.body.trim()}\n\n${always(d)}`,
  );
  return {
    key: `system:${d.slug}`,
    scope: "system",
    slug: d.slug,
    title: d.title,
    description: d.description,
    speed: d.speed,
    result: d.result,
    tools: d.tools,
    group: d.group,
    ready: d.ready,
    ...(d.needs ? { needs: d.needs } : {}),
    starter: d.starter,
    files: { [SKILL_FILE]: md, ...(d.files ?? {}) },
  };
}

export const SYSTEM_SKILLS: Skill[] = DEFS.map(skillOfDef);
export const SYSTEM_META: SkillMeta[] = SYSTEM_SKILLS.map(metaOf);
const BY_KEY = new Map(SYSTEM_SKILLS.map((s) => [s.key, s]));

/** The names skills had before they moved here, for chats and tasks saved with read_skill. */
const OLD: Record<string, string> = {
  plan_campaign: "plan-a-campaign",
  project: "run-it-as-a-project",
  find_people: "find-the-right-people",
  write_email: "write-an-email",
  write_social: "write-social-posts",
  build_pieces: "build-the-pieces",
  report_results: "how-did-it-do",
};

/** A Claritia skill by its key ("system:<slug>"), its slug, or its old name. */
export function systemSkill(key: unknown): Skill | null {
  if (typeof key !== "string") return null;
  const k = key.trim();
  const slug = OLD[k] ?? k.replace(/^system:/, "");
  return BY_KEY.get(`system:${slug}`) ?? null;
}
