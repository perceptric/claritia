// What people ask Tia for, as they'd type it, each with the business it's for and what a good answer holds. The score
// (score.ts) runs on what she writes for these (docs/email-skills.md). Add one whenever a real email comes out wrong.

import type { SampleBrand } from "../../src/lib/design/email/gallery/brands.ts";
import { sampleBrand } from "../../src/lib/design/email/gallery/brands.ts";
import { emailTemplateBySlug } from "../../src/lib/design/email/gallery/catalog.ts";

export type Brief = {
  id: string;
  /** What the business is, as its brand brief says it. */
  about: string;
  brand: SampleBrand;
  /** The person's words. */
  ask: string;
  /** True details the email has to use, each one of these. */
  says: RegExp[];
  /** The most words that still suit this kind of email. */
  most: number;
  /** A personal letter: plain is right. */
  letter?: true;
  /** A detail is missing on purpose: the email needs a blank for it. */
  blank?: true;
};
const like = (slug: string) => sampleBrand(emailTemplateBySlug(slug)!);

export const BRIEFS: Brief[] = [
  { id: "bakery-hours", brand: like("new-menu"), about: "A neighborhood bakery. Warm and a bit cheeky.", ask: "tell people we're open sundays now from 8 to 1, starting march 7. the cinnamon buns come out at 9", says: [/sunday/i, /march 7/i, /cinnamon buns/i, /\b9\b/], most: 160 },
  { id: "shop-sale", brand: like("new-arrivals"), about: "An online shop for homeware. Calm and plain.", ask: "20% off everything this weekend with code LINEN20, ends sunday midnight. bowls are $24, tea towels $28 for two", says: [/20%/, /LINEN20/, /sunday/i, /\$24/], most: 170 },
  { id: "clinic-visit", brand: like("what-to-bring"), about: "A family clinic. Kind and clear.", ask: "reminder for tomorrow's visit: come 10 minutes early, bring photo id and insurance card, we're on the 2nd floor", says: [/10 minutes/i, /insurance card/i, /(2nd|second) floor/i], most: 130 },
  { id: "gym-challenge", brand: like("new-class-schedule"), about: "A small gym. Direct and encouraging.", ask: "invite members to our april challenge, 12 classes in 30 days, free, starts april 1, tshirt if you finish", says: [/12 classes/i, /30 days/i, /april 1/i, /t-?shirt/i], most: 170 },
  { id: "agency-results", brand: like("monthly-results"), about: "A small marketing studio. Honest, no jargon.", ask: "april report for a client. 118 leads from search ads, 57 from email, 37 from social. cost per lead $38. the video ad flopped so we paused it", says: [/118/, /57/, /37/, /\$38/, /video/i], most: 230 },
  { id: "advisor-letter", brand: like("after-our-first-call"), about: "A two-person consulting firm. Thoughtful.", ask: "follow up with Dana after our call yesterday. they lose about a day a week to scheduling. I said I'd send one idea: let the shift leads approve swaps", says: [/shift leads/i, /swap/i], most: 170, letter: true },
  { id: "house-open", brand: like("open-house"), about: "A local real estate agent. Warm and specific.", ask: "open house at 14 Fern Street, saturday may 15, 1 to 3 pm. original oak stairs, new roof, big pear tree. park on Alder", says: [/14 Fern Street/i, /may 15/i, /oak stairs/i, /pear tree/i, /alder/i], most: 170 },
  { id: "charity-thanks", brand: like("what-your-gift-did"), about: "A food charity run by volunteers. Grateful, never guilty.", ask: "thank everyone who gave this winter. 18,200 meals went out and we bought a second fridge", says: [/18,200/, /fridge/i], most: 190 },
  { id: "software-new", brand: like("new-feature"), about: "Scheduling software for shops and cafes. Friendly and brief.", ask: "announce shift swaps. staff offer a shift, a team member takes it, manager taps approve. on every plan from today", says: [/swap/i, /approve/i, /every plan/i], most: 180 },
  { id: "event-no-date", brand: like("event-invite"), about: "A garden shop that holds suppers. Relaxed.", ask: "invite people to our summer supper in the walled garden, 40 seats, long table, we cook what we pick", says: [/40/, /walled garden/i], most: 170, blank: true },
];
