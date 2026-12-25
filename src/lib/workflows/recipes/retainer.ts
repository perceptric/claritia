import { act, foot, parts, say, steps } from "../../design/email/gallery/kit.ts";
import { card, cover, finish, half, mast, open, plans, timeline } from "../../design/email/gallery/scenes.ts";
import { sitePhoto, tallPhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because you asked us about a monthly retainer.";
const HI = "Hi {{first_name|there}},";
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
      subject: "What a month with us looks like",
      preheader: "Planning, delivery and a report, week by week.",
      make: () =>
        parts(
          cover("One month of work, week by week", { tag: "Retainer inquiry", lead: "Planning, delivery and a report, at a fixed price.", go: "Reserve a planning call", photo: PHOTO }),
          say(`${HI} thank you for sharing your hours, budget and priorities. They make a useful plan much easier, and we're preparing yours now. In the meantime, here's how a month usually runs.`),
          timeline("A typical month", [
            ["Week 1", "Planning", "Priorities and hours, agreed with you before work starts"],
            ["Weeks 2, 3", "Delivery", "Finished work, shared for your review"],
            ["Week 4", "Report", "Hours used, results and what to do next"],
          ]),
          foot(WHY),
        ),
    },
    {
      key: "client",
      subject: "A client with a request like yours",
      preheader: "The starting point, the work and the result.",
      make: () =>
        parts(
          mast("Client summary"),
          open("A client", "with a similar request", { lead: `${HI} it helps to see how this works for someone else before you decide. Here's where they started, what we did together and what changed.` }),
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
          half("Three scopes, three prices", tallPhoto("team-meeting-around"), { tag: "Scope options", lead: "Your choice isn't final. You can move between them with a month's notice." }),
          say(`${HI} most retainers start with one of these. If you're between two, start with the smaller one. It's easy to add to later.`),
          plans([
            ["Focused", "One service", "[Focused price]"],
            ["Combined", "Two or three services", "[Combined price]"],
            ["Full team", "From planning to delivery", "[Full team price]"],
          ]),
          act("Reserve a planning call", "If you're not sure which one fits, we'll work it out with you on the call."),
          foot(WHY),
        ),
    },
    {
      key: "close",
      subject: "Your retainer plan, whenever you're ready",
      preheader: "A one-number reply is enough. No explanation needed.",
      make: () =>
        parts(
          mast("Your inquiry"),
          open("Your plan,", "when it suits you", { lead: `${HI} we haven't found a time yet, and that's fine. Reply with a number, and we'll take it from there.` }),
          steps("Three easy replies", [
            ["The start date has moved", "Tell us the month, and we'll write to you then."],
            ["The scope has changed", "Tell us what's different, and we'll adjust the plan."],
            ["We chose another agency", "Thank you for considering us. We'll close your inquiry and stop writing."],
          ]),
          finish("Questions from your team", "Bring them to a short call, and bring whoever is asking.", "Reserve a planning call"),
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
