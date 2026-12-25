import { act, foot, parts, say, steps } from "../../design/email/gallery/kit.ts";
import { card, cover, finish, half, mast, open, plans, timeline } from "../../design/email/gallery/scenes.ts";
import { sitePhoto, tallPhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because you asked us about a monthly retainer.";
const HI = "Hello {{first_name|there}},";
const PHOTO = sitePhoto("team-talking-around");

/** For agencies: from a retainer inquiry to the call where the proposal is agreed. */
export const RETAINER: Recipe = {
  key: "retainer-proposal",
  name: "Retainer inquiry to proposal",
  who: "Agencies",
  line: "How the month runs, a comparable client and three scopes with prices",
  form: "agency.monthly-retainer-inquiry",
  stops: ["booked"],
  style: "ember",
  photo: PHOTO,
  emails: [
    {
      key: "month",
      subject: "Your retainer inquiry: how a month runs",
      preheader: "Planning, delivery and a report, week by week.",
      make: () =>
        parts(
          cover("One month of work, week by week", { tag: "Retainer inquiry", lead: "Planning, delivery and a report, at a fixed price.", go: "Reserve a planning call", photo: PHOTO }),
          say(`${HI} thank you for the details. We are preparing a plan around the hours and priorities you gave us.`),
          timeline("A typical month", [
            ["Week 1", "Planning", "Priorities and hours, agreed before work starts"],
            ["Weeks 2, 3", "Delivery", "Finished work, shared for your review"],
            ["Week 4", "Report", "Hours used, results and the next priorities"],
          ]),
          foot(WHY),
        ),
    },
    {
      key: "client",
      subject: "One retainer client, and what changed",
      preheader: "The starting point, the work and the result.",
      make: () =>
        parts(
          mast("Client summary"),
          open("A client", "close to your request", { lead: `${HI} this is where they started, what we did and what changed.` }),
          card({
            bar: "Client summary",
            status: "Result",
            big: "[Client result]",
            rows: [
              ["Client", "[Client sector]"],
              ["Starting point", "[Client starting point]"],
              ["Work delivered", "[Work delivered]"],
            ],
            go: "Reserve a planning call",
          }),
          foot(WHY),
        ),
    },
    {
      key: "scope",
      subject: "Three retainer scopes, side by side",
      preheader: "What each one covers, and its monthly price.",
      make: () =>
        parts(
          half("Three scopes, three prices", tallPhoto("team-meeting-around"), { tag: "Scope options", lead: "You can move between them with a month's notice." }),
          say(`${HI} most retainers start with one of these.`),
          plans([
            ["Focused", "One service", "[Focused price]"],
            ["Combined", "Two or three services", "[Combined price]"],
            ["Full team", "From planning to delivery", "[Full team price]"],
          ]),
          act("Reserve a planning call", "We confirm the scope and the start date on the call."),
          foot(WHY),
        ),
    },
    {
      key: "close",
      subject: "Your retainer inquiry: before we close it",
      preheader: "One reply is enough. Here are the usual three.",
      make: () =>
        parts(
          mast("Your inquiry"),
          open("The status", "of your inquiry", { lead: `${HI} we have not agreed on a time yet, and that is fine. Reply with a number, and we will take it from there.` }),
          steps("Three possible replies", [
            ["The start date has moved", "Tell us the month, and we will write to you then."],
            ["The scope has changed", "Tell us what is different, and we will adjust the plan."],
            ["We chose another agency", "We will close your inquiry and stop writing."],
          ]),
          finish("Questions from your team", "We are glad to answer them on a short call.", "Reserve a planning call"),
          foot(WHY),
        ),
    },
  ],
  steps: [{ alert: "New retainer inquiry" }, { mail: "month" }, { days: 2 }, { mail: "client" }, { days: 4 }, { mail: "scope" }, { days: 6 }, { mail: "close" }],
  blanks: {
    "Client sector": "A logistics software company",
    "Client starting point": "Four suppliers and no shared plan",
    "Work delivered": "One content and paid media plan",
    "Client result": "Twice the qualified leads in six months",
    "Focused price": "From $3,500 a month",
    "Combined price": "From $7,500 a month",
    "Full team price": "From $14,000 a month",
  },
};
