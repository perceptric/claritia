import { act, foot, items, parts, say } from "../../design/email/gallery/kit.ts";
import { card, cover, half, mast, open, stages, tiles } from "../../design/email/gallery/scenes.ts";
import { sitePhoto, tallPhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because your company has a contract with us.";
const HI = "Hi {{first_name|there}},";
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
      preheader: "25 minutes on what worked, well before you need to decide.",
      make: () =>
        parts(
          cover("A review of your year with us", { tag: "Contract renewal", lead: "25 minutes, well before your renewal date.", go: "Schedule the review", photo: PHOTO }),
          say(`${HI} thank you for this year with us. Your contract renews in about 90 days, and we'd like to look back with you first, so you can decide with the facts in front of you.`),
          items("Review agenda", [
            ["chart", "Use across your team", "Who works in the product, and how often", "5 min"],
            ["target", "Results", "What has changed since the contract began", "10 min"],
            ["list", "Open requests", "What you asked us for, and where it stands", "5 min"],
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
          open("Your options", "for the next year", { lead: `${HI} next year may call for a different plan, and a smaller one is fine too. Tell us which of these is closest, and we'll prepare that proposal.` }),
          tiles("Four ways to go", [
            ["page", "Renew as it is", "The same plan and seats for another year"],
            ["users", "Add seats", "For a team that has grown since last year"],
            ["swap", "Reduce seats", "So you don't pay for seats nobody uses"],
            ["chat", "Undecided", "Tell us what you'd like to see first"],
          ]),
          act("Complete the renewal check-in", "About three minutes. Nothing renews or changes when you send it."),
          foot(WHY),
        ),
    },
    {
      key: "documents",
      subject: "The documents for your renewal",
      preheader: "The price, the documents and your notice period, on one page.",
      make: () =>
        parts(
          half("Final steps before renewal", tallPhoto("handwritten-notes-beside"), { tag: "Renewal documents", lead: "Your contract renews in about 30 days. The details are on this page." }),
          say(`${HI} you'll find the renewal in full below. Reply with the name of the person who signs, and we'll send the documents straight to them, so it's one less thing for you to pass on.`),
          card({
            bar: "Renewal summary",
            status: "Ready when you are",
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
