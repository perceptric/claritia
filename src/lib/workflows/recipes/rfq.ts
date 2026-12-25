import { act, checks, foot, items, parts, say } from "../../design/email/gallery/kit.ts";
import { card, cover, finish, half, mast, open, stages, timeline } from "../../design/email/gallery/scenes.ts";
import { sitePhoto, tallPhoto } from "./photos.ts";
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
          cover("Your parts are under review", { tag: "Quote request", lead: "An engineer reads your drawings before anyone puts a price on them.", photo: PHOTO }),
          stages(["Drawings", "Quote", "Approval", "First order"], 0),
          say(`${HI} thank you for the request. This is what to expect.`),
          card({
            bar: "Your quote",
            status: "In engineering review",
            big: "[Quote time]",
            sub: "Quote delivery",
            rows: [
              ["Lead time", "[Lead time]"],
              ["Minimum order", "[Minimum order]"],
            ],
            go: "Schedule an engineering call",
          }),
          foot(WHY),
        ),
    },
    {
      key: "details",
      subject: "Five details that hold up most quotes",
      preheader: "Reply with any that are missing from your drawings.",
      make: () =>
        parts(
          mast("Quote request"),
          open("Five details", "that hold up a quote", { lead: `${HI} with all five, the first price is usually the final one. If one is not in your files yet, reply with it.` }),
          checks("In your drawings", ["Material and grade", "Tolerances on the critical dimensions", "Surface finish or coating", "Quantity for the first order, and for the year", "Certificates you need with delivery"]),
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
          half("Documents for approval", tallPhoto("building-plans-tools"), { tag: "Quality", lead: "Ready whenever your quality team wants them." }),
          say(`${HI} a new supplier has to pass your own checks first. Reply with the documents you need.`),
          items("Ready to send", [
            ["shield", "Certifications", "[Certifications]"],
            ["page", "Inspection reports", "First article and final inspection, with each order"],
            ["list", "Material certificates", "Traceable to the batch"],
            ["globe", "Shipping terms", "[Shipping terms]"],
          ]),
          act("Review the quote together"),
          foot(WHY),
        ),
    },
    {
      key: "order",
      subject: "A small first order",
      preheader: "A way to check the parts before you commit to volume.",
      make: () =>
        parts(
          mast("First order"),
          stages(["Drawings", "Quote", "Approval", "First order"], 3),
          open("A first order,", "without the risk", { lead: `${HI} most of our customers begin with a small run and approve it before the full quantity.` }),
          timeline("From sample to volume", [
            ["First", "First article", "We make one part and measure every dimension"],
            ["Then", "Your approval", "You test it, and nothing else is made until you agree"],
            ["Last", "The full run", "Produced to the approved part, with delivery dates in writing"],
          ]),
          finish("Your first article", "Tell us the part and the date you need it.", "Plan the first order"),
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
