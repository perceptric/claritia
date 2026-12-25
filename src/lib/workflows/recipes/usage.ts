import { act, foot, items, note, parts, say, sign, steps } from "../../design/email/gallery/kit.ts";
import { cover, half, mast, open, pull } from "../../design/email/gallery/scenes.ts";
import { sitePhoto, tallPhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because your company is a customer.";
const HI = "Hi {{first_name|there}},";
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
      preheader: "Three common reasons, and how we can help with each.",
      make: () =>
        parts(
          half("A check on your setup", tallPhoto("woman-laptop-cup"), { tag: "Your account", lead: "30 minutes together, with your own account on screen.", go: "Schedule a reset call" }),
          say(`${HI} your team has used the product less this month, which can be perfectly normal. If something is getting in the way, I'd like to help you clear it.`),
          items("Common reasons", [
            ["users", "A change in the team", "We'll train whoever took over the work"],
            ["swap", "A new process", "We'll adjust the setup to match it"],
            ["clock", "Too many steps", "We'll show you a shorter way"],
          ]),
          sign("", "[Your name]", "[Your role]"),
          foot(WHY),
        ),
    },
    {
      key: "feedback",
      subject: "Two questions about the product",
      preheader: "What works for you, and what you'd change.",
      to: "form",
      make: () =>
        parts(
          mast("Feedback"),
          open("Your view", "of the product", { lead: `${HI} you use this in real work, so you see things we can't. Two short questions, and the answers go straight to the product team.` }),
          pull("The most useful thing you can tell us is what you'd change."),
          note("What happens next", "[Feedback contact] replies within two business days, even when the honest answer is that we can't change it."),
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
          cover("A reset in one session", { tag: "Your account", lead: "Nothing new to buy, and no long project.", photo: sitePhoto("people-working-laptops") }),
          say(`${HI} if your account no longer matches the way you work, there's no need to fix all of it. One process that runs well is a good place to begin again. Here's how we'd do it with you.`),
          steps(null, [
            ["Choose one process", "The one your team repeats most, so the time saved shows quickly."],
            ["Clear out the old", "Views, fields and people who've since left."],
            ["Name one owner", "They keep it tidy, and we'll check in with them after two weeks."],
          ]),
          act("Schedule a reset call"),
          foot(WHY),
        ),
    },
  ],
  steps: [{ alert: "Customer usage has fallen: a personal call helps most" }, { mail: "help" }, { days: 5 }, { mail: "feedback" }, { days: 7 }, { mail: "reset" }],
  blanks: { "Your name": "Sam Ortiz", "Your role": "Customer Success Manager", "Feedback contact": "Dana Reed, Head of Product," },
};
