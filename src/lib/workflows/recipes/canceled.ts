import { act, foot, items, parts, say, sign } from "../../design/email/gallery/kit.ts";
import { card, cover, finish, half, mast, open } from "../../design/email/gallery/scenes.ts";
import { sitePhoto, tallPhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because your company was a customer.";
const HI = "Hi {{first_name|there}},";
const PHOTO = sitePhoto("people-looking-city");

/** For software companies: a customer who left, asked why, then written to only when there is something to say. */
export const CANCELED: Recipe = {
  key: "canceled-return",
  name: "Canceled customer return",
  who: "Software companies",
  line: "The reason for leaving, what has changed since and a simple way back",
  linked: "saas.churn-survey",
  starts: [
    { kind: "event", name: "subscription.canceled" },
    { kind: "list", name: "Canceled customers" },
  ],
  clients: true,
  again: 180,
  stops: ["booked", "paid"],
  style: "folio",
  photo: PHOTO,
  emails: [
    {
      key: "reason",
      subject: "Your cancellation is complete",
      preheader: "What happens to your data, and one small request.",
      to: "form",
      make: () =>
        parts(
          mast("Cancellation"),
          open("Thank you", "for your time with us", { lead: `${HI} your cancellation is complete, and I'm grateful for the time you gave us. If you have two minutes, tell me what we could have done better. It won't start a sales call.` }),
          card({ bar: "Your account", status: "Cancellation complete", big: "Nothing else to do", sub: "[Data after canceling]", go: "Share the reason" }),
          sign("", "[Your name]", "[Your role]"),
          foot(WHY),
        ),
    },
    {
      key: "changes",
      subject: "What has changed since you left",
      preheader: "Three improvements, in case any of them was the reason.",
      make: () =>
        parts(
          cover("Changes since you left", { tag: "One month later", lead: "Three things we've improved this month.", photo: PHOTO }),
          say(`${HI} if one of these was part of the reason you left, we thought you'd want to know it has changed.`),
          card({
            bar: "New this month",
            rows: [
              ["Product", "[Product improvement]"],
              ["Support", "[Support improvement]"],
              ["Plans", "[Plan improvement]"],
            ],
          }),
          act("See the changes on a short call", "If you're happy where you are, there's nothing you need to do."),
          foot(WHY),
        ),
    },
    {
      key: "return",
      subject: "A simple way back, if you ever need one",
      preheader: "Your old setup, your team and a clear price.",
      make: () =>
        parts(
          half("Your account, ready again", tallPhoto("bright-quiet-room"), { tag: "Your former account", lead: "Your setup, your team and a clear price." }),
          say(`${HI} if what you chose instead isn't working out, or your plans have changed, coming back is simple, and you won't have to start over.`),
          items("Included when you return", [
            ["swap", "Your setup", "Restored, where we still hold the data"],
            ["users", "Your team", "Invited again, with the same access"],
            ["coins", "Your price", "[Return offer]"],
          ]),
          finish("A 20-minute conversation", "We'd start with what went wrong last time, before any plan or price.", "Choose a time"),
          foot(WHY),
        ),
    },
  ],
  steps: [{ alert: "A customer canceled" }, { mail: "reason" }, { days: 30 }, { mail: "changes" }, { days: 60 }, { mail: "return" }],
  blanks: {
    "Your name": "Dana Reed",
    "Your role": "Head of Customer Success",
    "Data after canceling": "We keep your data for 90 days. You can export it or ask us to delete it at any time.",
    "Product improvement": "Reports now load in under two seconds",
    "Support improvement": "Live chat on every plan",
    "Plan improvement": "A smaller plan for teams under ten people",
    "Return offer": "The price you had before, for 12 months",
  },
};
