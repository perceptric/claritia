import { act, foot, items, note, parts, say } from "../../design/email/gallery/kit.ts";
import { cover, half, mast, open, timeline } from "../../design/email/gallery/scenes.ts";
import { tallPhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because you asked us about IT support.";
const HI = "Hi {{first_name|there}},";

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
      preheader: "A calm four-week schedule. Your inquiry stays confidential.",
      make: () =>
        parts(
          cover("Your switch, week by week", { tag: "Confidential", lead: "Four weeks, step by step. We won't contact your current provider until you ask us to.", go: "Schedule a planning call", photo: "contract-review" }),
          say(`${HI} thank you for telling us what isn't working. It stays between us. Changing provider can feel risky, so here is how a switch usually runs, week by week.`),
          timeline("Transition schedule", [
            ["Week 1", "Inventory", "Computers, accounts, licenses and contracts"],
            ["Week 2", "Access", "Administrator accounts and records, transferred safely"],
            ["Week 3", "Parallel running", "Both teams on hand while we take over, so nobody is left without help"],
            ["Week 4", "Handover", "Support moves to us, with a briefing for your staff"],
          ]),
          foot(WHY),
        ),
    },
    {
      key: "checklist",
      subject: "Five items to confirm with your current provider",
      preheader: "They're yours to ask for at any time, with no reason given.",
      make: () =>
        parts(
          mast("Provider checklist"),
          open("Five items", "to confirm now", { lead: `${HI} whether or not you switch, your company should have these five. You can ask your current provider for them at any time, and you don't need to give a reason.` }),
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
      preheader: "Planned back from your end date, with a week to spare.",
      make: () =>
        parts(
          half("A plan for your contract date", tallPhoto("team-meeting-around"), { tag: "Transition plan", lead: "Planned back from the day your contract ends, with a week to spare." }),
          say(`${HI} we plan a switch back from the date your contract ends, so nothing is rushed. A short call is enough to check it against your own calendar.`),
          timeline("Working back from the end date", [
            ["5 weeks before", "Inventory", "We record every device and account"],
            ["4 weeks before", "Access and records", "Every account moves into your company's name"],
            ["3 weeks before", "Parallel running", "Both teams are on hand"],
            ["1 week before", "Handover", "Support moves to us"],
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
