// The email template gallery (docs/email-templates-plan.md): what a template is, its use cases, and the industries the
// first wave covers. Industries are the form gallery's own, so both galleries say the same names. Browser and server.

import type { Industry } from "../../../forms/gallery/types.ts";
import type { Section } from "../doc.ts";

export const USE_CASES = [
  { id: "newsletters", label: "Newsletters", blurb: "Keep in touch with people who asked to hear from you." },
  { id: "welcome", label: "Welcome and onboarding", blurb: "Help someone new take their first step." },
  { id: "follow-up", label: "Follow-up", blurb: "Pick the conversation back up in a friendly way." },
  { id: "launches", label: "Launches and news", blurb: "Tell people what's new and what it means for them." },
  { id: "offers", label: "Offers", blurb: "Share a sale or a code and make it easy to use." },
  { id: "orders", label: "Orders and payments", blurb: "Clear emails about carts, orders and bills." },
  { id: "bookings", label: "Bookings", blurb: "Confirm a visit and help people arrive ready." },
  { id: "events", label: "Events", blurb: "Invite people, remind them and thank them after." },
  { id: "thanks", label: "Thanks and feedback", blurb: "Say thank you and ask how it went." },
  { id: "win-back", label: "Win-back and seasons", blurb: "Reach out after a gap, or at the right time of year." },
] as const;
/** Sample brands an email can ask for by name (brands.ts). */
export type SampleBrandKey = "pottery" | "coffee" | "paper" | "cycles" | "garden" | "reader" | "app" | "school";
export type UseCaseId = (typeof USE_CASES)[number]["id"];

/** The industries with emails of their own so far, in the order the plan lists them. */
export const WAVE_ONE = ["saas", "ecommerce", "agency", "consulting", "healthcare", "real_estate", "education", "legal", "fitness", "nonprofit", "food", "construction"] as const satisfies readonly Industry[];

export type EmailTemplate = {
  /** Its address on the website and its key in the app; never changes once live. */
  slug: string;
  name: string;
  useCase: UseCaseId;
  /** "general" is Any business. */
  industry: Industry;
  subject: string;
  /** Two more subjects to try. */
  alts: [string, string];
  preheader: string;
  /** One line on what it's for. */
  blurb: string;
  /** When to send it. */
  when: string;
  /** One tip, with its reason. */
  tip: string;
  /** "auto" when a workflow can send it by itself; "you" when a person sends it. */
  sends: "auto" | "you";
  /** The made-up brand it shows in, when its use case's usual one doesn't suit the words. */
  brand?: SampleBrandKey;
  make: () => Section[];
};

/** An industry's emails: each entry gets the industry. */
export const define = (industry: Industry, list: Omit<EmailTemplate, "industry">[]): EmailTemplate[] => list.map((t) => ({ ...t, industry }));
