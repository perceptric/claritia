import { act, band, checks, details, foot, framed, items, parts, say, steps, title, top } from "../../design/email/gallery/kit.ts";
import { sitePhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because you requested a quote.";
const HI = "Hello {{first_name|there}},";
const PHOTO = sitePhoto("building-plans-tools");

/** For manufacturers: a quote request, from the drawings to the first order. */
export const RFQ: Recipe = {
  key: "quote-first-order",
  name: "Quote request to first order",
  who: "Manufacturers",
  line: "Complete drawings, quality documents, a quote review and the first order",
  form: "manufacturing.rfq",
  stops: ["booked"],
  style: "workbench",
  photo: PHOTO,
  emails: [
    {
      key: "received",
      subject: "Your quote request: what happens next",
      preheader: "The review, the quote and the details that save time.",
      make: () =>
        parts(
          top("Quote request"),
          title("Your parts are under review", `${HI} thank you for the request. An engineer is reading your drawings now, before anyone puts a price on them.`),
          framed(PHOTO, "wide"),
          details("Your quote", [
            ["Quote ready", "[Quote time]"],
            ["Usual lead time", "[Lead time]"],
            ["Minimum order", "[Minimum order]"],
          ]),
          act("Schedule an engineering call", "Useful for tight tolerances and new materials."),
          foot(WHY),
        ),
    },
    {
      key: "details",
      subject: "Five details that hold up most quotes",
      preheader: "Reply with any that are missing from your drawings.",
      make: () =>
        parts(
          band("Details that hold up a quote", { left: true, lead: "With all five, the first price is usually the final one." }),
          say(`${HI} if one of these is not in your files yet, a reply to this email is enough.`),
          checks(null, ["Material and grade", "Tolerances on the critical dimensions", "Surface finish or coating", "Quantity for the first order, and for the year", "Certificates you need with delivery"]),
          act("Schedule an engineering call"),
          foot(WHY),
        ),
    },
    {
      key: "quality",
      subject: "Quality documents for your supplier file",
      preheader: "What your purchasing and quality teams will ask for.",
      make: () =>
        parts(
          top("Quality"),
          title("Documents for approval", `${HI} a new supplier has to pass your own checks first. These are ready whenever your quality team wants them.`),
          items("Ready to send", [
            ["shield", "Certifications", "[Certifications]"],
            ["page", "Inspection reports", "First article and final inspection, with each order"],
            ["list", "Material certificates", "Traceable to the batch"],
            ["globe", "Shipping terms", "[Shipping terms]"],
          ]),
          act("Review the quote together", "Reply with the documents you need."),
          foot(WHY),
        ),
    },
    {
      key: "order",
      subject: "A small first order",
      preheader: "A way to check the parts before you commit to volume.",
      make: () =>
        parts(
          top("First order"),
          title("A first order without the risk", `${HI} most of our customers begin with a small run and approve it before the full quantity.`),
          steps("From sample to volume", [
            ["First article", "We make one part and measure every dimension."],
            ["Your approval", "You test it, and nothing else is made until you agree."],
            ["The full run", "Produced to the approved part, with delivery dates in writing."],
          ]),
          act("Plan the first order"),
          foot(WHY),
        ),
    },
  ],
  steps: [{ alert: "New quote request" }, { mail: "received" }, { days: 2 }, { mail: "details" }, { days: 5 }, { mail: "quality" }, { days: 6 }, { mail: "order" }],
  blanks: {
    "Quote time": "Within two business days",
    "Lead time": "Four to six weeks",
    "Minimum order": "50 parts",
    Certifications: "ISO 9001, with the current certificate",
    "Shipping terms": "Ex works or delivered, in your currency",
  },
};
