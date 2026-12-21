// What every Claritia skill is made of (docs/tia-skills-plan.md Part 1), and the rules several share. Each skill is one
// SKILL.md body in the Agent Skills format, written as a playbook: when to use it and when not, what each tool gives,
// the steps, the hard calls, the shape of the answer and the rules. Plain markdown, no backticks.

import type { SkillGroup, Speed, SuiteNeed } from "../format.ts";

export type Def = {
  slug: string;
  title: string;
  group: SkillGroup;
  speed: Speed;
  result: string;
  ready: boolean;
  needs?: SuiteNeed;
  tools: string[];
  /** What it does, the words people use when they want it ("Use it when..."), and what it's not for. */
  description: string;
  /** What a card puts in the box, ready to finish. */
  starter: string;
  /** The body after the title, without the Always section. */
  body: string;
  /** Which shared rules end it. FACTS and EDITS are always added. */
  always?: Rule[];
  files?: Record<string, string>;
};

export const RULES = {
  FACTS:
    "Use only what the tools return. When something isn't found, say so, and never fill a gap with a guess. Never invent numbers, quotes, customers or results.",
  EDITS:
    "A piece a person changed last is theirs. Change only what they ask, and say in one line what you changed so they can undo it.",
  CONFIRM:
    "Anything that sends, schedules, publishes or deletes goes on a Confirm card. Call the tool and say in one sentence what will happen; never do it any other way.",
  DRAFTS: "Make drafts. A person reads, changes and sends.",
  LINKS:
    "Every link you write carries the campaign's tag (utm_campaign) when there is one, and utm_source for where it's posted.",
  VOICE:
    "Write in the brand's voice. Plain words, short lines. No emoji, no hype, and never 'unlock', 'elevate', 'seamless', 'game-changer' or 'in today's fast-paced world'.",
} as const;
export type Rule = keyof typeof RULES;

/** The tools a ready skill may name: Tia's tools today (src/lib/agent/tools.ts) and use_skill. */
export const TOOLS_NOW = [
  "use_skill",
  "list_forms",
  "get_form",
  "create_form",
  "edit_form",
  "set_form_page",
  "get_answers",
  "publish_form",
  "list_emails",
  "list_audiences",
  "create_email",
  "change_email",
  "send_test",
  "schedule_campaign",
  "email_results",
  "get_router",
  "route_explain",
  "route_test",
  "route_suggest",
  "create_campaign",
  "change_campaign",
  "get_campaign",
  "list_campaigns",
  "add_piece",
  "change_piece",
  "remove_piece",
  "add_task",
  "change_task",
  "move_task",
  "list_tasks",
  "check_task",
  "comment",
  "add_doc",
  "read_doc",
  "edit_doc",
  "start_from_template",
  "save_view",
  "remember",
  "forget",
  "social_channels",
  "social_draft",
  "social_change",
  "social_schedule",
  "social_results",
] as const;
/** Tools planned in docs/tia-skills-plan.md Part 6: a skill that names one waits (Soon) until it's built. */
export const TOOLS_PLANNED = [
  "audience_overview",
  "audience_stats",
  "find_people_in",
  "save_segment",
  "tag_people",
  "list_duplicates",
  "check_list",
  "form_overview",
  "form_results",
  "list_workflows",
  "get_workflow",
  "create_workflow",
  "change_workflow",
  "publish_workflow",
  "workspace_numbers",
  "visitor_feed",
  "brand",
  "propose_skill",
  "blog_write",
] as const;
