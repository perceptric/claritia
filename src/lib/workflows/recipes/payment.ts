import { act, band, details, foot, framed, items, parts, say, title, top } from "../../design/email/gallery/kit.ts";
import { sitePhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because of a payment on your account.";
const HI = "Hello {{first_name|there}},";
const PHOTO = sitePhoto("printed-charts-phones");

/** For software companies: a card that was declined. It ends the moment Stripe reports a payment. */
export const PAYMENT: Recipe = {
  key: "failed-payment",
  name: "Failed payment recovery",
  who: "Software companies",
  line: "Three polite notices in a week, ending when the payment goes through",
  starts: [
    { kind: "event", name: "payment.failed" },
    { kind: "list", name: "Failed payments" },
  ],
  clients: true,
  again: 20,
  productHint: "Where your customers update their payment method.",
  stops: ["paid"],
  style: "vector",
  photo: PHOTO,
  emails: [
    {
      key: "notice",
      subject: "Your payment did not go through",
      preheader: "Your account is still active. Updating the card takes a minute.",
      to: "product",
      make: () =>
        parts(
          top("Billing"),
          title("A payment to update", `${HI} the last payment for your account was declined. Nothing has changed in your account, and your team can keep working.`),
          framed(PHOTO, "wide"),
          details("Your account", [
            ["Access", "Active, with no changes"],
            ["Next attempt", "[Next payment attempt]"],
            ["Billing contact", "[Billing contact]"],
          ]),
          act("Update payment method"),
          foot(WHY),
        ),
    },
    {
      key: "reasons",
      subject: "Three usual reasons for a declined payment",
      preheader: "Most are settled in a few minutes, by you or your bank.",
      make: () =>
        parts(
          band("The usual reasons", { left: true, lead: "Most declined payments have nothing to do with the balance." }),
          say(`${HI} the payment is still open. One of these is the cause in most cases.`),
          items("Reasons and answers", [
            ["calendar", "An expired card", "Add the new date in your billing settings"],
            ["shield", "A bank security check", "Approve the charge with your bank, then try again"],
            ["users", "A card holder who left", "Add a company card, or ask us for an invoice"],
          ]),
          act("Speak with our billing team", "We can also send an invoice for a bank transfer."),
          foot(WHY),
        ),
    },
    {
      key: "final",
      subject: "Your account access and the open payment",
      preheader: "The date your access changes, and how to keep it.",
      to: "product",
      make: () =>
        parts(
          top("Final notice"),
          title("Your access after this week", `${HI} the payment is still open after several attempts. This is what happens next, so that nothing comes as a surprise.`),
          details("Without a payment", [
            ["Access", "[Access after the notice]"],
            ["Your data", "[Data after the notice]"],
          ]),
          act("Update payment method", "Reply to this email if you have already paid."),
          foot(WHY),
        ),
    },
  ],
  steps: [{ mail: "notice" }, { days: 3 }, { mail: "reasons" }, { days: 4 }, { alert: "Payment still open after a week: a personal note helps" }, { mail: "final" }],
  blanks: {
    "Next payment attempt": "In three days, on the same card",
    "Billing contact": "billing@yourcompany.com",
    "Access after the notice": "Paused seven days from today",
    "Data after the notice": "Kept safely for 90 days",
  },
};
