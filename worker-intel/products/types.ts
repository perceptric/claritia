// The workflows one of our own products starts with (worker-intel/product.ts).

import type { Tokens } from "../../src/lib/forms/brand.ts";
import type { Section } from "../../src/lib/design/email/doc.ts";
import type { Cond } from "../../src/lib/router/types.ts";

export type Mail = { /** The subject. */ mail: string; preheader: string; /** What its buttons open. */ to: string; make: () => Section[] };
/** `days`: the next working morning at least this many days on. `alert` tells the workspace's owner. */
export type Step = Mail | { alert: string } | { days: number } | { if: Cond[]; yes: Step[]; no: Step[] };

export type Flow = { name: string; event: string; instant?: true; /** What its details say never shows in Logs. */ hide?: true; again?: number; steps: Step[] };

export type Product = {
  /** The folder they go in. Once the workspace has it, they're never put in again. */
  folder: string;
  /** The contact fields the product keeps up to date. */
  fields: [label: string, type: "text" | "number"][];
  /** Its emails' look, for a workspace with no brand yet. */
  look: Partial<Tokens>;
  /** The color around and behind its emails, when it isn't the brand's own background. */
  page?: { light: string; dark: string };
  /** `instant`: the emails before the first wait answer what the person just did, so they go at once, at any hour. `again`: a person can start it again after this many days. */
  workflows: Flow[];
  /** More folders of them. Each goes in once, so a folder added here later still reaches a workspace that has the first. */
  more?: { folder: string; workflows: Flow[] }[];
};
