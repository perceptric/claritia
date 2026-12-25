import { act, foot, note, parts, say } from "../../design/email/gallery/kit.ts";
import { card, cover, half, mast, open, stages, tiles, timeline } from "../../design/email/gallery/scenes.ts";
import { sitePhoto, tallPhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because we are starting a project together.";
const HI = "Hi {{first_name|there}},";
const PHOTO = sitePhoto("planning-board-weeks");

/** For agencies: a signed client's first month. A booked call is part of it, so nothing here ends on one. */
export const KICKOFF: Recipe = {
  key: "client-kickoff",
  name: "New client kickoff",
  who: "Agencies",
  line: "The team, access and brand files, a reminder when needed and a first-month review",
  linked: "agency.client-intake",
  starts: [
    { kind: "list", name: "New clients" },
    { kind: "event", name: "client.signed" },
  ],
  clients: true,
  stops: [],
  style: "tandem",
  photo: PHOTO,
  emails: [
    {
      key: "welcome",
      subject: "Welcome: your team and the kickoff call",
      preheader: "The people you'll work with, and the first date to agree on.",
      make: () =>
        parts(
          cover("Your team and the first step", { tag: "Welcome", lead: "A kickoff call with everyone who approves work on your side.", go: "Schedule the kickoff call", photo: PHOTO }),
          say(`${HI} thank you for choosing us. These are the people you'll be working with, so you know who to ask from day one.`),
          card({
            bar: "Your team",
            rows: [
              ["Account lead", "[Account lead]"],
              ["Project lead", "[Project lead]"],
              ["Daily contact", "[Daily contact]"],
            ],
          }),
          foot(WHY),
        ),
    },
    {
      key: "access",
      subject: "Access and brand files for the kickoff",
      preheader: "One form for all of it. Skip anything you don't have yet.",
      to: "form",
      make: () =>
        parts(
          mast("Kickoff"),
          stages(["Welcome", "Access", "Kickoff call", "First month"], 1),
          open("Preparation", "for the kickoff", { lead: `${HI} with these four in hand, work can start on the day of the call. One form collects them all.` }),
          tiles("Four things to send", [
            ["page", "Brand files", "Guidelines, logos and fonts"],
            ["key", "Access", "Website, analytics and ad accounts"],
            ["users", "Approvers", "The people who approve work"],
            ["calendar", "Key dates", "The next six months"],
          ]),
          act("Open the intake form", "Leave out anything you don't have yet. We'll find it together on the call."),
          foot(WHY),
        ),
    },
    {
      key: "reminder",
      subject: "Your intake form: a few answers are enough",
      preheader: "Send what you have. We'll go through the rest together.",
      to: "form",
      make: () =>
        parts(
          half("A good start is enough", tallPhoto("person-working-laptop"), { tag: "Reminder", lead: "Half the answers are enough for us to begin.", go: "Open the intake form" }),
          say(`${HI} we know this is one more form in a busy week. Your answers shape the plan for your first month, so even a few of them help. If you've already sent it, thank you, and please ignore this.`),
          note("The rest of it", "Send what you have today, and we'll go through the rest with you on the kickoff call."),
          foot(WHY),
        ),
    },
    {
      key: "review",
      subject: "Your first month: a short review",
      preheader: "What went well, what we should change and what comes next.",
      make: () =>
        parts(
          mast("First month"),
          stages(["Welcome", "Access", "Kickoff call", "First month"], 3),
          open("A review", "of the first month", { lead: `${HI} you've now had a month of working with us. We'd like to hear how it feels from your side, while things are still easy to change.` }),
          timeline("Review agenda", [
            ["10 min", "Work delivered", "What we planned, and what's finished"],
            ["10 min", "Working together", "Meetings, updates and approvals, and what you'd change"],
            ["10 min", "Next priorities", "The plan for the coming month"],
          ]),
          act("Schedule the review", "If a call is too much, reply with one thing we should change."),
          foot(WHY),
        ),
    },
  ],
  steps: [
    { alert: "New client: onboarding has started" },
    { mail: "welcome" },
    { days: 1 },
    { mail: "access" },
    { formWithin: 3, sent: [], late: [{ alert: "Client intake form not received after three days" }, { mail: "reminder" }] },
    { days: 26 },
    { mail: "review" },
  ],
  blanks: {
    "Account lead": "Dana Reed, dana@youragency.com",
    "Project lead": "Sam Ortiz, sam@youragency.com",
    "Daily contact": "Email, with replies within one business day",
  },
};
