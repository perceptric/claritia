import { act, band, foot, framed, items, note, say, parts, title, top } from "../../design/email/gallery/kit.ts";
import { sitePhoto } from "./photos.ts";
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
          top("CFO inquiry"),
          title("The first 30 days", `${HI} thank you for the details. A partner is reviewing them now. This is how the first month usually runs.`),
          framed(PHOTO, "wide"),
          items("Month one", [
            ["coins", "Cash position", "A 13-week cash forecast", "Week 1"],
            ["calendar", "Monthly close", "Dates, owners and a checklist", "Week 2"],
            ["chart", "Reporting", "One page of numbers for your leadership team", "Week 3"],
            ["flag", "Priorities", "The financial decisions for the next quarter", "Week 4"],
          ]),
          act("Reserve an introductory call"),
          foot(WHY),
        ),
    },
    {
      key: "numbers",
      subject: "Five numbers to have ready for our call",
      preheader: "Estimates are fine. They set the agenda.",
      make: () =>
        parts(
          band("Five numbers for the call", { left: true, lead: "Estimates are fine. They set the agenda." }),
          say(`${HI} a first conversation goes further with these at hand. Your bookkeeper will have most of them.`),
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
          top("Comparison"),
          title("Full-time or fractional", `${HI} some companies need a CFO every day. Others need the same experience a few days a month. These points usually decide it.`),
          items("Points to compare", [
            ["coins", "Cost", "A salary with benefits, or a monthly fee"],
            ["calendar", "Time", "Every working day, or the days you need"],
            ["users", "Team", "A finance department to lead, or one bookkeeper to support"],
            ["flag", "Decisions", "Financial decisions daily, or a few important ones a month"],
          ]),
          note("Our fee", "A fractional CFO from our firm is [CFO fee]."),
          act("Reserve an introductory call"),
          foot(WHY),
        ),
    },
  ],
  steps: [{ alert: "New fractional CFO inquiry" }, { mail: "days" }, { days: 3 }, { mail: "numbers" }, { days: 4 }, { mail: "compare" }],
  blanks: { "CFO fee": "$6,000 a month for four days" },
};
