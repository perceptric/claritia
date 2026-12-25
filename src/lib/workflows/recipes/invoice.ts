import { act, foot, items, note, parts, say, sign } from "../../design/email/gallery/kit.ts";
import { card, compare, half, mast, open, stages, timeline } from "../../design/email/gallery/scenes.ts";
import { sitePhoto, tallPhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because of an open invoice.";
const HI = "Hi {{first_name|there}},";
const PHOTO = sitePhoto("tidy-desk-laptop");

/** For any B2B team: an invoice past its date. It helps first, asks second and ends the moment Stripe reports a payment. */
export const INVOICE: Recipe = {
  key: "overdue-invoice",
  name: "Overdue invoice",
  who: "Any B2B team",
  line: "A kind reminder, help with the paperwork, a payment plan and a clear last notice",
  starts: [
    { kind: "list", name: "Overdue invoices" },
    { kind: "event", name: "invoice.overdue" },
  ],
  clients: true,
  again: 25,
  address: { name: "Payment", hint: "Where your customers see and pay their invoices.", example: "https://yourcompany.com/billing" },
  stops: ["paid"],
  style: "vault",
  photo: PHOTO,
  emails: [
    {
      key: "reminder",
      subject: "A reminder: your invoice is past its due date",
      preheader: "If it's already on its way, thank you, and please ignore this.",
      to: "product",
      make: () =>
        parts(
          mast("Accounts"),
          open("An invoice", "still open", { lead: `${HI} one of your invoices has passed its due date. These things slip through in every company. If the payment is already on its way, thank you, and please ignore this.` }),
          card({
            bar: "Ways to pay",
            status: "Open",
            rows: [
              ["Card", "On the payment page"],
              ["Bank transfer", "[Bank details]"],
              ["Contact", "[Accounts contact]"],
            ],
            go: "Open the invoice",
          }),
          foot(WHY),
        ),
    },
    {
      key: "paperwork",
      subject: "Anything missing from your invoice",
      preheader: "A purchase order, another address or a copy for a colleague.",
      make: () =>
        parts(
          half("What usually holds it up", tallPhoto("printed-reports-charts"), { tag: "Open invoice", lead: "Often a missing detail, and quick for us to fix." }),
          say(`${HI} your invoice is still open, and in our experience that's rarely about the money. If one of these is the reason, tell us and we'll send you a corrected copy.`),
          items("Easy to put right", [
            ["page", "A purchase order number", "Reply with it, and we'll add it to the invoice"],
            ["users", "The wrong person or address", "Tell us who should have received it"],
            ["flag", "Something that isn't right", "We'll look into it before you pay anything"],
          ]),
          act("Speak with our accounts team", "Ten minutes is usually enough."),
          foot(WHY),
        ),
    },
    {
      key: "plan",
      subject: "Paying your invoice in parts",
      preheader: "If the timing is hard, we'd rather agree on a plan than guess.",
      make: () =>
        parts(
          mast("Accounts"),
          open("A payment plan,", "if it would help", { lead: `${HI} every company has a tight month. If this is yours, tell us. It's much easier for both of us than silence, and it changes nothing about how we work with you.` }),
          timeline("One way to do it", [
            ["Today", "A short call", "You tell us what's realistic"],
            ["Same day", "The plan, in writing", "[Payment plan]"],
            ["After that", "Business as usual", "Your service carries on as long as the plan is kept"],
          ]),
          act("Agree on a plan", "If you'd rather pay all of it now, the payment page is still open."),
          sign("", "[Your name]", "[Your role]"),
          foot(WHY),
        ),
    },
    {
      key: "last",
      subject: "Your open invoice: what happens next",
      preheader: "One date, two outcomes and the quickest way to settle it.",
      to: "product",
      make: () =>
        parts(
          mast("Accounts"),
          stages(["Due date", "Reminder", "Help offered", "Last notice"], 3),
          open("What happens", "after this week", { lead: `${HI} your invoice is now several weeks past its date. We'd like to keep working together, so here's exactly what comes next.` }),
          compare("Once it's paid", "If it stays open", [
            ["Our work", "Carries on as before", "[Service after the notice]"],
            ["The invoice", "Closed", "[Invoice after the notice]"],
          ]),
          act("Settle the invoice"),
          note("Something we should know", "If there's a reason we haven't heard, reply and tell us. A person reads it, and we'll pause this while we sort it out."),
          foot(WHY),
        ),
    },
  ],
  steps: [
    { mail: "reminder" },
    { days: 7 },
    { mail: "paperwork" },
    { days: 7 },
    { alert: "An invoice is two weeks overdue: a phone call helps" },
    { mail: "plan" },
    { days: 7 },
    { mail: "last" },
  ],
  blanks: {
    "Bank details": "At the foot of your invoice",
    "Accounts contact": "Dana Reed, accounts@acme.com",
    "Payment plan": "Three equal parts, 30 days apart",
    "Your name": "Dana Reed",
    "Your role": "Finance Manager",
    "Service after the notice": "Paused seven days from today",
    "Invoice after the notice": "Passed to our collections partner after 30 days",
  },
};
