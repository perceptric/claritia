import { act, foot, items, parts, say } from "../../design/email/gallery/kit.ts";
import { compare, cover, half, mast, open, timeline } from "../../design/email/gallery/scenes.ts";
import { sitePhoto, tallPhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because you asked us about a fractional CFO.";
const HI = "Hi {{first_name|there}},";
const PHOTO = sitePhoto("printed-reports-charts");

/** For consulting firms: from a fractional CFO inquiry to an introductory call with numbers to hand. */
export const CFO: Recipe = {
  key: "fractional-cfo",
  name: "Fractional CFO inquiry",
  who: "Consulting firms",
  line: "The first 30 days, five numbers for the call and a comparison with a full-time hire",
  form: "consulting.fractional-cfo-inquiry",
  stops: ["booked"],
  style: "advisory",
  photo: PHOTO,
  emails: [
    {
      key: "days",
      subject: "The first 30 days with a fractional CFO",
      preheader: "What changes in month one, week by week.",
      make: () =>
        parts(
          cover("The first 30 days", { tag: "CFO inquiry", lead: "What changes in month one, week by week.", go: "Reserve an introductory call", photo: PHOTO }),
          say(`${HI} thank you for telling us about your numbers and your main challenge. A partner will read your answers before we speak. In the meantime, this is how a first month usually runs, so you know what you'd be saying yes to.`),
          timeline("Month one", [
            ["Week 1", "Cash position", "A 13-week cash forecast"],
            ["Week 2", "Monthly close", "Dates, owners and a checklist"],
            ["Week 3", "Reporting", "One page of numbers your whole leadership team can read"],
            ["Week 4", "Priorities", "The financial decisions for the next quarter"],
          ]),
          foot(WHY),
        ),
    },
    {
      key: "numbers",
      subject: "Five numbers that make our call more useful",
      preheader: "Rough estimates are fine. Your bookkeeper may have most of them.",
      make: () =>
        parts(
          mast("Preparation"),
          open("Five numbers", "for the call", { lead: `${HI} with these at hand, we can spend more of the call on your decisions and less on questions. Estimates are fine. If you don't have one of them, that's useful to know too.` }),
          items("Numbers to have ready", [
            ["coins", "Cash in the bank", "The balance today, across all accounts"],
            ["chart", "Monthly costs", "The average of the last three months"],
            ["clock", "Unpaid invoices", "The total, and how much is overdue"],
            ["target", "Gross margin", "For your main product or service"],
            ["page", "Debt", "Each loan, with its next payment date"],
          ]),
          act("Reserve an introductory call"),
          foot(WHY),
        ),
    },
    {
      key: "compare",
      subject: "Full-time or fractional: a fair comparison",
      preheader: "Sometimes the answer is full-time, and we'll say so.",
      make: () =>
        parts(
          half("Full-time or fractional", tallPhoto("people-looking-city"), { tag: "Comparison", lead: "The same experience, every day or a few days a month." }),
          say(`${HI} you may be weighing this up against hiring someone. These are the points that usually decide it. If full-time suits you better, we'll tell you.`),
          compare("Full-time", "Fractional", [
            ["Cost", "A salary with benefits", "[CFO fee]"],
            ["Time", "Every working day", "The days you need"],
            ["Team", "A finance department to lead", "One bookkeeper to support"],
            ["Decisions", "Several each day", "A few important ones a month"],
          ]),
          act("Reserve an introductory call", "We'll talk through both, for your company."),
          foot(WHY),
        ),
    },
  ],
  steps: [{ alert: "New fractional CFO inquiry" }, { mail: "days" }, { days: 3 }, { mail: "numbers" }, { days: 4 }, { mail: "compare" }],
  blanks: { "CFO fee": "$6,000 a month for four days" },
};
