// Every skill's figure, loaded only when it's shown: a card or a skill's page asks for one by slug.

import type { SkillFigure } from "./types.ts";

type Load = () => Promise<{ figure: SkillFigure }>;

export const FIGURES: Record<string, Load> = {
  "build-a-lead-form": () => import("./build-a-lead-form.ts"),
  "write-a-lead-magnet": () => import("./write-a-lead-magnet.ts"),
  "find-the-right-people": () => import("./find-the-right-people.ts"),
  "clean-a-list": () => import("./clean-a-list.ts"),
  "create-a-skill": () => import("./create-a-skill.ts"),
  "build-a-workflow-from-words": () =>
    import("./build-a-workflow-from-words.ts"),
  "write-an-email": () => import("./write-an-email.ts"),
  "check-before-sending": () => import("./check-before-sending.ts"),
  "welcome-workflow": () => import("./welcome-workflow.ts"),
  "win-back-the-quiet-ones": () => import("./win-back-the-quiet-ones.ts"),
  "fix-low-opens": () => import("./fix-low-opens.ts"),
  "plan-a-campaign": () => import("./plan-a-campaign.ts"),
  "run-it-as-a-project": () => import("./run-it-as-a-project.ts"),
  "build-the-pieces": () => import("./build-the-pieces.ts"),
  "launch-an-event": () => import("./launch-an-event.ts"),
  "write-social-posts": () => import("./write-social-posts.ts"),
  "write-a-post-from-notes": () => import("./write-a-post-from-notes.ts"),
  "edit-in-our-voice": () => import("./edit-in-our-voice.ts"),
  "check-the-claims": () => import("./check-the-claims.ts"),
  proofread: () => import("./proofread.ts"),
  "how-did-it-do": () => import("./how-did-it-do.ts"),
  "weekly-digest": () => import("./weekly-digest.ts"),
  "where-people-stop": () => import("./where-people-stop.ts"),
  "which-source-brings-sign-ups": () =>
    import("./which-source-brings-sign-ups.ts"),
};

export const hasFigure = (slug: string) => slug in FIGURES;
export const loadFigure = (slug: string) =>
  FIGURES[slug]?.().then((m) => m.figure) ?? Promise.resolve(null);
