import { act, band, checks, details, foot, framed, items, parts, say, steps, title, top } from "../../design/email/gallery/kit.ts";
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
          top("Our conversation"),
          title("Good to meet you", `${HI} thank you for stopping by. You will have a full inbox after the event, so this is short.`),
          framed(PHOTO, "wide"),
          details("For your notes", [
            ["Event", "[Event name]"],
            ["Your contact", "[Stand contact]"],
            ["What we do", "[One-line description]"],
          ]),
          act("Choose a time to continue", "Reply with anything we promised to send."),
          foot(WHY),
        ),
    },
    {
      key: "buyers",
      subject: "The demo we discussed, in more detail",
      preheader: "A full session, with the people who could not travel.",
      make: () =>
        parts(
          band("A full demo for your team", { left: true, lead: "A stand is a noisy place to choose a supplier." }),
          say(`${HI} you mentioned plans for this quarter, so we would suggest a proper session with your colleagues.`),
          steps(null, [
            ["Your situation", "Ten minutes on what you use today."],
            ["The demo", "Only the parts that matter for your case."],
            ["Price and dates", "A written quote on the same day."],
          ]),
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
          top("Checklist"),
          title("Points to compare", `${HI} you are still early, so there is no need for a demo yet. This list is useful with any supplier, including our competitors.`),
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
          top("After the event"),
          title("The next step is yours", `${HI} this is our last email about the event. If the subject comes back later, any of these will reach us.`),
          items("Ways to continue", [
            ["calendar", "A short call", "15 minutes, with no slides"],
            ["chat", "A reply", "One question is enough"],
            ["users", "An introduction", "The colleague who should have been there"],
          ]),
          act("Choose a time"),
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
