// The emails apps usually send (docs/connect-your-app.md), ready to use: what each one is, the event that sends it, when
// the app sends that event and the details it carries. The words fit any product, so nothing in them is made up. Runs
// anywhere.

import type { Section } from "../../design/email/doc.ts";
import { about, act, details, foot, parts, say, title, top } from "../../design/email/gallery/kit.ts";

/** What the app puts in the event. Without `optional`, an event that lacks it sends nothing. */
export type AppDetail = { key: string; sample: string; optional?: true };
export type Mail = { subject: string; preheader: string; make: (app: string) => Section[] };
export type AppIcon = "user" | "lock" | "users" | "card" | "warn" | "clock" | "bell" | "box" | "send" | "undo" | "calendar" | "refresh" | "ban" | "mail";
export type AppEmail = {
  id: string;
  group: string;
  name: string;
  icon: AppIcon;
  event: string;
  /** When the app sends it, as a full phrase: "A person asks for a new password". */
  when: string;
  details: AppDetail[];
  mail: Mail;
  /** The detail its button opens. Without one it opens the app. */
  link?: string;
  /** Follow-ups by day, after `mail`'s event, until the app sends `stop`. */
  series?: { days: number; mail: Mail }[];
  stop?: string;
};

export const APP_KINDS = ["Software", "Store", "Bookings"] as const;
export type AppKind = (typeof APP_KINDS)[number];

const d = (key: string) => `{{event.${key}}}`;
const HI = "Hi {{event.name|there}},";
const NAME: AppDetail = { key: "name", sample: "Ana", optional: true };
const link = (key: string, path: string): AppDetail => ({ key, sample: `https://example.com/${path}` });
/** One transactional email: the logo, what happened, the facts and the one step. */
const note = (subject: string, preheader: string, head: string | ((app: string) => string), body: string[], go: string | ((app: string) => string), facts?: [string, [string, string][]]): Mail => {
  const of = (x: typeof head, app: string) => (typeof x === "string" ? x : x(app));
  return { subject, preheader, make: (app) => parts(top(), title(of(head, app)), say(...body), ...(facts ? [details(...facts)] : []), act(of(go, app)), foot()) };
};

const welcome: AppEmail = {
  id: "welcome", group: "Accounts", name: "Welcome", icon: "user", event: "account_created", when: "A person creates an account", details: [NAME],
  mail: note("Your account is ready", "Everything is set up for you to start.", (app) => `Welcome to ${app}`, [HI, "Your account is ready. Sign in any time with this email address."], (app) => `Open ${app}`),
};
const reset: AppEmail = {
  id: "reset", group: "Accounts", name: "Password reset", icon: "lock", event: "password_reset", when: "A person asks for a new password", details: [link("reset_link", "reset/8f2c"), NAME], link: "reset_link",
  mail: note("Reset your password", "Use the link inside to set a new password.", "Reset your password", [HI, "Use the button below to set a new password. If you didn't ask for this, no action is needed and your password stays the same."], "Reset password"),
};
const receipt: AppEmail = {
  id: "receipt", group: "Payments", name: "Receipt", icon: "card", event: "payment_received", when: "A payment goes through", details: [{ key: "amount", sample: "$29.00" }, link("receipt_link", "receipts/1042")], link: "receipt_link",
  mail: note(`Your receipt for ${d("amount")}`, "Thank you for your payment.", "Payment received", ["Thank you. Your payment went through."], "View receipt", ["Payment", [["Amount", d("amount")]]]),
};

/** What ends the setup tips, sent as an event with this same field set on the contact. */
export const SETUP_DONE = "setup_finished";
const why = (app: string) => foot(`You're receiving this because you signed up for ${app}.`);
const tip = (subject: string, preheader: string, make: (app: string) => Section[][]): Mail => ({ subject, preheader, make: (app) => parts(top(), title(subject), ...make(app), why(app)) });
const tipMails: { days: number; mail: Mail }[] = [
  { days: 1, mail: tip("Finish your setup", "Continue from where you left off.", (app) => [say(HI, `Your ${app} account is ready, and a few setup steps are left.`), act("Continue setup")]) },
  { days: 3, mail: tip("Help with your setup", "Reply with your question.", () => [say(HI, "If one of the steps isn't clear, reply to this email with your question and we'll help you through it."), act("Continue setup")]) },
  { days: 4, mail: tip("Your account, ready when you are", "Your setup is saved.", (app) => [say(HI, `Everything you've entered in ${app} is saved. You can finish the rest at any time.`), act("Open your account")]) },
  { days: 6, mail: tip("Our last setup reminder", "Your account stays open.", () => [say(HI, "This is the last reminder about your setup. Your account stays open, and you can return to it whenever it suits you."), about("Not the right fit", "Reply and tell us what was missing. We read every answer."), act("Finish setup")]) },
];
const tips: AppEmail = { id: "tips", group: "Sequence", name: "Setup tips", icon: "bell", event: "account_created", when: welcome.when, details: [NAME], stop: SETUP_DONE, mail: tipMails[0]!.mail, series: tipMails };

export const APP_EMAILS: Record<AppKind, AppEmail[]> = {
  Software: [
    welcome,
    reset,
    {
      id: "invite", group: "Accounts", name: "Team invitation", icon: "users", event: "teammate_invited", when: "A person invites a teammate", details: [{ key: "inviter", sample: "Leo Park" }, { key: "team", sample: "Northwind" }, link("invite_link", "join/51ab")], link: "invite_link",
      mail: note(`${d("inviter")} invited you to ${d("team")}`, "Accept the invitation to join the team.", `Join ${d("team")}`, [`${d("inviter")} invited you to the ${d("team")} team.`], "Accept invitation"),
    },
    receipt,
    {
      id: "failed", group: "Payments", name: "Failed payment", icon: "warn", event: "payment_failed", when: "A card is declined", details: [{ key: "amount", sample: "$29.00" }, link("update_link", "billing")], link: "update_link",
      mail: note(`Your payment of ${d("amount")} didn't go through`, "Update your card to keep your account active.", "Payment declined", [`Your card was declined for ${d("amount")}. Update your card to keep your account active.`], "Update card"),
    },
    {
      id: "trial", group: "Payments", name: "Trial ending", icon: "clock", event: "trial_ending", when: "A few days before a trial ends", details: [{ key: "days_left", sample: "3" }, link("upgrade_link", "upgrade")], link: "upgrade_link",
      mail: note(`Days left in your trial: ${d("days_left")}`, "Choose a plan to keep your account.", "Your trial is ending", [`Days left in your trial: <strong>${d("days_left")}</strong>. Choose a plan to continue without a break.`], "Choose a plan"),
    },
    tips,
  ],
  Store: [
    {
      id: "order", group: "Orders", name: "Order confirmation", icon: "box", event: "order_placed", when: "A customer places an order", details: [{ key: "order", sample: "1042" }, { key: "total", sample: "$64.00" }, link("order_link", "orders/1042")], link: "order_link",
      mail: note(`Order ${d("order")} confirmed`, "Thank you for your order.", "Order confirmed", ["Thank you for your order. We'll email you when it's on its way."], "View order", ["Your order", [["Order", d("order")], ["Total", d("total")]]]),
    },
    {
      id: "ship", group: "Orders", name: "Order shipped", icon: "send", event: "order_shipped", when: "A parcel leaves", details: [{ key: "order", sample: "1042" }, link("tracking_link", "track/77")], link: "tracking_link",
      mail: note(`Order ${d("order")} is on its way`, "Follow your parcel.", "Your order is on its way", [`Order ${d("order")} has shipped.`], "Track parcel"),
    },
    {
      id: "refund", group: "Orders", name: "Refund", icon: "undo", event: "order_refunded", when: "A refund is made", details: [{ key: "order", sample: "1042" }, { key: "amount", sample: "$64.00" }],
      mail: note(`Refund for order ${d("order")}`, "Your refund is on its way.", "Refund sent", ["Your refund is on its way to the payment method you used."], (app) => `Open ${app}`, ["Your refund", [["Order", d("order")], ["Amount", d("amount")]]]),
    },
    {
      id: "cart", group: "Sales", name: "Abandoned cart", icon: "clock", event: "cart_abandoned", when: "A cart is untouched for an hour", details: [link("cart_link", "cart/9d")], link: "cart_link",
      mail: note("Your cart is saved", "Your items are still in it.", "Your cart is saved", ["The items you picked are still in your cart."], "Open cart"),
    },
    welcome,
    reset,
  ],
  Bookings: [
    {
      id: "booked", group: "Bookings", name: "Booking confirmation", icon: "calendar", event: "booking_confirmed", when: "A client books a time", details: [{ key: "time", sample: "Tuesday, January 12 at 10:00 AM" }, link("booking_link", "b/31"), NAME], link: "booking_link",
      mail: note(`Booked for ${d("time")}`, "Your booking is confirmed.", "Booking confirmed", [HI, "Your booking is confirmed."], "View booking", ["Your booking", [["Time", d("time")]]]),
    },
    {
      id: "remind", group: "Bookings", name: "Reminder", icon: "bell", event: "booking_reminder", when: "The day before a booking", details: [{ key: "time", sample: "Tuesday, January 12 at 10:00 AM" }, link("booking_link", "b/31")], link: "booking_link",
      mail: note(`Reminder: ${d("time")}`, "A reminder of your booking.", "Your booking is coming up", ["This is a reminder of your booking."], "View booking", ["Your booking", [["Time", d("time")]]]),
    },
    {
      id: "moved", group: "Bookings", name: "Changed time", icon: "refresh", event: "booking_moved", when: "A booking moves to a new time", details: [{ key: "time", sample: "Wednesday, January 13 at 2:00 PM" }, link("booking_link", "b/31")], link: "booking_link",
      mail: note(`New time: ${d("time")}`, "Your booking was moved.", "Your booking was moved", ["Your booking has a new time."], "View booking", ["Your booking", [["New time", d("time")]]]),
    },
    {
      id: "cancel", group: "Bookings", name: "Cancellation", icon: "ban", event: "booking_canceled", when: "A booking is canceled", details: [{ key: "time", sample: "Tuesday, January 12 at 10:00 AM" }],
      mail: note(`Canceled: ${d("time")}`, "Your booking was canceled.", "Booking canceled", [`Your booking for ${d("time")} was canceled.`], (app) => `Open ${app}`),
    },
    receipt,
  ],
};

/** Ticked when the setup opens: what almost every app of that kind sends. */
export const FIRST_PICKS: Record<AppKind, string[]> = { Software: ["welcome", "reset", "receipt", "tips"], Store: ["order", "ship", "cart"], Bookings: ["booked", "remind", "cancel"] };

const ALL = Object.values(APP_EMAILS).flat();
/** Every ready-made email once. */
export const everyEmail = (): AppEmail[] => ALL.filter((e, i) => ALL.findIndex((x) => x.id === e.id) === i);
/** When the app sends an event, for the ready-made ones. */
export const whenOf = (event: string): string | null => (event === SETUP_DONE ? "A person finishes setup" : (ALL.find((e) => e.event === event)?.when ?? null));

const EVENT_MAX = 60;
/** An event's name from an email's: "Export ready" is export_ready. */
export const eventName = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, EVENT_MAX).replace(/_+$/, "");

/** An email the team names: a plain one to write, in their brand. Null when the name has no letters or numbers. */
export function ownEmail(name: string): AppEmail | null {
  const clean = name.trim().slice(0, EVENT_MAX);
  const event = eventName(clean);
  if (!event) return null;
  const safe = clean.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  return { id: `own:${event}`, group: "Your own", name: clean, icon: "mail", event, when: `The moment for “${clean}”`, details: [NAME], mail: note(clean, "", clean, [HI, `[What to say about: ${safe}]`], (app) => `Open ${app}`) };
}
