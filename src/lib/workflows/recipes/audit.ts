import { act, band, details, foot, framed, items, parts, say, steps, title, top } from "../../design/email/gallery/kit.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because you requested an audit.";
const HI = "Hello {{first_name|there}},";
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
      preheader: "What we review, and the access we need to begin.",
      make: () =>
        parts(
          top("Audit request"),
          title("The scope of your audit", `${HI} thank you for the request. We review your last 90 days of campaigns and send written findings, with a clear order of work.`),
          framed("sticky-notes", "wide"),
          items("Areas we review", [
            ["users", "Audience match", "Who saw your ads, by job title and company size"],
            ["coins", "Spend by campaign", "Where the budget went, and what it returned"],
            ["target", "Lead quality", "Which forms brought in real opportunities"],
            ["chart", "Tracking", "Whether every conversion is counted once"],
          ]),
          details("Next step", [
            ["Access needed", "[Access instructions]"],
            ["Delivery", "[Delivery time]"],
          ]),
          act("Reserve a walkthrough", "Reply to this email to share access."),
          foot(WHY),
        ),
    },
    {
      key: "checks",
      subject: "The three things we check first",
      preheader: "Three places to look in your account today.",
      make: () =>
        parts(
          band("Our first three checks", { left: true, lead: "You can look at all three in your own account today." }),
          say(`${HI} these are the first places we look in an account like yours, and the reason for each.`),
          steps(null, [
            ["Audience overlap", "Two campaigns can bid for the same job titles and raise the price of both."],
            ["Cost per qualified lead", "Cost per form alone can hide weak leads."],
            ["Time to first reply", "A new lead loses interest while waiting to hear from you."],
          ]),
          act("Reserve a walkthrough"),
          foot(WHY),
        ),
    },
    {
      key: "walkthrough",
      subject: "Your audit findings: a 30-minute walkthrough",
      preheader: "The findings, the order of work and your questions.",
      make: () =>
        parts(
          top("Audit findings"),
          title("Your findings, in 30 minutes", `${HI} written findings are easier to use with the person who wrote them. A short call covers all of it.`),
          items("Walkthrough agenda", [
            ["chart", "Main findings", "Where the budget works, and where it does not", "10 min"],
            ["list", "Order of work", "What to change first, and the expected effect", "15 min"],
            ["chat", "Your questions", "Anything the report leaves open", "5 min"],
          ]),
          act("Reserve a walkthrough", "Bring whoever runs the campaigns day to day."),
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
