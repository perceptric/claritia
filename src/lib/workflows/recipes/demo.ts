import { act, foot, items, parts, say, steps } from "../../design/email/gallery/kit.ts";
import { beside, card, cover, finish, half, mast, open, tiles } from "../../design/email/gallery/scenes.ts";
import { tallPhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because you requested a demo.";
const HI = "Hi {{first_name|there}},";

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
      subject: "Your demo, planned around your team",
      preheader: "45 minutes, built on the criteria you ranked.",
      make: () =>
        parts(
          cover("One demo for your whole team", { tag: "Demo request", lead: "45 minutes, planned around the criteria you ranked.", go: "Choose a time", photo: "team-laughing" }),
          say(`${HI} thank you for telling us who will be deciding, and what matters most to them. We planned one session around that, so one meeting can be enough.`),
          items("Session plan", [
            ["target", "Workflow fit", "Your own process, start to finish", "20 min"],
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
          open("An agenda", "for every role", { lead: `${HI} the people around a decision like this rarely ask the same question. Here is the part we set aside for each of them.` }),
          tiles("Prepared for your team", [
            ["flag", "Executive", "Time to value and a first-quarter plan"],
            ["coins", "Finance", "The full cost, with setup and support"],
            ["shield", "IT and security", "Sign-in, access levels and data handling"],
            ["users", "Team lead", "A normal working day in the product"],
          ]),
          beside(tallPhoto("team-talking-around"), "Agendas by email", "Reply with a name for any of these roles, and we'll send that person their part, so you don't have to pass it on."),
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
          half("One page to forward", tallPhoto("printed-reports-charts"), { tag: "Summary", lead: "What finance and IT usually ask for first." }),
          say(`${HI} if finance or IT would like the facts before a meeting, forward this page as it is. They're welcome in the session too.`),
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
      subject: "Your demo, whenever the time is right",
      preheader: "A one-number reply is enough, and any of the three is fine.",
      make: () =>
        parts(
          mast("Your demo"),
          open("Your demo,", "at the right time", { lead: `${HI} we haven't found a time yet, and with this many calendars that's no surprise. Reply with a number, and we'll do the rest.` }),
          steps("Three easy replies", [
            ["The timing has changed", "Tell us the month, and we'll write to you then."],
            ["Something is missing", "Tell us what your team still needs, and we'll send it."],
            ["We chose another option", "Thank you for considering us. We'll close the request, and you won't hear from us about it again."],
          ]),
          finish("Room in the calendar", "If your team is ready now, choose any time that suits them.", "Choose a time"),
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
