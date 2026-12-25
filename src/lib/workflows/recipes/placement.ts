import { act, checks, foot, framed, note, parts, say, sign } from "../../design/email/gallery/kit.ts";
import { beside, card, cover, half, mast, open, timeline } from "../../design/email/gallery/scenes.ts";
import { sitePhoto, tallPhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because we placed someone in your team.";
const HI = "Hi {{first_name|there}},";
const PHOTO = sitePhoto("laptop-plant-white");

/** For recruiting firms: the client's first 90 days with a new hire, when a placement is kept or lost. */
export const PLACEMENT: Recipe = {
  key: "placement-check-ins",
  name: "Placement check-ins",
  who: "Recruiting firms",
  line: "Help in the first week, a check at 30 days and the next role at 90",
  starts: [
    { kind: "list", name: "New placements" },
    { kind: "event", name: "placement.started" },
  ],
  clients: true,
  again: 90,
  stops: [],
  style: "canopy",
  photo: PHOTO,
  emails: [
    {
      key: "first",
      subject: "Your new hire's first week",
      preheader: "Five small things that make a good start, and who to call.",
      make: () =>
        parts(
          cover("A good first week", { tag: "New placement", lead: "Five small things people remember about a new job.", photo: PHOTO }),
          say(`${HI} thank you for trusting us with this role. You've done the hard part. The first week mostly needs a little attention, and this list covers it.`),
          checks("In the first week", ["A desk, a laptop and logins that work", "One person to ask the small questions", "Lunch with the team on the first day", "One real task, finished by the end of the week", "Fifteen minutes with you, to hear how it went"]),
          note("Your contact", "[Recruiter]. A call about something small is welcome too."),
          act("Schedule a check-in with us"),
          foot(WHY),
        ),
    },
    {
      key: "month",
      subject: "One month in: a 15-minute check",
      preheader: "Small worries are easy to settle now, and hard to settle later.",
      make: () =>
        parts(
          mast("One month in"),
          open("How it's going,", "from your side", { lead: `${HI} your new hire has been with you for about a month. That's long enough to see what's working, and early enough to change what isn't.` }),
          timeline("A 15-minute call", [
            ["First", "The work", "What's going well, and what's slower than you hoped"],
            ["Then", "The team", "How they've settled in with the others"],
            ["Last", "Our part", "We'll speak with them too, and tell you what would help"],
          ]),
          card({ bar: "Your agreement", rows: [["Guarantee", "[Guarantee period]"], ["Your contact", "[Recruiter]"]] }),
          act("Schedule the check", "If all is well, reply with one line and we'll leave you to it."),
          foot(WHY),
        ),
    },
    {
      key: "middle",
      subject: "Two months in: goals for the next quarter",
      preheader: "Four points for a conversation the two of you can have alone.",
      make: () =>
        parts(
          half("A plan for the next quarter", tallPhoto("people-talking-coffee"), { tag: "Two months in", lead: "Four points for a conversation without us." }),
          say(`${HI} around now, some new people stop asking questions and start guessing. Half an hour together helps, and these four points are enough to fill it.`),
          checks("For the two of you", ["What a good quarter looks like, in one sentence", "What they'd like to learn next", "What gets in their way", "How often you'll talk from here on"]),
          act("Ask us for advice", "If something feels off, talk to us before it grows."),
          foot(WHY),
        ),
    },
    {
      key: "quarter",
      subject: "Three months in, and your next role",
      preheader: "A short look back, and what your team needs next.",
      make: () =>
        parts(
          mast("Three months in"),
          open("A look back,", "and one ahead", { lead: `${HI} three months is a good moment to ask whether we found you the right person. I'd like to hear it from you, good or bad, because it changes who we suggest next time.` }),
          framed(sitePhoto("team-talking-around"), "wide"),
          beside(tallPhoto("person-working-laptop"), "Your next role", "Good people take weeks to find. If a role is likely this year, tell us now and we'll start listening."),
          act("Schedule a short review", "If nothing is planned, there's no need to do anything."),
          sign("", "[Your name]", "[Your role]"),
          foot(WHY),
        ),
    },
  ],
  steps: [
    { alert: "New placement: the 90-day check-ins have started" },
    { mail: "first" },
    { days: 28 },
    { mail: "month" },
    { days: 30 },
    { mail: "middle" },
    { days: 30 },
    { alert: "90 days since a placement: a good day to ask about the next role" },
    { mail: "quarter" },
  ],
  blanks: {
    Recruiter: "Sam Ortiz, sam@acmetalent.com",
    "Guarantee period": "90 days from the start date",
    "Your name": "Sam Ortiz",
    "Your role": "Senior Recruiter",
  },
};
