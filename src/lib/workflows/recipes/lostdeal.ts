import { act, checks, foot, note, parts, say } from "../../design/email/gallery/kit.ts";
import { card, cover, half, mast, open, pull } from "../../design/email/gallery/scenes.ts";
import { sitePhoto, tallPhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because you considered working with us.";
const HI = "Hello {{first_name|there}},";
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
      preheader: "One short interview, and no attempt to change your mind.",
      to: "form",
      make: () =>
        parts(
          mast("Your decision"),
          open("Thank you", "for the time you gave us", { lead: `${HI} we respect your decision, and there is no attempt here to change your mind.` }),
          pull("Your honest view of the process would help us improve it."),
          note("Where your answers go", "Only to [Interview reader]. Nobody will call to argue."),
          act("Share your view", "It takes about three minutes."),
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
          say(`${HI} about two months in is a good time to see whether a new supplier delivers what was promised.`),
          checks("Points to check", ["The result you were promised, in numbers", "Costs that were not in the quote", "How quickly problems are answered", "Whether your team uses it without help"]),
          act("Compare notes with us"),
          foot(WHY),
        ),
    },
    {
      key: "again",
      subject: "Your options before the next renewal",
      preheader: "What has changed here, and a comparison without pressure.",
      make: () =>
        parts(
          half("A second look, if it helps", tallPhoto("people-looking-city"), { tag: "Four months on", lead: "What has changed here, without pressure." }),
          say(`${HI} most agreements have a date when they can be changed. If yours is coming up, this is what is different on our side.`),
          card({
            bar: "New since we spoke",
            rows: [
              ["What we offer", "[New offer]"],
              ["Price", "[New price terms]"],
              ["Moving over", "[Switching help]"],
            ],
            go: "Schedule a comparison call",
          }),
          say("This is our last email about it."),
          foot(WHY),
        ),
    },
  ],
  steps: [{ days: 2 }, { mail: "thanks" }, { days: 58 }, { mail: "useful" }, { days: 60 }, { alert: "A lost deal is four months old: a good day for a personal call" }, { mail: "again" }],
  blanks: {
    "Interview reader": "Dana Reed, who leads the sales team",
    "New offer": "A version for teams under 20 people",
    "New price terms": "Monthly billing, with no minimum",
    "Switching help": "We move your data in one week",
  },
};
