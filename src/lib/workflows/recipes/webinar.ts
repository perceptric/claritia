import { act, details, foot, items, parts, say, steps } from "../../design/email/gallery/kit.ts";
import { beside, card, cover, finish, half, mast, open, timeline } from "../../design/email/gallery/scenes.ts";
import { sitePhoto, tallPhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because you signed up for our webinar.";
const HI = "Hi {{first_name|there}},";
const PHOTO = sitePhoto("conference-hall-stage");

/** For any B2B team: from the sign-up to the day itself, then the recording and a next step for buyers and customers. */
export const WEBINAR: Recipe = {
  key: "webinar-to-meeting",
  name: "Webinar sign-up to meeting",
  who: "Any B2B team",
  line: "The confirmation, a reminder the day before, the recording and a next step",
  form: "saas.product-webinar",
  address: { name: "Webinar", hint: "The page or meeting people join on the day.", example: "https://zoom.us/j/123456789" },
  again: 14,
  stops: ["booked"],
  style: "glacier",
  photo: PHOTO,
  emails: [
    {
      key: "place",
      subject: "Your place at the webinar is confirmed",
      preheader: "The date, the time and the link you'll use on the day.",
      to: "product",
      make: () =>
        parts(
          cover("Your place is confirmed", { tag: "Webinar", lead: "[Webinar topic]", go: "Open the webinar page", photo: PHOTO }),
          say(`${HI} thank you for signing up. The button above opens the session on the day, so this is the one email to keep.`),
          card({
            bar: "Your webinar",
            rows: [
              ["Date", "[Event date]"],
              ["Time", "[Start time]"],
              ["Speaker", "[Speaker]"],
            ],
          }),
          foot(WHY),
        ),
    },
    {
      key: "tomorrow",
      subject: "Tomorrow: your webinar, and how to join",
      preheader: "The link, the time and what the session covers.",
      to: "product",
      make: () =>
        parts(
          mast("Webinar"),
          open("Your webinar", "is tomorrow", { lead: `${HI} we start at [Start time]. If something has come up, there's no need to write. You'll get the recording either way.` }),
          timeline("The session", [
            ["First", "Introduction", "Who's speaking, and what you'll take away"],
            ["Then", "[Webinar topic]", "Shown step by step, with real examples"],
            ["Last", "Questions", "Yours too, in writing or out loud"],
          ]),
          act("Join the webinar", "The same link as in your confirmation. It opens on the day."),
          foot(WHY),
        ),
    },
    {
      key: "recording",
      subject: "The recording, and three points to keep",
      preheader: "For anyone who couldn't join, and for the colleagues who should see it.",
      make: () =>
        parts(
          half("The webinar, to watch again", tallPhoto("presenter-talking-group"), { tag: "Recording", lead: "Yours to keep, and to share with your team." }),
          say(`${HI} thank you for your interest in the session. Whether you joined live or the day got away from you, here's all of it.`),
          details("Where to find it", [["Recording", "[Recording page]"]]),
          items("Three points to keep", [
            ["target", "First", "[First point]"],
            ["chart", "Second", "[Second point]"],
            ["flag", "Third", "[Third point]"],
          ]),
          act("Ask us about your own case", "A reply works too, if you only have one question."),
          foot(WHY),
        ),
    },
    {
      key: "meeting",
      subject: "Your own numbers, in 30 minutes",
      preheader: "A webinar has to suit everyone. This session is only for you.",
      make: () =>
        parts(
          mast("After the webinar"),
          open("The same subject,", "with your own numbers", { lead: `${HI} a webinar has to suit everyone who joins. If one part of it sounded like your company, we'd be glad to go through that part with you.` }),
          beside(tallPhoto("people-talking-coffee"), "A conversation, not a second webinar", "Bring one real example. We'll show you what we'd do with it, and you can keep the notes either way."),
          finish("30 minutes, on your own case", "If now isn't the moment, keep the recording. It'll still be useful later.", "Choose a time"),
          foot(WHY),
        ),
    },
    {
      key: "use",
      subject: "Three steps to use what you saw",
      preheader: "A small start this week, and help if you'd like it.",
      make: () =>
        parts(
          mast("After the webinar"),
          open("From the webinar", "to your own account", { lead: `${HI} ideas from a session fade within a week. These three steps are small enough to do before then, in the account you already have.` }),
          steps(null, [
            ["Choose one point", "The one that would save your team the most time."],
            ["Try it on one real task", "Small enough to finish in an afternoon."],
            ["Show one colleague", "Two people keep a new habit better than one."],
          ]),
          act("Set it up with us", "Bring the task, and we'll do the first one together."),
          foot(WHY),
        ),
    },
  ],
  steps: [
    { alert: "New webinar sign-up" },
    { mail: "place" },
    { before: 1 },
    { mail: "tomorrow" },
    { days: 2 },
    { mail: "recording" },
    { days: 4 },
    { when: [{ field: "answer.q.are_you_a_current_customer", op: "one_of", value: ["Yes, current customer"] }], yes: [{ mail: "use" }], no: [{ mail: "meeting" }] },
  ],
  blanks: {
    "Webinar topic": "Shorter month-end closing",
    "Event date": "Thursday, March 4",
    "Start time": "11:00 AM Eastern, for 45 minutes",
    Speaker: "Dana Reed, Head of Product",
    "Recording page": "acme.com/webinars/month-end",
    "First point": "Close the month in stages, starting on day 20",
    "Second point": "Match payments daily, so errors stay small",
    "Third point": "Give each account one owner",
  },
};
