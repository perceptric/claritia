import { act, foot, note, parts, say } from "../../design/email/gallery/kit.ts";
import { card, cover, half, mast, open, stages, tiles, timeline } from "../../design/email/gallery/scenes.ts";
import { sitePhoto, tallPhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because we are starting a project together.";
const HI = "Hello {{first_name|there}},";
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
      preheader: "Who you will work with, and the first date to agree on.",
      make: () =>
        parts(
          cover("Your team and the first step", { tag: "Welcome", lead: "A kickoff call with everyone who approves work on your side.", go: "Schedule the kickoff call", photo: PHOTO }),
          say(`${HI} we are glad to be working with you. These are the people you will hear from.`),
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
      preheader: "One form for logos, accounts and key dates.",
      to: "form",
      make: () =>
        parts(
          mast("Kickoff"),
          stages(["Welcome", "Access", "Kickoff call", "First month"], 1),
          open("Preparation", "for the kickoff", { lead: `${HI} with these four in place, work can start on the day of the call. One form collects them all.` }),
          tiles("Four things to send", [
            ["page", "Brand files", "Guidelines, logos and fonts"],
            ["key", "Access", "Website, analytics and ad accounts"],
            ["users", "Approvers", "The people who approve work"],
            ["calendar", "Key dates", "The next six months"],
          ]),
          act("Open the intake form", "You can leave out anything you do not have yet."),
          foot(WHY),
        ),
    },
    {
      key: "reminder",
      subject: "Your intake form is still open",
      preheader: "Partial answers are enough for us to begin.",
      to: "form",
      make: () =>
        parts(
          half("Your open intake form", tallPhoto("person-working-laptop"), { tag: "Reminder", lead: "Partial answers are enough for us to begin.", go: "Open the intake form" }),
          say(`${HI} your answers set the plan for the first month. If you have already sent the form, thank you, and no action is needed.`),
          note("Partial answers", "Send what you have today, and we will collect the rest on the kickoff call."),
          foot(WHY),
        ),
    },
    {
      key: "review",
      subject: "Your first month: a short review",
      preheader: "What went well, what to change and the next priorities.",
      make: () =>
        parts(
          mast("First month"),
          stages(["Welcome", "Access", "Kickoff call", "First month"], 3),
          open("A review", "of the first month", { lead: `${HI} one month in is a good time to adjust how we work together.` }),
          timeline("Review agenda", [
            ["10 min", "Work delivered", "What was planned, and what is finished"],
            ["10 min", "Working together", "Meetings, updates and approvals"],
            ["10 min", "Next priorities", "The plan for the coming month"],
          ]),
          act("Schedule the review", "Or reply with one thing we should change."),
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
