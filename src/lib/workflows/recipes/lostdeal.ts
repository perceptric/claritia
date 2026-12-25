import { act, checks, foot, note, parts, say, sign } from "../../design/email/gallery/kit.ts";
import { card, cover, half, mast, open, pull } from "../../design/email/gallery/scenes.ts";
import { sitePhoto, tallPhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because you considered working with us.";
const HI = "Hi {{first_name|there}},";
const PHOTO = sitePhoto("bright-quiet-room");

/** For any B2B team: a deal that went elsewhere. Asked why once, then left alone until it is useful to write. */
export const LOST_DEAL: Recipe = {
  key: "lost-deal",
  name: "Lost deal return",
  who: "Any B2B team",
  line: "A thank-you with a short interview, then useful notes at 60 and 120 days",
  linked: "saas.win-and-loss-interview",
  starts: [
    { kind: "list", name: "Lost deals" },
    { kind: "event", name: "deal.lost" },
  ],
  clients: true,
  again: 180,
  stops: ["booked"],
  style: "slate",
  photo: PHOTO,
  emails: [
    {
      key: "thanks",
      subject: "Thank you for considering us",
      preheader: "No attempt to change your mind. Only a few questions, if you're willing.",
      to: "form",
      make: () =>
        parts(
          mast("Your decision"),
          open("Thank you", "for your time", { lead: `${HI} I'm grateful for the time you gave us. I respect your decision, and I won't try to change it.` }),
          pull("Your honest view would help us do better for the next team."),
          note("Where your answers go", "Only to [Interview reader]. We use them to improve, and you won't get a sales call."),
          act("Share your view", "About three minutes. Skip any question you like."),
          sign("", "[Your name]", "[Your role]"),
          foot(WHY),
        ),
    },
    {
      key: "useful",
      subject: "A checklist for your first two months",
      preheader: "Useful with the supplier you chose, and free to keep.",
      make: () =>
        parts(
          cover("A two-month check", { tag: "Checklist", lead: "It works with any supplier, including the one you chose.", photo: PHOTO }),
          say(`${HI} the first two months usually show whether a new supplier delivers what was promised. We hope yours does. This list makes it easy to check.`),
          checks("Points to check", ["The result you were promised, in numbers", "Costs that weren't in the quote", "How quickly problems are answered", "Whether your team uses it without help"]),
          act("Compare notes with us", "Only if it helps. The list works without us."),
          foot(WHY),
        ),
    },
    {
      key: "again",
      subject: "Your options before the next renewal",
      preheader: "What's new here, in case the timing is right.",
      make: () =>
        parts(
          half("A second look, if it helps", tallPhoto("people-looking-city"), { tag: "Four months on", lead: "What's new here, in case the timing is right." }),
          say(`${HI} if you're happy where you are, stay there. If your agreement is coming up for renewal and you'd like something to compare it with, here's what has changed on our side.`),
          card({
            bar: "New since we spoke",
            rows: [
              ["What we offer", "[New offer]"],
              ["Price", "[New price terms]"],
              ["Moving over", "[Switching help]"],
            ],
            go: "Schedule a comparison call",
          }),
          say("This is our last email about it. Thank you again for considering us."),
          foot(WHY),
        ),
    },
  ],
  steps: [{ days: 2 }, { mail: "thanks" }, { days: 58 }, { mail: "useful" }, { days: 60 }, { alert: "A lost deal is four months old: a good day for a personal call" }, { mail: "again" }],
  blanks: {
    "Your name": "Sam Ortiz",
    "Your role": "Account Executive",
    "Interview reader": "Dana Reed, who leads the sales team",
    "New offer": "A version for teams under 20 people",
    "New price terms": "Monthly billing, with no minimum",
    "Switching help": "We move your data in one week",
  },
};
