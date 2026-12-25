import { act, band, checks, foot, framed, items, note, parts, say, title, top } from "../../design/email/gallery/kit.ts";
import { sitePhoto } from "./photos.ts";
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
          top("Your decision"),
          title("Thank you for the time you gave us", `${HI} we respect your decision. If you can spare three minutes, your honest view of the process would help us improve it.`),
          note("Where your answers go", "Only to [Interview reader]. Nobody will call to argue."),
          act("Share your view"),
          foot(WHY),
        ),
    },
    {
      key: "useful",
      subject: "A checklist for your first two months",
      preheader: "Useful with the supplier you chose, and free to keep.",
      make: () =>
        parts(
          band("A two-month check", { left: true, lead: "It works with any supplier, including the one you chose." }),
          say(`${HI} about two months in is a good time to see whether a new supplier delivers what was promised.`),
          framed(PHOTO, "wide"),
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
          top("Four months on"),
          title("A second look, if it helps", `${HI} most agreements have a date when they can be changed. If yours is coming up, this is what is different on our side.`),
          items("New since we spoke", [
            ["target", "What we offer", "[New offer]"],
            ["coins", "Price", "[New price terms]"],
            ["swap", "Moving over", "[Switching help]"],
          ]),
          act("Schedule a comparison call", "This is our last email about it."),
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
