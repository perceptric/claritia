import { act, foot, items, parts, say } from "../../design/email/gallery/kit.ts";
import { compare, cover, half, mast, open, timeline } from "../../design/email/gallery/scenes.ts";
import { sitePhoto, tallPhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because you asked us about a fractional CFO.";
const HI = "Hello {{first_name|there}},";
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
      preheader: "Cash, the monthly close, reporting and priorities.",
      make: () =>
        parts(
          cover("The first 30 days", { tag: "CFO inquiry", lead: "Cash, the monthly close, reporting and priorities.", go: "Reserve an introductory call", photo: PHOTO }),
          say(`${HI} thank you for the details. A partner is reviewing them now. This is how the first month usually runs.`),
          timeline("Month one", [
            ["Week 1", "Cash position", "A 13-week cash forecast"],
            ["Week 2", "Monthly close", "Dates, owners and a checklist"],
            ["Week 3", "Reporting", "One page of numbers for your leadership team"],
            ["Week 4", "Priorities", "The financial decisions for the next quarter"],
          ]),
          foot(WHY),
        ),
    },
    {
      key: "numbers",
      subject: "Five numbers to have ready for our call",
      preheader: "Estimates are fine. They set the agenda.",
      make: () =>
        parts(
          mast("Preparation"),
          open("Five numbers", "for the call", { lead: `${HI} a first conversation goes further with these at hand. Estimates are fine, and your bookkeeper will have most of them.` }),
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
      preheader: "Cost, time and the company each one suits.",
      make: () =>
        parts(
          half("Full-time or fractional", tallPhoto("people-looking-city"), { tag: "Comparison", lead: "The same experience, every day or a few days a month." }),
          say(`${HI} these points usually decide which of the two fits a company.`),
          compare("Full-time", "Fractional", [
            ["Cost", "A salary with benefits", "[CFO fee]"],
            ["Time", "Every working day", "The days you need"],
            ["Team", "A finance department to lead", "One bookkeeper to support"],
            ["Decisions", "Several each day", "A few important ones a month"],
          ]),
          act("Reserve an introductory call"),
          foot(WHY),
        ),
    },
  ],
  steps: [{ alert: "New fractional CFO inquiry" }, { mail: "days" }, { days: 3 }, { mail: "numbers" }, { days: 4 }, { mail: "compare" }],
  blanks: { "CFO fee": "$6,000 a month for four days" },
};
