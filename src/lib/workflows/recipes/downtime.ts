import { foot, parts, say, steps } from "../../design/email/gallery/kit.ts";
import { card, cover, finish, half, mast, open, tiles } from "../../design/email/gallery/scenes.ts";
import { sitePhoto, tallPhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because you used our downtime calculator.";
const HI = "Hi {{first_name|there}},";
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
      preheader: "What the figure is made of, and the two parts you can lower.",
      make: () =>
        parts(
          cover("The parts of your downtime cost", { tag: "Downtime cost", lead: "Four parts make up the figure. A good plan can lower the last two.", go: "Schedule a recovery review", photo: PHOTO }),
          say(`${HI} thank you for using the calculator. The yearly figure can come as a surprise, so here is what it's made of. The last two parts are the ones you can do something about.`),
          tiles("Cost breakdown", [
            ["users", "Paid time", "People who can't work during an outage"],
            ["coins", "Sales", "Orders and calls that don't come in"],
            ["clock", "Length", "Hours until everyone is working again"],
            ["calendar", "Frequency", "Outages in a normal year"],
          ]),
          foot(WHY),
        ),
    },
    {
      key: "causes",
      subject: "Three causes of downtime to rule out",
      preheader: "Your own team can check all three this week, without us.",
      make: () =>
        parts(
          mast("Downtime"),
          open("Three causes", "to rule out", { lead: `${HI} any of these three can turn a small problem into a long outage. Your own team can check them this week, and here's how.` }),
          steps(null, [
            ["Backups nobody has restored", "Restore one file and one full system, and note the time it takes."],
            ["One connection, or one server", "List everything that stops the whole company when it fails."],
            ["Updates during working hours", "Agree on an evening, and on who can undo a change."],
          ]),
          finish("Help with any of the three", "If your team is short on time, we'll check them with you, on your own systems.", "Schedule a recovery review"),
          foot(WHY),
        ),
    },
    {
      key: "review",
      subject: "A backup and recovery review",
      preheader: "One session, two priorities and a recovery time you can plan on.",
      make: () =>
        parts(
          half("A recovery time you can plan on", tallPhoto("person-working-laptop"), { tag: "Recovery review", lead: "One session, and two clear things to do first." }),
          say(`${HI} when something fails, the first question is how long until everyone can work again. This review gives you that answer now, while there's time to improve it.`),
          card({
            bar: "Recovery review",
            status: "Open for booking",
            big: "45 minutes",
            sub: "One session",
            rows: [
              ["What we check", "Backups, connections, servers"],
              ["What you receive", "[Recovery deliverable]"],
            ],
            go: "Schedule a recovery review",
          }),
          foot(WHY),
        ),
    },
  ],
  steps: [{ alert: "New downtime cost result" }, { mail: "cost" }, { days: 2 }, { mail: "causes" }, { days: 4 }, { mail: "review" }],
  blanks: { "Recovery deliverable": "Two priorities, priced and dated" },
};
