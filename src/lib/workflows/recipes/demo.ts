import { act, foot, items, parts, say, steps } from "../../design/email/gallery/kit.ts";
import { beside, card, cover, finish, half, mast, open, tiles } from "../../design/email/gallery/scenes.ts";
import { tallPhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because you requested a demo.";
const HI = "Hello {{first_name|there}},";

/** For software companies: one demo for several deciders, with what each of them needs to see. */
export const DEMO: Recipe = {
  key: "demo-committee",
  name: "Demo for a buying committee",
  who: "Software companies",
  line: "One demo for every decision maker, with an agenda for each role",
  form: "saas.demo-for-a-buying-committee",
  stops: ["booked"],
  style: "lagoon",
  photo: "team-laughing",
  emails: [
    {
      key: "plan",
      subject: "Your demo request: the session plan",
      preheader: "One 45-minute session, structured around your criteria.",
      make: () =>
        parts(
          cover("One demo for your whole team", { tag: "Demo request", lead: "One 45-minute session, planned around the criteria you ranked.", go: "Choose a time", photo: "team-laughing" }),
          say(`${HI} thank you for the details. Each person who joins sees what they need to decide, in one sitting.`),
          items("Session plan", [
            ["target", "Workflow fit", "Your own process, from start to finish", "20 min"],
            ["shield", "Security and compliance", "Access controls and data handling", "10 min"],
            ["coins", "Total cost", "Licenses, setup and support", "10 min"],
            ["chat", "Open questions", "Anything your team wants to cover", "5 min"],
          ]),
          foot(WHY),
        ),
    },
    {
      key: "roles",
      subject: "What each person on your team will want to see",
      preheader: "A short agenda for each role in the decision.",
      make: () =>
        parts(
          mast("Demo request"),
          open("An agenda", "for every role", { lead: `${HI} the session answers each person's concerns at once, so nobody needs a second meeting.` }),
          tiles("Prepared for your team", [
            ["flag", "Executive", "Time to value and a first-quarter plan"],
            ["coins", "Finance", "The full cost, with setup and support"],
            ["shield", "IT and security", "Sign-in, access levels and data handling"],
            ["users", "Team lead", "A normal working day in the product"],
          ]),
          beside(tallPhoto("team-talking-around"), "Agendas by email", "Reply with a name for any of these roles, and we will send that person their part of the session."),
          act("Choose a time"),
          foot(WHY),
        ),
    },
    {
      key: "summary",
      subject: "A one-page summary for finance and IT",
      preheader: "Price, setup, security and contract terms on one page.",
      make: () =>
        parts(
          half("One page to forward", tallPhoto("printed-reports-charts"), { tag: "Summary", lead: "What finance and IT ask for first, ready to send on." }),
          say(`${HI} you can forward this page as it is. Finance and IT are also welcome in the session.`),
          card({
            bar: "Product summary",
            status: "Ready to forward",
            big: "[Price]",
            sub: "Starting price",
            rows: [
              ["Setup", "[Setup time]"],
              ["Security", "[Security]"],
              ["Contract", "[Contract terms]"],
              ["Support", "[Support]"],
            ],
            go: "Choose a time",
          }),
          foot(WHY),
        ),
    },
    {
      key: "close",
      subject: "One question before we close your request",
      preheader: "One reply is enough. Here are the usual three.",
      make: () =>
        parts(
          mast("Your request"),
          open("One reply", "before we close this", { lead: `${HI} we have not found a time yet, and that is fine. A single number helps us do the right thing next.` }),
          steps("Three possible replies", [
            ["The timing has changed", "Tell us the month, and we will write to you then."],
            ["We need more information", "Tell us what is missing, and we will send it."],
            ["We chose another option", "We will close your request and stop writing."],
          ]),
          finish("Still under review", "A time is open whenever your team is ready.", "Choose a time"),
          foot(WHY),
        ),
    },
  ],
  steps: [
    { alert: "New demo request" },
    { mail: "plan" },
    { clickWithin: 2, clicked: [{ days: 2 }], quiet: [{ mail: "roles" }] },
    { days: 3 },
    { mail: "summary" },
    { days: 5 },
    { mail: "close" },
  ],
  blanks: {
    Price: "$48 per user a month, billed yearly",
    "Setup time": "Three weeks, led by our team",
    Security: "Single sign-on and a full audit log",
    "Contract terms": "12 months, with a review at month six",
    Support: "A named contact, with same-day replies",
  },
};
