import { act, checks, foot, items, parts, say } from "../../design/email/gallery/kit.ts";
import { beside, card, cover, finish, half, mast, open, timeline } from "../../design/email/gallery/scenes.ts";
import { tallPhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because we met at an event.";
const HI = "Hi {{first_name|there}},";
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
      preheader: "Who you met, and an easy way to pick up where we left off.",
      make: () =>
        parts(
          cover("Good to meet you", { tag: "Our conversation", lead: "Thank you for stopping by our stand and taking the time to talk.", go: "Choose a time to continue", photo: PHOTO }),
          say(`${HI} you'll have a full inbox after the event, so this is short. If we promised to send you something, reply and tell us, and it's on its way.`),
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
      preheader: "Your own case, and the colleagues who couldn't travel.",
      make: () =>
        parts(
          mast("Your demo"),
          open("A full demo", "for your team", { lead: `${HI} you mentioned plans for this quarter. A full session with your colleagues would answer everyone's questions at once, so you can decide in good time.` }),
          timeline("One session", [
            ["First", "Your situation", "Ten minutes on what you use today"],
            ["Then", "The demo", "Only the parts that matter to you"],
            ["Same day", "Price and dates", "A written quote, ready to share"],
          ]),
          beside(tallPhoto("presenter-talking-group"), "Colleagues who stayed home", "A stand is a noisy place to choose a supplier. Here, everyone can hear and everyone can ask."),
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
          say(`${HI} you're still early, so you don't need a demo from us yet. We thought this would be more useful: the questions we'd ask any supplier, us included.`),
          checks("Before you choose", ["The full cost for the first year", "The time your own team will need to give", "Two customers you can call", "What happens to your data if you leave", "Who answers when something fails", "The contract length, and how it ends"]),
          act("Ask us any of these"),
          foot(WHY),
        ),
    },
    {
      key: "last",
      subject: "After the event: one last note",
      preheader: "Our last email about the event, and three ways to reach us.",
      make: () =>
        parts(
          mast("After the event"),
          open("The next step", "is yours", { lead: `${HI} this is our last email about the event. If the subject comes back in a month or a year, any of these will reach us.` }),
          items("Ways to continue", [
            ["calendar", "A short call", "15 minutes, with no slides"],
            ["chat", "A reply", "One question is enough"],
            ["users", "An introduction", "The colleague this matters to most"],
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
    "Stand contact": "Sam Ortiz, sam@acme.com",
    "One-line description": "Order tracking for food suppliers",
  },
};
