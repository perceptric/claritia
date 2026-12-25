import { act, checks, foot, framed, note, parts, say, sign } from "../../design/email/gallery/kit.ts";
import { beside, cover, half, mast, pull } from "../../design/email/gallery/scenes.ts";
import { sitePhoto, tallPhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because we have worked together before.";
const HI = "Hi {{first_name|there}},";
const PHOTO = sitePhoto("people-talking-coffee");

/** For consulting firms: staying in touch with past clients, with something useful before any request. */
export const PAST: Recipe = {
  key: "past-clients",
  name: "Past client check-in",
  who: "Consulting firms",
  line: "A personal note, a useful checklist and a referral request, over four months",
  linked: "consulting.client-referral",
  starts: [{ kind: "list", name: "Past clients" }],
  clients: true,
  stops: ["booked"],
  style: "terrace",
  photo: PHOTO,
  emails: [
    {
      key: "note",
      subject: "How your results have held up",
      preheader: "A short note, and nothing to buy.",
      make: () =>
        parts(
          mast("A personal note"),
          say(`${HI} it's been a while since our project ended, long enough to show what worked and what didn't.`),
          pull("I'd like to know how the results have held up."),
          framed(PHOTO, "wide"),
          say("If something has changed that we should have planned for, please tell me. A line or two is plenty. If it's easier to talk, choose any time that suits you."),
          act("Choose a time to talk"),
          sign("", "[Your name]", "[Your role]"),
          foot(WHY),
        ),
    },
    {
      key: "checklist",
      subject: "A quarterly review checklist for your team",
      preheader: "Six points your team can go through in an hour, without us.",
      make: () =>
        parts(
          cover("A quarterly review, in an hour", { tag: "Checklist", lead: "Yours to keep. Your team can run it without us." }),
          say(`${HI} this is the list we use with clients at the start of a quarter. It works just as well without us in the room, so please keep it and pass it on.`),
          checks("Quarterly review", ["Results against last quarter's plan", "The three largest costs, and what changed", "Customers gained, lost and at risk", "Work that has stopped, and the reason", "One process to improve this quarter", "One owner and one date for each decision"]),
          beside(tallPhoto("presenter-talking-group"), "A second opinion", "If something on the list looks off, send it over, and we'll tell you what we'd look at first."),
          act("Discuss your results"),
          foot(WHY),
        ),
    },
    {
      key: "referral",
      subject: "An introduction, if someone comes to mind",
      preheader: "One name is enough, and only if you're happy to share it.",
      to: "form",
      make: () =>
        parts(
          half("A company we could help", tallPhoto("designer-smiling-desk"), { tag: "Referral", lead: "One name is enough. We'll write to them with care.", go: "Refer a company" }),
          say(`${HI} you've seen how we work, so you'd know who it would suit. If someone comes to mind, we'd be glad to help them too. If nobody does, that's fine.`),
          note("A good fit", "We do our best work with [Ideal client]. We'll mention your name only if you're happy for us to."),
          foot(WHY),
        ),
    },
  ],
  steps: [
    { mail: "note" },
    { clickWithin: 14, clicked: [{ alert: "A past client opened your calendar" }, { days: 14 }], quiet: [] },
    { days: 46 },
    { mail: "checklist" },
    { days: 60 },
    { mail: "referral" },
  ],
  blanks: {
    "Your name": "Dana Reed",
    "Your role": "Partner",
    "Ideal client": "manufacturers with 50 to 500 people",
  },
};
