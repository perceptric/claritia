import { details, foot, parts, say, steps } from "../../design/email/gallery/kit.ts";
import { cover, finish, half, mast, open, tiles, timeline } from "../../design/email/gallery/scenes.ts";
import { tallPhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because you requested an audit.";
const HI = "Hi {{first_name|there}},";
/** A month's ad spend from which a lead gets its own alert. */
const LARGE = 20_000;

/** For agencies: from the audit request to the walkthrough call, with larger accounts called out. */
export const AUDIT: Recipe = {
  key: "ads-audit",
  name: "Audit request",
  who: "Agencies",
  line: "The scope, the first checks and the walkthrough call",
  form: "agency.linkedin-ads-audit-request",
  stops: ["booked"],
  style: "ultraviolet",
  photo: "sticky-notes",
  emails: [
    {
      key: "scope",
      subject: "Your LinkedIn ads audit: scope and access",
      preheader: "What we'll look at, and the one thing we need to begin.",
      make: () =>
        parts(
          cover("The scope of your audit", { tag: "Audit request", lead: "Your last 90 days of campaigns, with written findings and a clear order of work.", go: "Reserve a walkthrough", photo: "sticky-notes" }),
          say(`${HI} thank you for trusting us with a look inside your account. Here's what we'll go through. Reply to share access, and we'll begin.`),
          tiles("Areas we review", [
            ["users", "Audience match", "Who saw your ads, by job title and company size"],
            ["coins", "Spend by campaign", "Where the budget went, and what it brought back"],
            ["target", "Lead quality", "Which forms brought in real opportunities"],
            ["chart", "Tracking", "Whether every conversion is counted once"],
          ]),
          details("Next step", [
            ["Access needed", "[Access instructions]"],
            ["Delivery", "[Delivery time]"],
          ]),
          foot(WHY),
        ),
    },
    {
      key: "checks",
      subject: "The three things we check first",
      preheader: "You can look at all three today, without waiting for us.",
      make: () =>
        parts(
          mast("Ads audit"),
          open("Our first", "three checks", { lead: `${HI} while the audit is on its way, here are the first places we look in an account like yours. You can check them yourself and fix what you find.` }),
          steps(null, [
            ["Audience overlap", "Two campaigns can bid for the same job titles and push up the price of both."],
            ["Cost per qualified lead", "A low cost per form can hide leads that never turn into a sale."],
            ["Time to first reply", "Interest fades quickly, so an early reply is often the cheapest fix."],
          ]),
          finish("Your account, in detail", "We'll go through all three with you, on your own campaigns.", "Reserve a walkthrough"),
          foot(WHY),
        ),
    },
    {
      key: "walkthrough",
      subject: "Your audit findings: a 30-minute walkthrough",
      preheader: "What we found, what to do first and time for your questions.",
      make: () =>
        parts(
          half("Your findings, in 30 minutes", tallPhoto("printed-reports-charts"), { tag: "Audit findings", lead: "What we found, what to do first and time for your questions.", go: "Reserve a walkthrough" }),
          say(`${HI} a report is easier to use when you can ask the person who wrote it. Bring whoever runs the campaigns day to day. They'll get the most from it.`),
          timeline("Walkthrough agenda", [
            ["10 min", "Main findings", "Where the budget works, and where it could work harder"],
            ["15 min", "Order of work", "What to change first, and why"],
            ["5 min", "Your questions", "Anything you'd like explained"],
          ]),
          foot(WHY),
        ),
    },
  ],
  steps: [
    { when: [{ field: "answer.q.monthly_linkedin_ad_spend", op: "gt", value: LARGE }], yes: [{ alert: "Audit request from a larger account, over $20,000 a month in ads" }], no: [{ alert: "New audit request" }] },
    { mail: "scope" },
    { days: 2 },
    { mail: "checks" },
    { days: 3 },
    { mail: "walkthrough" },
  ],
  blanks: {
    "Access instructions": "Viewer access to your campaign account",
    "Delivery time": "Five business days",
  },
};
