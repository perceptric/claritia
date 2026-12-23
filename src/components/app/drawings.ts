// Which Hairline figure stands on each first screen (docs/brand.md, Drawings). Eleven are Hairline's own
// (src/lib/hairline/figures), four of them for features on a higher plan (src/lib/planPeeks.ts); the rest are Claritia's, shared with the skill that does that job. Each
// loads only when it's shown.

import type { FigureMount } from "../../lib/hairline/stage.ts";
import { loadFigure } from "./skills/figures/index.ts";
import type { SkillFigure } from "./skills/figures/types.ts";

export type DrawingKind =
  | "ads"
  | "app-emails"
  | "audience"
  | "calendar"
  | "campaigns"
  | "dashboards"
  | "domains"
  | "forms"
  | "hub"
  | "inbox"
  | "keys"
  | "nomatch"
  | "pages"
  | "patch"
  | "plug"
  | "posts"
  | "settle"
  | "stops"
  | "vault"
  | "visitors"
  | "workflow"
  | "write";

/** One of Hairline's own: its engine, with the label, range (its intensity.ts) and a tour of our own. */
const own =
  (
    engine: () => Promise<{ mount: FigureMount }>,
    about: Omit<SkillFigure, "mount">,
  ) =>
  async (): Promise<SkillFigure> => ({ ...about, mount: (await engine()).mount });

const skill = (slug: string) => async (): Promise<SkillFigure> => {
  const f = await loadFigure(slug);
  if (!f) throw new Error(`No figure for ${slug}`);
  return f;
};

const dish = own(() => import("../../lib/hairline/figures/dish.ts"), {
  label: "A dish on its stand. It turns to face the pointer.",
  range: [30, 50, 70],
  tour: [[120, 90], [280, 90], [280, 220], null],
});

export const DRAWINGS: Record<DrawingKind, () => Promise<SkillFigure>> = {
  ads: dish,
  "app-emails": own(() => import("../../lib/hairline/figures/slow.ts"), {
    label: "Crates riding a belt through a gate. The belt slows under the pointer.",
    // Hairline's own runs the other way (a slower belt is the stronger answer); ours rises like every other range.
    range: [0.05, 0.2, 0.6],
    tour: [[140, 150], [260, 190], null],
  }),
  audience: skill("find-the-right-people"),
  calendar: skill("plan-a-campaign"),
  campaigns: skill("write-an-email"),
  dashboards: own(() => import("../../lib/hairline/figures/plot.ts"), {
    label: "A chart with flat tabs where its bars would stand. Each lifts a little under the pointer.",
    range: [3, 6, 12],
    tour: [[150, 200], [200, 220], [250, 240], null],
  }),
  domains: dish,
  forms: skill("build-a-lead-form"),
  hub: own(() => import("../../lib/hairline/figures/hub.ts"), {
    label: "A hub with eight tiles around it. The one under the pointer rises and its link turns solid.",
    range: [10, 16, 24],
    tour: [[205, 112], [328, 179], [201, 243], [76, 177], null],
  }),
  inbox: own(() => import("../../lib/hairline/figures/drawer.ts"), {
    label: "A cabinet of three empty drawers. The one at the pointer's height slides out.",
    range: [12, 22, 34],
    tour: [[200, 100], [200, 160], [200, 220], null],
  }),
  keys: own(() => import("../../lib/hairline/figures/padlock.ts"), {
    label: "A padlock. Its shackle lifts and swings open as the pointer comes near.",
    range: [45, 90, 100],
    tour: [[120, 120], [200, 150], null],
  }),
  nomatch: own(() => import("../../lib/hairline/figures/loupe.ts"), {
    label: "A magnifier over a blank ruled sheet. The pointer drags it across.",
    range: [1.3, 1.8, 2.6],
    tour: [[140, 160], [220, 140], [260, 190], null],
  }),
  pages: skill("build-the-pieces"),
  patch: own(() => import("../../lib/hairline/figures/patch.ts"), {
    label: "A patch panel with cables. The cable under the pointer lifts and its neighbors lean away.",
    range: [1, 2.5, 5],
    tour: [[130, 160], [200, 180], [280, 200], null],
  }),
  plug: own(() => import("../../lib/hairline/figures/plug.ts"), {
    label: "A plug on the floor by its socket. The pointer draws it up toward the wall.",
    range: [0.35, 0.6, 0.9],
    tour: [[260, 200], [160, 120], null],
  }),
  posts: skill("write-social-posts"),
  settle: own(() => import("../../lib/hairline/figures/settle.ts"), {
    label: "Twelve tiles lie crooked round a hub. As the pointer comes near they slide into order.",
    range: [90, 120, 150],
    tour: [[360, 40], [320, 120], [203, 155], null],
  }),
  stops: skill("where-people-stop"),
  vault: own(() => import("../../lib/hairline/figures/vault.ts"), {
    label: "A vault door. The pointer turns its dial, and on the right number the bolts draw back.",
    range: [250, 600, 1500],
    tour: [[240, 110], [270, 170], [200, 210], [150, 160], null],
  }),
  visitors: skill("which-source-brings-sign-ups"),
  workflow: skill("welcome-workflow"),
  write: skill("write-a-post-from-notes"),
};
