import { act, foot, items, parts, say } from "../../design/email/gallery/kit.ts";
import { card, compare, half, mast, open, stages } from "../../design/email/gallery/scenes.ts";
import { sitePhoto, tallPhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because of a payment on your account.";
const HI = "Hi {{first_name|there}},";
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
  address: { name: "Billing", hint: "Where your customers update their payment method.", example: "https://app.yourcompany.com/billing" },
  stops: ["paid"],
  style: "vector",
  photo: PHOTO,
  emails: [
    {
      key: "notice",
      subject: "Your payment didn't go through",
      preheader: "Your team can keep working. Updating the card takes a minute.",
      to: "product",
      make: () =>
        parts(
          mast("Billing"),
          open("A payment", "to update", { lead: `${HI} the last payment for your account was declined. It happens, and nothing has changed for your team. You can fix it in about a minute.` }),
          card({
            bar: "Billing",
            status: "Payment declined",
            big: "Your account is active",
            sub: "Everyone keeps full access for now.",
            rows: [
              ["Next attempt", "[Next payment attempt]"],
              ["Contact", "[Billing contact]"],
            ],
            go: "Update payment method",
          }),
          foot(WHY),
        ),
    },
    {
      key: "reasons",
      subject: "Three usual reasons for a declined payment",
      preheader: "Most take a few minutes to fix. We can help with any of them.",
      make: () =>
        parts(
          half("The usual reasons", tallPhoto("printed-charts-phones"), { tag: "Open payment", lead: "Often something small, and quick to fix." }),
          say(`${HI} the payment is still open, so here are the usual causes, with the quickest fix for each.`),
          items("Reasons and answers", [
            ["calendar", "An expired card", "Add the new card in your billing settings"],
            ["shield", "A bank security check", "Approve the charge with your bank, then try again"],
            ["users", "A card holder who left", "Add a company card, or ask us for an invoice"],
          ]),
          act("Speak with our billing team", "If a bank transfer is easier, we can send an invoice instead."),
          foot(WHY),
        ),
    },
    {
      key: "final",
      subject: "Your open payment, and your access after this week",
      preheader: "What changes without a payment, and how to keep everything on.",
      to: "product",
      make: () =>
        parts(
          mast("Your account"),
          stages(["Payment declined", "New attempts", "Last reminder", "Access change"], 2),
          open("Your access", "after this week", { lead: `${HI} we've tried the payment again and it's still open. We'd like your team to keep working, so here is exactly what happens next.` }),
          compare("With a payment", "Without one", [
            ["Access", "No change", "[Access after the notice]"],
            ["Your data", "No change", "[Data after the notice]"],
          ]),
          act("Update payment method", "If you've already paid, or you're stuck on something, reply and we'll look at it with you."),
          foot(WHY),
        ),
    },
  ],
  steps: [{ mail: "notice" }, { days: 3 }, { mail: "reasons" }, { days: 4 }, { alert: "Payment still open after a week: a personal note helps" }, { mail: "final" }],
  blanks: {
    "Next payment attempt": "In three days, on the same card",
    "Billing contact": "billing@acme.com",
    "Access after the notice": "Paused seven days from today",
    "Data after the notice": "Kept safely for 90 days",
  },
};
