import { act, band, checks, details, foot, framed, items, parts, say, steps, title, top } from "../../design/email/gallery/kit.ts";
import { sitePhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because your company is a customer.";
const HI = "Hello {{first_name|there}},";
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
      preheader: "A short survey, so your setup fits the work you do.",
      to: "form",
      make: () =>
        parts(
          top("Welcome"),
          title("Your first 60 days", `${HI} thank you for choosing us. A short survey tells us what a good result looks like for your team, and we plan the setup around it.`),
          framed(PHOTO, "wide"),
          details("Your contacts", [
            ["Customer success", "[Success contact]"],
            ["Technical help", "[Help contact]"],
            ["Setup guide", "[Setup guide link]"],
          ]),
          act("Set your goals", "It takes about five minutes."),
          foot(WHY),
        ),
    },
    {
      key: "rollout",
      subject: "Your team rollout, in three steps",
      preheader: "A small group first, then everyone else.",
      make: () =>
        parts(
          band("A rollout in three steps", { left: true, lead: "Teams that begin with a small group settle in with fewer questions." }),
          say(`${HI} with the setup in place, the next step is the people who will use it every day.`),
          steps(null, [
            ["A first group", "Three to five people who do the work most often."],
            ["One shared process", "The group moves one real process over, from start to finish."],
            ["The full team", "The first group shows the others how it works."],
          ]),
          act("Schedule a team training", "We lead the session with your own data."),
          foot(WHY),
        ),
    },
    {
      key: "results",
      subject: "One month in: signs of a good start",
      preheader: "Four signs to look for, and help with any that are missing.",
      make: () =>
        parts(
          top("One month"),
          title("Signs of a good start", `${HI} these four show that the product has become part of the work. If one is missing, a short call usually settles it.`),
          checks("After one month", ["Everyone invited has signed in", "One process runs fully in the product", "The old spreadsheet or tool is no longer updated", "One person answers questions inside your team"]),
          act("Schedule a working session"),
          foot(WHY),
        ),
    },
    {
      key: "review",
      subject: "Your 60-day review",
      preheader: "Results against your goals, and a plan for the next quarter.",
      make: () =>
        parts(
          top("60-day review"),
          title("Your first results", `${HI} two months is enough to compare results with the goals you set. We bring the numbers, and you bring the open questions.`),
          items("Review agenda", [
            ["target", "Goals", "What you planned, and where it stands", "10 min"],
            ["chart", "Use", "Who works in the product, and how often", "10 min"],
            ["flag", "Next quarter", "The next process to move over", "10 min"],
          ]),
          act("Schedule the review"),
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
    "Success contact": "Dana Reed, dana@yourcompany.com",
    "Help contact": "support@yourcompany.com",
    "Setup guide link": "help.yourcompany.com/start",
  },
};
