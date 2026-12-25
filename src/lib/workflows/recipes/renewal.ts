import { act, band, details, foot, framed, items, parts, say, steps, title, top } from "../../design/email/gallery/kit.ts";
import { sitePhoto } from "./photos.ts";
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
          top("Contract renewal"),
          title("A review of your year with us", `${HI} your contract renews in about 90 days. We would like to look at the past year with you before you decide on the next one.`),
          framed(PHOTO, "wide"),
          items("Review agenda", [
            ["chart", "Use across your team", "Who works in the product, and how often", "5 min"],
            ["target", "Results", "What has changed since the contract began", "10 min"],
            ["list", "Open requests", "What you asked for, and where it stands", "5 min"],
            ["flag", "The year ahead", "Your plans, and what they need from us", "5 min"],
          ]),
          act("Schedule the review"),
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
          band("Your renewal options", { left: true, lead: "Your answers decide which proposal we prepare." }),
          say(`${HI} there are four ways to go from here. A short check-in is enough for us to prepare the right one.`),
          steps(null, [
            ["Renew as it is", "The same plan, seats and terms for another year."],
            ["Add seats", "For a team that has grown since last year."],
            ["Reduce seats", "For seats that are no longer in use."],
            ["Undecided", "Tell us what you need to see before you decide."],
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
          top("Renewal documents"),
          title("Final steps before renewal", `${HI} your contract renews in about 30 days. Reply with the name of the person who signs, and we will send the documents to them.`),
          details("Renewal summary", [
            ["Renewal price", "[Renewal price]"],
            ["Documents", "[Renewal documents]"],
            ["Notice period", "[Notice period]"],
          ]),
          act("Schedule a short call", "For questions from finance or legal."),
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
