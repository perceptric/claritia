import { act, band, checks, details, foot, framed, items, parts, say, title, top } from "../../design/email/gallery/kit.ts";
import { sitePhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because you started a free trial.";
const HI = "Hello {{first_name|there}},";
const PHOTO = sitePhoto("colleagues-working-laptops");

/** For software companies: a 14-day trial, from the first step to the choice of a plan. It ends when they pay. */
export const TRIAL: Recipe = {
  key: "trial-to-paid",
  name: "Trial to paid",
  who: "Software companies",
  line: "The first step, setup help, results for the decision maker and the plans",
  form: "saas.free-trial",
  linked: "saas.trial-results-review",
  stops: ["paid"],
  style: "orbit",
  photo: PHOTO,
  emails: [
    {
      key: "first",
      subject: "Your trial is ready: the first step",
      preheader: "One step shows the product working with your own data.",
      to: "product",
      make: () =>
        parts(
          top("Free trial"),
          title("Your first step", `${HI} your trial is open. We recommend one step before anything else, because it shows the product working with your own data.`),
          framed(PHOTO, "wide"),
          details("Recommended first step", [
            ["Step", "[First step]"],
            ["Time needed", "[First step time]"],
            ["Help", "[Support contact]"],
          ]),
          act("Open your account"),
          foot(WHY),
        ),
    },
    {
      key: "help",
      subject: "Help with your trial setup",
      preheader: "Three ways to get started, including a call with our team.",
      make: () =>
        parts(
          band("Help with your setup", { left: true, lead: "Most of the work can be done together, on one short call." }),
          say(`${HI} if the first step is still open, one of these will move it forward.`),
          items("Ways to get started", [
            ["calendar", "Setup call", "We complete the first step with you, on screen", "20 min"],
            ["users", "Teammate access", "Invite the person who knows your data best"],
            ["chat", "Written help", "Reply to this email with what is in the way"],
          ]),
          act("Schedule a setup call"),
          foot(WHY),
        ),
    },
    {
      key: "results",
      subject: "Your trial results, for the decision maker",
      preheader: "A two-minute review that puts your results on one page.",
      to: "form",
      make: () =>
        parts(
          top("Trial review"),
          title("Results your team can share", `${HI} whoever approves the purchase will ask what the trial showed. This short review collects the answer.`),
          checks("Covered in the review", ["What worked during the trial", "What is still missing", "Who makes the final decision", "The plan under consideration"]),
          act("Complete the trial review", "We reply with a plan recommendation."),
          foot(WHY),
        ),
    },
    {
      key: "plans",
      subject: "Your trial ends soon: plans and next steps",
      preheader: "The price, your data and billing after the trial.",
      to: "product",
      make: () =>
        parts(
          top("Trial ending"),
          title("Your account after the trial", `${HI} your trial ends soon. This is what each choice means for your account and your data.`),
          details("Plans and data", [
            ["Starting price", "[Starting price]"],
            ["Billing", "[Billing terms]"],
            ["Without a plan", "[Data after the trial]"],
          ]),
          act("Choose a plan", "Reply to this email if you need more time."),
          foot(WHY),
        ),
    },
  ],
  steps: [
    { alert: "New trial sign-up" },
    { mail: "first" },
    { clickWithin: 2, clicked: [{ days: 2, exact: true }], quiet: [{ mail: "help" }] },
    { days: 4, exact: true },
    { mail: "results" },
    { days: 5, exact: true },
    { mail: "plans" },
  ],
  blanks: {
    "First step": "Import your customer list",
    "First step time": "About ten minutes",
    "Support contact": "support@yourcompany.com, same-day replies",
    "Starting price": "$48 per user a month",
    "Billing terms": "Monthly or yearly, cancel at any time",
    "Data after the trial": "Your data is kept for 30 days",
  },
};
