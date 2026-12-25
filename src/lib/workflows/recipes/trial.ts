import { act, checks, foot, items, parts, say } from "../../design/email/gallery/kit.ts";
import { beside, card, compare, cover, half, mast, open, stages } from "../../design/email/gallery/scenes.ts";
import { sitePhoto, tallPhoto } from "./photos.ts";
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
          cover("Your first step", { tag: "Free trial", lead: "One step shows the product working with your own data.", go: "Open your account", photo: PHOTO }),
          say(`${HI} your trial is open. We recommend this step before anything else.`),
          card({
            bar: "Your trial",
            status: "Recommended first step",
            big: "[First step]",
            rows: [
              ["Time needed", "[First step time]"],
              ["Help", "[Support contact]"],
            ],
          }),
          foot(WHY),
        ),
    },
    {
      key: "help",
      subject: "Help with your trial setup",
      preheader: "Three ways to get started, including a call with our team.",
      make: () =>
        parts(
          mast("Free trial"),
          stages(["First step", "Setup help", "Results", "Your plan"], 1),
          open("Help", "with your setup", { lead: `${HI} if the first step is still open, one of these will move it forward.` }),
          items("Ways to get started", [
            ["calendar", "Setup call", "We complete the first step with you, on screen", "20 min"],
            ["users", "Teammate access", "Invite the person who knows your data best"],
            ["chat", "Written help", "Reply to this email with what is in the way"],
          ]),
          beside(tallPhoto("woman-desk-phone"), "One short call", "Most of the work can be done together, while you watch it happen in your own account."),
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
          half("Results your team can share", tallPhoto("printed-charts-phones"), { tag: "Trial review", lead: "Two minutes, and your results are on one page.", go: "Start the review" }),
          say(`${HI} whoever approves the purchase will ask what the trial showed. This short review collects the answer, and we reply with a plan recommendation.`),
          checks("Covered in the review", ["What worked during the trial", "What is still missing", "Who makes the final decision", "The plan under consideration"]),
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
          mast("Trial ending"),
          stages(["First step", "Setup help", "Results", "Your plan"], 3),
          open("Your account", "after the trial", { lead: `${HI} your trial ends soon. This is what each choice means for your account and your data.` }),
          compare("Without a plan", "With a plan", [
            ["Access", "Ends with the trial", "Continues, with your setup"],
            ["Your data", "[Data after the trial]", "Kept and active"],
            ["Price", "None", "[Starting price]"],
            ["Billing", "None", "[Billing terms]"],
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
