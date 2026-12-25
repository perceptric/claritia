import { act, band, checks, details, foot, framed, items, note, parts, say, title, top } from "../../design/email/gallery/kit.ts";
import { sitePhoto } from "./photos.ts";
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
          top("Welcome"),
          title("Your team and the first step", `${HI} we are glad to be working with you. The first step is a kickoff call with everyone who approves work on your side.`),
          framed(PHOTO, "wide"),
          details("Your team", [
            ["Account lead", "[Account lead]"],
            ["Project lead", "[Project lead]"],
            ["Daily contact", "[Daily contact]"],
          ]),
          act("Schedule the kickoff call"),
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
          band("Preparation for the kickoff", { left: true, lead: "One form collects everything we need to begin." }),
          say(`${HI} with these four in place, work can start on the day of the call.`),
          checks(null, ["Brand guidelines, logos and fonts", "Access to the website, analytics and ad accounts", "The people who approve work", "Key dates in the next six months"]),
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
          top("Reminder"),
          title("Your open intake form", `${HI} your answers set the plan for the first month. If you have already sent the form, thank you, and no action is needed.`),
          note("Partial answers", "They are enough to begin. Send what you have today, and we will collect the rest on the kickoff call."),
          act("Open the intake form"),
          foot(WHY),
        ),
    },
    {
      key: "review",
      subject: "Your first month: a short review",
      preheader: "What went well, what to change and the next priorities.",
      make: () =>
        parts(
          top("First month"),
          title("A review of the first month", `${HI} one month in is a good time to adjust how we work together.`),
          items("Review agenda", [
            ["chart", "Work delivered", "What was planned, and what is finished", "10 min"],
            ["chat", "Working together", "Meetings, updates and approvals", "10 min"],
            ["flag", "Next priorities", "The plan for the coming month", "10 min"],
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
