import { act, band, close, foot, framed, items, note, parts, say, title, top } from "../../design/email/gallery/kit.ts";
import { sitePhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because your company was a customer.";
const HI = "Hello {{first_name|there}},";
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
      subject: "Your cancellation, and one request",
      preheader: "Your data stays safe. A short survey would help us improve.",
      to: "form",
      make: () =>
        parts(
          top("Cancellation"),
          title("Thank you for your time with us", `${HI} your cancellation is complete, and there is nothing else to do. If you have two minutes, please tell us the reason.`),
          note("Your data", "[Data after canceling]"),
          act("Share the reason", "It will not start a sales conversation."),
          foot(WHY),
        ),
    },
    {
      key: "changes",
      subject: "What has changed since you left",
      preheader: "Three improvements, and nothing else in this email.",
      make: () =>
        parts(
          band("Changes since you left", { left: true, lead: "Built from the reasons customers gave us." }),
          say(`${HI} a month has passed, and we would like to show you what we did with the feedback.`),
          framed(PHOTO, "wide"),
          items("New this month", [
            ["target", "Product", "[Product improvement]"],
            ["clock", "Support", "[Support improvement]"],
            ["coins", "Plans", "[Plan improvement]"],
          ]),
          act("See the changes on a short call"),
          foot(WHY),
        ),
    },
    {
      key: "return",
      subject: "A simple way back, if you need one",
      preheader: "Your old setup, a clear price and no new contract to study.",
      make: () =>
        parts(
          top("Your former account"),
          title("Your account, ready again", `${HI} plans change, and sometimes a replacement does not work out. If that is the case, returning is simple.`),
          items("Included when you return", [
            ["swap", "Your setup", "Restored where we still hold the data"],
            ["users", "Your team", "Invited again, with the same access"],
            ["coins", "Your price", "[Return offer]"],
          ]),
          close("A 20-minute conversation", "We look at what went wrong before we discuss a plan.", "Choose a time"),
          foot(WHY),
        ),
    },
  ],
  steps: [{ alert: "A customer canceled" }, { mail: "reason" }, { days: 30 }, { mail: "changes" }, { days: 60 }, { mail: "return" }],
  blanks: {
    "Data after canceling": "We keep it for 90 days. You can export it or ask us to delete it at any time.",
    "Product improvement": "Reports now load in under two seconds",
    "Support improvement": "Live chat on every plan",
    "Plan improvement": "A smaller plan for teams under ten people",
    "Return offer": "The price you had before, for 12 months",
  },
};
