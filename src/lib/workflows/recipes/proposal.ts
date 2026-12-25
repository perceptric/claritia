import { act, foot, items, note, parts, say, sign, steps } from "../../design/email/gallery/kit.ts";
import { beside, card, cover, half, mast, open } from "../../design/email/gallery/scenes.ts";
import { sitePhoto, tallPhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because we sent you a proposal.";
const HI = "Hi {{first_name|there}},";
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
      preheader: "The outcome, the fee and the start date, ready to forward.",
      make: () =>
        parts(
          half("Your proposal, on one page", tallPhoto("handwritten-notes-beside"), { tag: "Proposal", lead: "For the people who weren't in the room." }),
          say(`${HI} someone who wasn't in our conversation will probably need to say yes to this too. This page gives them the essentials, so you don't have to explain it all again.`),
          card({
            bar: "The proposal",
            status: "Ready to forward",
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
      preheader: "Scope, your team's time and the way out, answered in writing.",
      make: () =>
        parts(
          mast("Proposal"),
          open("Points raised", "before signing", { lead: `${HI} this is a real decision, and it's right to take your time over it. These are the three things clients most often ask us first, with the answers we'd put in writing.` }),
          items("Concerns and answers", [
            ["target", "A scope that grows", "You see the price of any change and approve it before we begin"],
            ["clock", "Time from your team", "[Client time needed]"],
            ["shield", "An early end", "[Ending terms]"],
          ]),
          beside(tallPhoto("people-talking-coffee"), "Another concern", "Reply with it, and we'll send a written answer you can share with your team.", true),
          act("Discuss the proposal"),
          foot(WHY),
        ),
    },
    {
      key: "close",
      subject: "Your proposal, and a start date that suits you",
      preheader: "A one-number reply is enough, whatever the answer.",
      make: () =>
        parts(
          cover("A start date that suits you", { tag: "Proposal", lead: "Now, later or not this time. Each one is fine." }),
          say(`${HI} I'd like to plan the start around what suits your team. Reply with a number, and I'll take care of the rest.`),
          steps("Three easy replies", [
            ["We would like to begin", "I'll send the agreement for signature."],
            ["We need a later date", "Tell me the month, and I'll update the proposal."],
            ["We chose another way", "Thank you for considering us. I'll close the proposal and stop writing."],
          ]),
          note("Changes to the scope", "If the whole of it is too much right now, a smaller first phase is often possible."),
          act("Discuss the scope"),
          sign("", "[Your name]", "[Your role]"),
          foot(WHY),
        ),
    },
  ],
  steps: [{ days: 2 }, { mail: "summary" }, { days: 4 }, { mail: "concerns" }, { days: 6 }, { alert: "Proposal unsigned after two weeks: the last email goes today" }, { mail: "close" }],
  blanks: {
    "Your name": "Dana Reed",
    "Your role": "Partner",
    "Project outcome": "A pricing model your sales team can use",
    "Project length": "Ten weeks, in two phases",
    "Project fee": "$48,000, fixed",
    "Start date": "The first Monday of next month",
    "Client time needed": "Two hours a week from one person",
    "Ending terms": "Either side can stop after phase one",
  },
};
