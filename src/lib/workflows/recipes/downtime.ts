import { act, band, details, foot, framed, items, parts, say, steps, title, top } from "../../design/email/gallery/kit.ts";
import { sitePhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because you used our downtime calculator.";
const HI = "Hello {{first_name|there}},";
const PHOTO = sitePhoto("people-working-laptops");

/** For IT and security providers: from a downtime cost to a backup and recovery review. */
export const DOWNTIME: Recipe = {
  key: "downtime-review",
  name: "Downtime cost to assessment",
  who: "IT and security providers",
  line: "The cost explained, three causes to rule out and a recovery review",
  form: "it.downtime-cost-calculator",
  stops: ["booked"],
  style: "graphite",
  photo: PHOTO,
  emails: [
    {
      key: "cost",
      subject: "Your downtime cost, explained",
      preheader: "The four parts of the figure, and which ones you can lower.",
      make: () =>
        parts(
          top("Downtime cost"),
          title("The parts of your downtime cost", `${HI} thank you for using the calculator. The yearly cost you saw has four parts, and the last two are the ones a plan can lower.`),
          framed(PHOTO, "wide"),
          items("Cost breakdown", [
            ["users", "Paid time", "People who cannot work during an outage"],
            ["coins", "Sales", "Orders and calls that do not come in"],
            ["clock", "Length", "Hours until everyone is working again"],
            ["calendar", "Frequency", "Outages in a normal year"],
          ]),
          act("Schedule a recovery review"),
          foot(WHY),
        ),
    },
    {
      key: "causes",
      subject: "Three causes of downtime to rule out",
      preheader: "Your own team can check all three this week.",
      make: () =>
        parts(
          band("Three causes to rule out", { left: true, lead: "Your own team can check all three this week." }),
          say(`${HI} each of these turns a short outage into a long one.`),
          steps(null, [
            ["Backups nobody has restored", "Restore one file and one full system, and note the time it takes."],
            ["One connection, or one server", "List everything that stops the whole company when it fails."],
            ["Updates during working hours", "Agree on an evening, and on who can undo a change."],
          ]),
          act("Schedule a recovery review"),
          foot(WHY),
        ),
    },
    {
      key: "review",
      subject: "A backup and recovery review",
      preheader: "One session, two priorities and a recovery time you can plan on.",
      make: () =>
        parts(
          top("Recovery review"),
          title("A recovery time you can plan on", `${HI} the review answers one question: how long until your company is working again.`),
          details("The review", [
            ["Length", "45 minutes"],
            ["What we check", "Backups, connections, servers"],
            ["What you receive", "[Recovery deliverable]"],
          ]),
          act("Schedule a recovery review"),
          foot(WHY),
        ),
    },
  ],
  steps: [{ alert: "New downtime cost result" }, { mail: "cost" }, { days: 2 }, { mail: "causes" }, { days: 4 }, { mail: "review" }],
  blanks: { "Recovery deliverable": "Two priorities, priced and dated" },
};
