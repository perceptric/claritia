import { act, foot, items, note, parts, say, steps } from "../../design/email/gallery/kit.ts";
import { cover, half, mast, open, pull } from "../../design/email/gallery/scenes.ts";
import { sitePhoto, tallPhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because your company is a customer.";
const HI = "Hello {{first_name|there}},";
const PHOTO = sitePhoto("woman-laptop-cup");

/** For software companies: a customer whose team uses the product less, before the renewal date makes it urgent. */
export const USAGE: Recipe = {
  key: "usage-recovery",
  name: "Falling usage recovery",
  who: "Software companies",
  line: "An early alert, practical help, short feedback and a reset call",
  linked: "saas.quick-product-feedback",
  starts: [
    { kind: "event", name: "usage.dropped" },
    { kind: "list", name: "Falling usage" },
  ],
  clients: true,
  again: 90,
  stops: ["booked"],
  style: "signal",
  photo: PHOTO,
  emails: [
    {
      key: "help",
      subject: "Help for your team, if work has changed",
      preheader: "Three common reasons, and what we can do about each.",
      make: () =>
        parts(
          half("A check on your setup", tallPhoto("woman-laptop-cup"), { tag: "Your account", lead: "30 minutes, with your own account on screen.", go: "Schedule a reset call" }),
          say(`${HI} your team has been in the product less often this month. That can be perfectly normal, and it can also mean something is in the way.`),
          items("Common reasons", [
            ["users", "A change in the team", "We train whoever took over the work"],
            ["swap", "A new process", "We adjust the setup to match it"],
            ["clock", "Too many steps", "We show the shorter way, or build one"],
          ]),
          foot(WHY),
        ),
    },
    {
      key: "feedback",
      subject: "Your feedback on the product",
      preheader: "Two questions. A person on our team reads every answer.",
      to: "form",
      make: () =>
        parts(
          mast("Feedback"),
          open("Two short", "questions", { lead: `${HI} the answers go straight to the product team.` }),
          pull("The most useful thing you can send us is what you would change."),
          note("What happens next", "[Feedback contact] replies within two business days, including when the answer is that we cannot change it."),
          act("Share your feedback"),
          foot(WHY),
        ),
    },
    {
      key: "reset",
      subject: "A fresh start with your account",
      preheader: "One process, one owner and one date.",
      make: () =>
        parts(
          cover("A reset in one session", { tag: "Your account", lead: "No new purchase and no long project.", photo: sitePhoto("people-working-laptops") }),
          say(`${HI} accounts that go quiet usually come back through one process that works well. This is how we rebuild it.`),
          steps(null, [
            ["Choose one process", "The one your team repeats most often."],
            ["Remove what is unused", "Old views, fields and people who have left."],
            ["Name one owner", "They keep it tidy, and we check in after two weeks."],
          ]),
          act("Schedule a reset call"),
          foot(WHY),
        ),
    },
  ],
  steps: [{ alert: "Customer usage has fallen: a personal call helps most" }, { mail: "help" }, { days: 5 }, { mail: "feedback" }, { days: 7 }, { mail: "reset" }],
  blanks: { "Feedback contact": "Dana Reed, Head of Product," },
};
