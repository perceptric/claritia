// A complete workflow a team can use (docs/b2b-workflows.md): what starts it, designed emails with their words, the
// timing, the team's alerts and what ends it. A recipe is only words and steps; make.ts turns one into a draft
// workflow. Browser and server.

import type { Section } from "../../design/email/doc.ts";
import type { Pic } from "../../design/email/gallery/kit.ts";
import type { Cond } from "../../router/types.ts";
import type { StopSignal } from "../types.ts";

export type RecipeEmail = {
  /** Its key in the recipe's steps. */
  key: string;
  subject: string;
  preheader: string;
  /** What its button opens: the team's calendar (the default), the recipe's linked form, or the team's own product. */
  to?: "form" | "product";
  make: () => Section[];
};

/** One step. `alert` tells whoever is responsible, in Slack or by email; `mail` sends one of the recipe's emails. */
export type RecipeStep =
  | { mail: string }
  | { alert: string }
  /** The next working morning at least this many days on. `exact`: to the hour, for a trial that ends on its day. */
  | { days: number; exact?: true }
  /** Until this many days before the event's date, which the team picks in the checklist. Whoever comes later skips the next email. */
  | { before: number }
  /** Up to this many days for a click in the last email; `clicked` and `quiet` are the two paths. */
  | { clickWithin: number; clicked: RecipeStep[]; quiet: RecipeStep[] }
  /** Up to this many days for the linked form. */
  | { formWithin: number; sent: RecipeStep[]; late: RecipeStep[] }
  | { when: Cond[]; yes: RecipeStep[]; no: RecipeStep[] };

/** What starts it: its form, a contact added to a list, or an event the team's own systems send (POST /api/v1/events). */
export type Start = { kind: "form" } | { kind: "list"; name: string } | { kind: "event"; name: string };

export type Recipe = {
  key: string;
  name: string;
  /** Who it's for, two or three words. */
  who: string;
  line: string;
  /** The form it starts from (a gallery template's id); without one it starts from `starts`. */
  form?: string;
  /** The form its emails link to (a gallery template's id). */
  linked?: string;
  /** For one with no form: the ways to start it, the usual one first. */
  starts?: Exclude<Start, { kind: "form" }>[];
  /** Its people are the team's clients already: their owner stays theirs, so routing rules aren't offered. */
  clients?: true;
  /** What its `to: "product"` emails open, when it isn't where the team's customers sign in: "Webinar", with a line on it. */
  address?: { name: string; hint: string; example: string };
  /** The same contact can start it again after this many days. */
  again?: number;
  /** What ends it before its last email. */
  stops: StopSignal[];
  /** The style it opens in: one of the B2B form styles. */
  style: string;
  /** The photo on its card. */
  photo: Pic;
  emails: RecipeEmail[];
  steps: RecipeStep[];
  /** What to type in each blank its emails leave, by the blank's words: an example for the empty field. */
  blanks: Record<string, string>;
};
