import { act, band, foot, framed, items, note, say, parts, title, top } from "../../design/email/gallery/kit.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because you asked us about IT support.";
const HI = "Hello {{first_name|there}},";

/** For IT and security providers: a company leaving its current provider, handled quietly. */
export const IT_SWITCH: Recipe = {
  key: "it-switch",
  name: "Switching IT provider",
  who: "IT and security providers",
  line: "The switch week by week, a provider checklist and a planning call",
  form: "it.managed-it-transition-inquiry",
  stops: ["booked"],
  style: "meadow",
  photo: "contract-review",
  emails: [
    {
      key: "weeks",
      subject: "How a provider switch works, week by week",
      preheader: "A four-week schedule. Your inquiry stays confidential.",
      make: () =>
        parts(
          top("Confidential"),
          title("Your switch, week by week", `${HI} thank you for your inquiry. It stays confidential, and we do not contact your current provider. This is how a switch usually runs.`),
          framed("contract-review", "wide"),
          items("Transition schedule", [
            ["list", "Inventory", "Computers, accounts, licenses and contracts", "Week 1"],
            ["key", "Access", "Administrator accounts and records, transferred safely", "Week 2"],
            ["swap", "Parallel running", "Both teams available while we take over", "Week 3"],
            ["flag", "Handover", "Support moves to us, with a staff briefing", "Week 4"],
          ]),
          act("Schedule a planning call"),
          foot(WHY),
        ),
    },
    {
      key: "checklist",
      subject: "Five items to confirm with your current provider",
      preheader: "Ask for these at any time, without giving a reason.",
      make: () =>
        parts(
          band("Five items to confirm now", { left: true, lead: "They decide how smooth a switch will be." }),
          say(`${HI} you can ask your current provider for these at any time, without giving a reason.`),
          items("Provider checklist", [
            ["key", "Administrator accounts", "Who holds each one"],
            ["list", "Asset list", "Every computer, server and license"],
            ["shield", "Backups", "Where they are, and the last test date"],
            ["globe", "Domain and email", "The name on each registration"],
            ["calendar", "Notice period", "The date your notice is due"],
          ]),
          act("Schedule a planning call"),
          foot(WHY),
        ),
    },
    {
      key: "plan",
      subject: "A transition plan for your contract end date",
      preheader: "Working back from the date your contract ends.",
      make: () =>
        parts(
          top("Transition plan"),
          title("A plan for your contract date", `${HI} this schedule works back from the day your contract ends, with a week to spare. A short call is enough to confirm it.`),
          items("Working back from the end date", [
            ["list", "Inventory", "We record every device and account", "5 weeks before"],
            ["key", "Access and records", "Accounts move under your name", "4 weeks before"],
            ["swap", "Parallel running", "Both teams are available", "3 weeks before"],
            ["flag", "Handover", "Support moves to us", "1 week before"],
          ]),
          note("Support after the switch", "Our team is available [Support hours]."),
          act("Schedule a planning call"),
          foot(WHY),
        ),
    },
  ],
  steps: [{ alert: "Confidential transition inquiry" }, { mail: "weeks" }, { days: 3 }, { mail: "checklist" }, { days: 6 }, { mail: "plan" }],
  blanks: { "Support hours": "7 a.m. to 7 p.m. Central, Monday to Friday" },
};
