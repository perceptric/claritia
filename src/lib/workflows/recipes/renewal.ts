import { act, foot, items, parts, say } from "../../design/email/gallery/kit.ts";
import { card, cover, half, mast, open, stages, tiles } from "../../design/email/gallery/scenes.ts";
import { sitePhoto, tallPhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because your company has a contract with us.";
const HI = "Hello {{first_name|there}},";
const PHOTO = sitePhoto("people-shaking-hands");
/** A yearly contract starts it again; a second signal in the same year doesn't. */
const SAME_YEAR = 300;

/** For software companies: the 90 days before a contract renews. */
export const RENEWAL: Recipe = {
  key: "contract-renewal",
  name: "Contract renewal",
  who: "Software companies",
  line: "A review of the year, the renewal options and the documents, from 90 days ahead",
  linked: "saas.annual-plan-renewal-check-in",
  starts: [
    { kind: "list", name: "Renewals in 90 days" },
    { kind: "event", name: "renewal.due" },
  ],
  clients: true,
  again: SAME_YEAR,
  stops: ["booked"],
  style: "corporate",
  photo: PHOTO,
  emails: [
    {
      key: "year",
      subject: "Your renewal: a review of the past year",
      preheader: "A 25-minute review, well before your renewal date.",
      make: () =>
        parts(
          cover("A review of your year with us", { tag: "Contract renewal", lead: "25 minutes, well before your renewal date.", go: "Schedule the review", photo: PHOTO }),
          say(`${HI} your contract renews in about 90 days. We would like to look at the past year with you before you decide on the next one.`),
          items("Review agenda", [
            ["chart", "Use across your team", "Who works in the product, and how often", "5 min"],
            ["target", "Results", "What has changed since the contract began", "10 min"],
            ["list", "Open requests", "What you asked for, and where it stands", "5 min"],
            ["flag", "The year ahead", "Your plans, and what they need from us", "5 min"],
          ]),
          foot(WHY),
        ),
    },
    {
      key: "options",
      subject: "Your renewal options, side by side",
      preheader: "A short check-in tells us which proposal to prepare.",
      to: "form",
      make: () =>
        parts(
          mast("Contract renewal"),
          stages(["Year review", "Options", "Contract", "Renewal"], 1),
          open("Your options", "for the next year", { lead: `${HI} there are four ways to go from here. A short check-in is enough for us to prepare the right proposal.` }),
          tiles("Four ways to go", [
            ["page", "Renew as it is", "The same plan, seats and terms for another year"],
            ["users", "Add seats", "For a team that has grown since last year"],
            ["swap", "Reduce seats", "For seats that are no longer in use"],
            ["chat", "Undecided", "Tell us what you need to see first"],
          ]),
          act("Complete the renewal check-in", "It takes about three minutes."),
          foot(WHY),
        ),
    },
    {
      key: "documents",
      subject: "The documents for your renewal",
      preheader: "The price, the documents and the notice period.",
      make: () =>
        parts(
          half("Final steps before renewal", tallPhoto("handwritten-notes-beside"), { tag: "Renewal documents", lead: "Your contract renews in about 30 days." }),
          say(`${HI} reply with the name of the person who signs, and we will send the documents to them.`),
          card({
            bar: "Renewal summary",
            status: "Ready to sign",
            big: "[Renewal price]",
            sub: "Renewal price",
            rows: [
              ["Documents", "[Renewal documents]"],
              ["Notice period", "[Notice period]"],
            ],
            go: "Schedule a short call",
          }),
          foot(WHY),
        ),
    },
  ],
  steps: [{ alert: "Contract renewal in 90 days" }, { mail: "year" }, { days: 30 }, { mail: "options" }, { days: 30 }, { mail: "documents" }],
  blanks: {
    "Renewal price": "$48 per user a month, unchanged",
    "Renewal documents": "Order form and data agreement",
    "Notice period": "30 days before the renewal date",
  },
};
