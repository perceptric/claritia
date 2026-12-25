import { act, checks, foot, parts, say, steps } from "../../design/email/gallery/kit.ts";
import { beside, card, cover, finish, half, mast, open, stages, timeline } from "../../design/email/gallery/scenes.ts";
import { sitePhoto, tallPhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because your company is a customer.";
const HI = "Hi {{first_name|there}},";
const PHOTO = sitePhoto("person-working-laptop");

/** For software companies: a new customer's first 60 days. A booked session is part of it, so nothing here ends on one. */
export const ONBOARDING: Recipe = {
  key: "customer-onboarding",
  name: "First 60 days as a customer",
  who: "Software companies",
  line: "Goals, a team rollout, a check of the results and a day-60 review",
  linked: "saas.onboarding-survey",
  starts: [
    { kind: "list", name: "New customers" },
    { kind: "event", name: "customer.created" },
  ],
  clients: true,
  stops: [],
  style: "prism",
  photo: PHOTO,
  emails: [
    {
      key: "goals",
      subject: "Welcome: your goals for the first 60 days",
      preheader: "A few questions, so your setup fits the way you work.",
      to: "form",
      make: () =>
        parts(
          cover("Your first 60 days", { tag: "Welcome", lead: "A few questions, so your setup fits the way you work.", go: "Set your goals", photo: PHOTO }),
          stages(["Goals", "Rollout", "Results", "Review"], 0),
          say(`${HI} thank you for choosing us. Before we set anything up, we'd like to know what a good result looks like for your team. Your answers shape the plan, and these are the people who'll be with you.`),
          card({
            bar: "Your contacts",
            rows: [
              ["Success", "[Success contact]"],
              ["Technical help", "[Help contact]"],
              ["Setup guide", "[Setup guide link]"],
            ],
          }),
          foot(WHY),
        ),
    },
    {
      key: "rollout",
      subject: "Your team rollout, in three steps",
      preheader: "A small group first, then everyone else.",
      make: () =>
        parts(
          mast("Team rollout"),
          stages(["Goals", "Rollout", "Results", "Review"], 1),
          open("Your rollout,", "in three steps", { lead: `${HI} now for the people who'll use it every day. Start with a small group, so questions come up while they're still easy to answer.` }),
          steps(null, [
            ["A first group", "Three to five people who do the work most often."],
            ["One shared process", "The group moves one real process over, start to finish."],
            ["The full team", "The first group shows the others. People learn fastest from a colleague."],
          ]),
          beside(tallPhoto("presenter-talking-group"), "A training with your data", "We'll lead the session in your own account, so everyone learns on work they already know."),
          act("Schedule a team training"),
          foot(WHY),
        ),
    },
    {
      key: "results",
      subject: "One month in: signs of a good start",
      preheader: "Four signs to look for, and a hand with any that are missing.",
      make: () =>
        parts(
          half("Signs of a good start", tallPhoto("colleagues-working-laptops"), { tag: "One month in", lead: "Four signs that the product has become part of the work.", go: "Schedule a session" }),
          say(`${HI} you're one month in. If all four signs below are true, your team is off to a strong start. If one is missing, that's normal, and a short session together usually settles it.`),
          checks("After one month", ["Everyone invited has signed in", "One process runs fully in the product", "The old spreadsheet or tool is no longer updated", "One person answers questions inside your team"]),
          foot(WHY),
        ),
    },
    {
      key: "review",
      subject: "Your 60-day review",
      preheader: "What you set out to do, how it went and what comes next.",
      make: () =>
        parts(
          mast("60-day review"),
          stages(["Goals", "Rollout", "Results", "Review"], 3),
          open("Your first results,", "against your goals", { lead: `${HI} you've had two months with the product, which is enough to see how it compares with what you wanted. We'll bring the numbers. You bring anything that still gets in the way.` }),
          timeline("Review agenda", [
            ["10 min", "Goals", "What you planned, and where it stands"],
            ["10 min", "Use", "Who works in the product, and how often"],
            ["10 min", "Next quarter", "The next process to move over"],
          ]),
          finish("60 days, in 30 minutes", "Bring anyone who set the goals with you. They'll want to see how it went.", "Schedule the review"),
          foot(WHY),
        ),
    },
  ],
  steps: [
    { alert: "New customer: the first 60 days have started" },
    { mail: "goals" },
    { formWithin: 5, sent: [], late: [{ alert: "New customer has not shared their goals after five days" }] },
    { days: 3 },
    { mail: "rollout" },
    { days: 21 },
    { mail: "results" },
    { days: 28 },
    { mail: "review" },
  ],
  blanks: {
    "Success contact": "Dana Reed, dana@acme.com",
    "Help contact": "support@acme.com",
    "Setup guide link": "help.acme.com/start",
  },
};
