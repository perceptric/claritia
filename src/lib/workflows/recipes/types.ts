// A complete workflow a team can use (docs/b2b-workflows.md): the form that starts it, designed emails with their
// words, the timing, the lead's alert and what ends it. A recipe is only words and steps; make.ts turns one into a
// draft workflow. Browser and server.

import type { Section } from "../../design/email/doc.ts";
import type { GalleryPhotoName } from "../../design/email/gallery/photos.ts";
import type { Cond } from "../../router/types.ts";

export type RecipeEmail = {
  /** Its key in the recipe's steps. */
  key: string;
  subject: string;
  preheader: string;
  make: () => Section[];
};

/** One step. `alert` tells whoever gets the lead, in Slack; `mail` sends one of the recipe's emails. */
export type RecipeStep =
  | { mail: string }
  | { alert: string }
  | { days: number }
  /** Up to this many days for a click in the last email; `clicked` and `quiet` are the two paths. */
  | { clickWithin: number; clicked: RecipeStep[]; quiet: RecipeStep[] }
  | { when: Cond[]; yes: RecipeStep[]; no: RecipeStep[] };

export type Recipe = {
  key: string;
  name: string;
  /** Who it's for, two or three words. */
  who: string;
  line: string;
  /** The form it starts from (a gallery template's id). */
  form: string;
  /** The style it opens in: one of the B2B form styles. */
  style: string;
  /** The photo on its card. */
  photo: GalleryPhotoName;
  emails: RecipeEmail[];
  steps: RecipeStep[];
  /** What to type in each blank its emails leave, by the blank's words: an example for the empty field. */
  blanks: Record<string, string>;
};
