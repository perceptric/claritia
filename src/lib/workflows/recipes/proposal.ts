import { act, foot, items, note, parts, say, steps } from "../../design/email/gallery/kit.ts";
import { beside, card, cover, half, mast, open } from "../../design/email/gallery/scenes.ts";
import { sitePhoto, tallPhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because we sent you a proposal.";
const HI = "Hello {{first_name|there}},";
const PHOTO = sitePhoto("handwritten-notes-beside");

/** For consulting firms: a proposal that is out and quiet. */
export const PROPOSAL: Recipe = {
  key: "proposal-signature",
  name: "Proposal awaiting signature",
  who: "Consulting firms",
  line: "A summary to forward, answers to usual concerns and a polite close",
  starts: [
    { kind: "list", name: "Proposals sent" },
    { kind: "event", name: "proposal.sent" },
  ],
  clients: true,
  again: 30,
  stops: ["booked"],
  style: "nocturne",
  photo: PHOTO,
  emails: [
    {
      key: "summary",
      subject: "Your proposal on one page",
      preheader: "The scope, the fee and the start date, ready to forward.",
      make: () =>
        parts(
          half("Your proposal, on one page", tallPhoto("handwritten-notes-beside"), { tag: "Proposal", lead: "The essentials, ready to forward." }),
          say(`${HI} proposals are often read by people who were not in our conversation. This page is for them.`),
          card({
            bar: "The proposal",
            status: "Awaiting your decision",
            big: "[Project fee]",
            sub: "Project fee",
            rows: [
              ["Outcome", "[Project outcome]"],
              ["Length", "[Project length]"],
              ["Start", "[Start date]"],
            ],
            go: "Discuss the proposal",
          }),
          foot(WHY),
        ),
    },
    {
      key: "concerns",
      subject: "Three points clients raise before signing",
      preheader: "Scope, internal time and the way out.",
      make: () =>
        parts(
          mast("Proposal"),
          open("Points raised", "before signing", { lead: `${HI} a quiet proposal often has an open point behind it. These are the usual three, with the answers we put in writing.` }),
          items("Concerns and answers", [
            ["target", "A scope that grows", "Changes are priced and approved before we begin them"],
            ["clock", "Time from your team", "[Client time needed]"],
            ["shield", "An early end", "[Ending terms]"],
          ]),
          beside(tallPhoto("people-talking-coffee"), "Another concern", "Reply with it, and you will have a written answer to share with your team.", true),
          act("Discuss the proposal"),
          foot(WHY),
        ),
    },
    {
      key: "close",
      subject: "Your proposal: a decision or a new date",
      preheader: "A reply with one number is all we need.",
      make: () =>
        parts(
          cover("The status of your proposal", { tag: "Proposal", lead: "A decision, or a new date." }),
          say(`${HI} we would like to plan the start with you, or release the date. A reply with a number is enough.`),
          steps("Three possible replies", [
            ["We would like to begin", "We will send the agreement for signature today."],
            ["We need a later date", "Tell us the month, and we will update the proposal."],
            ["We chose another way", "We will close the proposal and stop writing."],
          ]),
          note("Changes to the scope", "A smaller first phase is often possible."),
          act("Discuss the scope"),
          foot(WHY),
        ),
    },
  ],
  steps: [{ days: 2 }, { mail: "summary" }, { days: 4 }, { mail: "concerns" }, { days: 6 }, { alert: "Proposal unsigned after two weeks: the last email goes today" }, { mail: "close" }],
  blanks: {
    "Project outcome": "A pricing model your sales team can use",
    "Project length": "Ten weeks, in two phases",
    "Project fee": "$48,000, fixed",
    "Start date": "The first Monday of next month",
    "Client time needed": "Two hours a week from one person",
    "Ending terms": "Either side can stop after phase one",
  },
};
