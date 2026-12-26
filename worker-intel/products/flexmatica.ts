// Flexmatica's sign-up emails (docs/transactional-build.md, "Our own products"): what its app sends as events and fields
// starts and steers them. `product.ts workflows` puts them in its workspace once, as drafts. From then on they're edited
// there, not here.

import { act, about, checks, foot, framed, items, parts, say, steps } from "../../src/lib/design/email/gallery/kit.ts";
import { cover, mast, open, tiles, timeline } from "../../src/lib/design/email/gallery/scenes.ts";
import type { Pic } from "../../src/lib/design/email/gallery/kit.ts";
import type { Product, Step } from "./types.ts";

const APP = "https://app.flexmatica.com";
const WHY = "You receive these emails because you have a Flexmatica account.";
const pic = (name: string, alt: string): Pic => ({ src: `https://flexmatica.com/site/mail/${name}.png`, alt });

const HOME = pic("home", "The Flexmatica home page with monthly revenue, open items and upcoming payments");
const CLIENT = pic("client", "The signature and payment steps on a client's phone");
const CLIENTS = pic("clients", "The client list with status and monthly amount");
const PAYMENTS = pic("payments", "The payments list with amounts and status");

const yes = (field: string, then: Step[], otherwise: Step[]): Step => ({ if: [{ field: `contact.f.${field}`, op: "is", value: "yes" }], yes: then, no: otherwise });
/** Only for someone whose field says "no": it's known, and it isn't done. */
const no = (field: string, then: Step[]): Step => ({ if: [{ field: `contact.f.${field}`, op: "is", value: "no" }], yes: then, no: [] });
const fewer = (field: string, than: number, then: Step[]): Step => ({ if: [{ field: `contact.f.${field}`, op: "lt", value: than }], yes: then, no: [] });

export const FLEXMATICA: Product = {
  folder: "Sign-up",
  // The names are the keys the app sends, with spaces: "Stripe connected" is stripe_connected.
  fields: [
    ["Agency", "text"],
    ["Account role", "text"],
    ["Setup finished", "text"],
    ["Stripe connected", "text"],
    ["Quote sent", "text"],
    ["Client paid", "text"],
    ["Availability set", "text"],
    ["Recently active", "text"],
    ["Clients added", "number"],
    ["Monthly clients", "number"],
  ],
  look: {
    font: "'Hanken Grotesk', ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif",
    fontUrl: "https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@400;500;600;700&display=swap",
    text: "#1b1d1c",
    muted: "#626663",
    background: "#ffffff",
    inputBg: "#f3f4f3",
    border: "#d6d8d6",
    accent: "#087a53",
    buttonBg: "#1b1d1c",
    buttonText: "#ffffff",
    buttonRadius: 6,
    buttonWeight: 600,
    radius: 10,
  },
  workflows: [
    {
      name: "New account alert",
      event: "account_created",
      steps: [{ alert: "New account" }],
    },
    {
      name: "Welcome and setup",
      event: "account_created",
      instant: true,
      steps: [
        {
          mail: "Your Flexmatica workspace is ready",
          preheader: "Agency details, Stripe and a first quote.",
          to: APP,
          make: () =>
            parts(
              cover("Your workspace is ready", { lead: "Proposals, contracts and monthly client billing, in one place.", go: "Open your workspace", photo: HOME }),
              steps("First steps", [
                ["Agency details", "The setup guide puts your logo, colors and services on every quote and contract."],
                ["Stripe connection", "Client payments go to your own Stripe account, and Stripe pays them out to your bank."],
                ["First quote", "Your client reads the proposal, signs the contract and pays on one page."],
              ]),
              say("Reply to this email with any question about your setup."),
            ),
        },
        { days: 1 },
        no("setup_finished", [
          {
            mail: "Your setup guide, saved where you left it",
            preheader: "Your answers are kept, on any computer.",
            to: APP,
            make: () =>
              parts(
                mast("Setup guide"),
                open("Your agency setup,", "saved where you left it", { lead: "Every answer is kept, so you continue from the same step on any computer.", go: "Continue setup" }),
                items("Setup steps", [
                  ["page", "Agency and brand", "Logo, colors and fonts, read from your website"],
                  ["list", "Services", "The names and prices your quotes start from"],
                  ["coins", "Payments", "Your Stripe account, for card and bank payments"],
                  ["calendar", "Meeting availability", "A booking link for client calls"],
                ]),
                foot(WHY),
              ),
          },
        ]),
        { days: 2 },
        no("stripe_connected", [
          {
            mail: "Stripe connection for client payments",
            preheader: "Required before the first quote can be sent.",
            to: `${APP}/settings/payments`,
            make: () =>
              parts(
                mast("Payments"),
                open("Client payments,", "to your own Stripe account", { lead: "Quotes can be sent once Stripe is connected. Payments go straight to your account, and Stripe pays them out to your bank.", go: "Connect Stripe" }),
                checks("Details Stripe asks for", ["Your business name and address", "A bank account for payouts", "An ID, in some countries"]),
                tiles("Included after connection", [
                  ["coins", "Card and bank", "Your client picks one on the payment page."],
                  ["swap", "Monthly charges", "Charged automatically on the agreed day."],
                  ["clock", "Failed payments", "Tried again, with a link to update the card."],
                  ["page", "Invoices", "Sent with a receipt after every payment."],
                ]),
                foot(WHY),
              ),
          },
        ]),
        { days: 3 },
        yes(
          "quote_sent",
          [
            {
              mail: "Your quote after sending: reminders, signature, payment",
              preheader: "What Flexmatica sends to your client, and when.",
              to: `${APP}/quotes`,
              make: () =>
                parts(
                  mast("Quotes"),
                  open("Your quote,", "followed up automatically", { lead: "After a quote is sent, Flexmatica sends the reminders. They stop as soon as your client signs or declines.", go: "View quotes" }),
                  timeline("Reminder schedule", [
                    ["3 days", "Quote not opened", "A reminder with the link"],
                    ["3 days", "Opened, not signed", "A reminder to review and sign"],
                    ["1 day", "Before expiry", "A last reminder with the date"],
                    ["1, 3, 7 days", "Signed, not paid", "A link back to the payment step"],
                  ]),
                  about("Manual reminders", "“Send reminder” on a quote sends one at any time. Automatic reminders can be turned off in Settings."),
                  foot(WHY),
                ),
            },
          ],
          [
            {
              mail: "Your first quote: proposal, contract and payment in one link",
              preheader: "Three steps for you, one page for your client.",
              to: `${APP}/quotes`,
              make: () =>
                parts(
                  mast("Quotes"),
                  open("Your first quote,", "one link for your client", { lead: "Your client reads the proposal, signs the contract and pays on the same page, on a phone or a computer." }),
                  framed(CLIENT, "wide"),
                  steps(null, [
                    ["Client and services", "Pick a client, then add monthly and one-time services."],
                    ["Proposal and contract", "Start from a template. Both use your logo and colors."],
                    ["Email or link", "Flexmatica emails the quote, or you send the link yourself."],
                  ]),
                  act("Create a quote"),
                  foot(WHY),
                ),
            },
          ],
        ),
        { days: 4 },
        fewer("clients_added", 5, [
          {
            mail: "Your client list, pasted from a spreadsheet",
            preheader: "Copy the rows, paste them into Clients.",
            to: `${APP}/clients`,
            make: () =>
              parts(
                mast("Clients"),
                open("Your client list,", "from a spreadsheet", { lead: "Copy rows from Excel or Google Sheets and paste them into the client list. Each row becomes a client." }),
                framed(CLIENTS, "wide"),
                about("One record per client", "Quotes, contracts, invoices, payments and meetings are kept on the client they belong to."),
                act("Open clients"),
                foot(WHY),
              ),
          },
        ]),
        { days: 4 },
        yes(
          "client_paid",
          [],
          [
            {
              mail: "Help with your Flexmatica setup",
              preheader: "Stripe, a contract, or moving current clients over.",
              to: APP,
              make: () =>
                parts(
                  mast("Setup help"),
                  say(
                    "Hello,",
                    "Your account is two weeks old, and no client has paid through it yet. If something is in the way, reply to this email with a line about it.",
                    "The usual ones are the Stripe connection, the wording of a contract, and moving current clients over. We can help with all three.",
                    "The Flexmatica team",
                  ),
                  foot(WHY),
                ),
            },
          ],
        ),
      ],
    },
    {
      name: "Unfinished sign-up",
      event: "signup_unfinished",
      steps: [
        {
          mail: "Your Flexmatica account: one step left",
          preheader: "Your email is confirmed. Your agency's name opens the workspace.",
          to: APP,
          make: () =>
            parts(
              mast("Sign-up"),
              open("Your account,", "one step from ready", { lead: "Your email is confirmed. Add your agency's name to open your workspace.", go: "Finish sign-up" }),
              items("Inside your workspace", [
                ["page", "Proposals and contracts", "Templates in your logo and colors"],
                ["coins", "Monthly billing", "Card and bank payments, charged automatically"],
                ["users", "Clients", "Every quote, invoice and meeting on one record"],
              ]),
              foot(WHY),
            ),
        },
      ],
    },
    {
      name: "Teammate welcome",
      event: "teammate_joined",
      instant: true,
      steps: [
        {
          mail: "Your place in the {{event.agency|agency}} workspace",
          preheader: "Clients, quotes, payments and meetings, shared with your team.",
          to: APP,
          make: () =>
            parts(
              cover("Your team workspace", { lead: "You now share clients, quotes and payments with {{event.agency|your agency}}.", go: "Open the workspace", photo: HOME }),
              items("Workspace contents", [
                ["users", "Clients and deals", "Every client, with notes, tasks and history"],
                ["page", "Quotes and contracts", "Sent, viewed, signed and paid"],
                ["coins", "Payments", "Received, upcoming and failed"],
                ["calendar", "Meetings", "Client calls, booked from your own link"],
              ]),
            ),
        },
        { days: 2 },
        no("availability_set", [
          {
            mail: "Your booking link for client calls",
            preheader: "Clients pick a free time from your hours.",
            to: `${APP}/meetings/availability`,
            make: () =>
              parts(
                mast("Meetings"),
                open("Your booking link,", "open in your own hours", { lead: "Clients pick a free time, and both of you get a calendar invitation.", go: "Set availability" }),
                timeline("After a booking", [
                  ["At once", "Confirmation", "With a calendar file for both sides"],
                  ["1 day", "Reminder", "Before the meeting"],
                  ["1 hour", "Last reminder", "With the link, phone number or address"],
                ]),
                foot(WHY),
              ),
          },
        ]),
      ],
    },
    {
      name: "First client payment",
      event: "first_payment",
      steps: [
        { alert: "First client payment" },
        { days: 1 },
        {
          mail: "Your first client payment on Flexmatica",
          preheader: "Payout, receipt and the next charge.",
          to: `${APP}/payments`,
          make: () =>
            parts(
              mast("Payments"),
              open("Your first client payment,", "received", { lead: "The payment is in your Stripe account. Any monthly services on this client are now charged automatically.", go: "View payments" }),
              framed(PAYMENTS, "wide"),
              timeline("After a payment", [
                ["Receipt", "Sent to your client", "With the invoice attached"],
                ["Payout", "From Stripe to your bank", "Your Stripe account shows the date"],
                ["Next month", "Automatic charge", "For monthly services, on the saved card or account"],
                ["If it fails", "Tried again", "Your client gets a link to update the card"],
              ]),
              foot(WHY),
            ),
        },
        { days: 7 },
        fewer("monthly_clients", 3, [
          {
            mail: "Current retainers on automatic billing",
            preheader: "One quote per client, starting on the 1st.",
            to: `${APP}/quotes`,
            make: () =>
              parts(
                mast("Monthly billing"),
                open("Your current retainers,", "on automatic billing", { lead: "Clients you invoice by hand today can move over with one quote each." }),
                steps(null, [
                  ["A quote with the same services", "Use the price your client already pays."],
                  ["A start on the 1st", "Monthly services alone have nothing due at signing. The card or bank account is only saved."],
                  ["Automatic charges", "The first charge is on the 1st, then every month, with an invoice and a receipt."],
                ]),
                act("Create a quote"),
                foot(WHY),
              ),
          },
        ]),
        { days: 21 },
        {
          mail: "Feedback on your first month",
          preheader: "One line is enough.",
          to: APP,
          make: () =>
            parts(
              mast("Feedback"),
              say(
                "Hello,",
                "Your first client payment on Flexmatica was a month ago. We would like to know what works for your agency and what still takes too long.",
                "Reply to this email with one thing to improve. It goes to the people who build Flexmatica.",
                "The Flexmatica team",
              ),
              foot(WHY),
            ),
        },
      ],
    },
    {
      name: "Quiet account",
      event: "account_quiet",
      again: 90,
      steps: [
        {
          mail: "Your Flexmatica workspace, as you left it",
          preheader: "Your clients, services and templates are saved.",
          to: APP,
          make: () =>
            parts(
              mast("Your workspace"),
              open("Your workspace,", "as you left it", { lead: "Your clients, services and templates are saved. These are the usual next steps.", go: "Open your workspace" }),
              items("Next steps", [
                ["coins", "Stripe connection", "Required before a quote can be sent"],
                ["page", "A quote", "Proposal, contract and payment in one link"],
                ["users", "Your client list", "Pasted from a spreadsheet"],
              ]),
              foot(WHY),
            ),
        },
        { days: 7 },
        yes(
          "recently_active",
          [],
          [
            {
              mail: "Feedback on Flexmatica",
              preheader: "What was missing for your agency.",
              to: APP,
              make: () =>
                parts(
                  mast("Feedback"),
                  say(
                    "Hello,",
                    "You have not opened Flexmatica for a month. If something was missing or did not work, reply to this email with a line about it.",
                    "Your clients, services and templates are still saved.",
                    "The Flexmatica team",
                  ),
                  foot(WHY),
                ),
            },
          ],
        ),
      ],
    },
  ],
};
