import { act, checks, foot, items, parts, say } from "../../design/email/gallery/kit.ts";
import { beside, card, cover, finish, half, mast, open, timeline } from "../../design/email/gallery/scenes.ts";
import { tallPhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because we met at an event.";
const HI = "Hello {{first_name|there}},";
const PHOTO = "lecture-room" as const;

/** For any B2B team: the people met at a stand, answered by how soon they plan to buy. */
export const TRADESHOW: Recipe = {
  key: "trade-show-leads",
  name: "Trade show leads",
  who: "Any B2B team",
  line: "A same-day note, then a demo for buyers and a guide for everyone else",
  form: "events.trade-show-lead-capture",
  stops: ["booked"],
  style: "citron",
  photo: PHOTO,
  emails: [
    {
      key: "met",
      subject: "Good to meet you at our stand",
      preheader: "Who you met, and what we promised to send.",
      make: () =>
        parts(
          cover("Good to meet you", { tag: "Our conversation", lead: "Thank you for stopping by our stand.", go: "Choose a time to continue", photo: PHOTO }),
          say(`${HI} you will have a full inbox after the event, so this is short. Reply with anything we promised to send.`),
          card({
            bar: "For your notes",
            rows: [
              ["Event", "[Event name]"],
              ["Your contact", "[Stand contact]"],
              ["What we do", "[One-line description]"],
            ],
          }),
          foot(WHY),
        ),
    },
    {
      key: "buyers",
      subject: "The demo we discussed, in more detail",
      preheader: "A full session, with the people who could not travel.",
      make: () =>
        parts(
          mast("Your demo"),
          open("A full demo", "for your team", { lead: `${HI} you mentioned plans for this quarter, so we would suggest a proper session with your colleagues.` }),
          timeline("One session", [
            ["First", "Your situation", "Ten minutes on what you use today"],
            ["Then", "The demo", "Only the parts that matter for your case"],
            ["Same day", "Price and dates", "A written quote, ready to share"],
          ]),
          beside(tallPhoto("presenter-talking-group"), "Colleagues who stayed home", "A stand is a noisy place to choose a supplier. This time, everyone can ask."),
          act("Reserve a demo"),
          foot(WHY),
        ),
    },
    {
      key: "early",
      subject: "A short checklist for choosing a supplier",
      preheader: "Six points for later, when the project becomes real.",
      make: () =>
        parts(
          half("Points to compare", tallPhoto("handwritten-notes-beside"), { tag: "Checklist", lead: "Useful with any supplier, including our competitors." }),
          say(`${HI} you are still early, so there is no need for a demo yet. Keep this for when the project becomes real.`),
          checks("Before you choose", ["The full cost for the first year", "The time your own team must spend", "Two customers you can call", "What happens to your data if you leave", "Who answers when something fails", "The contract length, and how it ends"]),
          act("Ask us any of these"),
          foot(WHY),
        ),
    },
    {
      key: "last",
      subject: "After the event: one last note",
      preheader: "Three ways to continue, including not at all.",
      make: () =>
        parts(
          mast("After the event"),
          open("The next step", "is yours", { lead: `${HI} this is our last email about the event. If the subject comes back later, any of these will reach us.` }),
          items("Ways to continue", [
            ["calendar", "A short call", "15 minutes, with no slides"],
            ["chat", "A reply", "One question is enough"],
            ["users", "An introduction", "The colleague who should have been there"],
          ]),
          finish("Whenever it suits", "The calendar stays open after this email.", "Choose a time"),
          foot(WHY),
        ),
    },
  ],
  steps: [
    { alert: "New lead from the event" },
    { mail: "met" },
    { days: 3 },
    { when: [{ field: "answer.q.how_soon_could_they_buy", op: "one_of", value: ["This quarter"] }], yes: [{ mail: "buyers" }], no: [{ mail: "early" }] },
    { days: 7 },
    { mail: "last" },
  ],
  blanks: {
    "Event name": "Industry Expo, Hall 4",
    "Stand contact": "Sam Ortiz, sam@yourcompany.com",
    "One-line description": "Order tracking for food suppliers",
  },
};
