import { act, checks, foot, framed, note, parts, say, sign } from "../../design/email/gallery/kit.ts";
import { beside, cover, half, mast, pull } from "../../design/email/gallery/scenes.ts";
import { sitePhoto, tallPhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because we have worked together before.";
const HI = "Hello {{first_name|there}},";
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
      subject: "Checking in on your results",
      preheader: "A short note from your former project team.",
      make: () =>
        parts(
          mast("A personal note"),
          say(`${HI} some time has passed since our project ended.`),
          pull("I would like to know how the results have held up."),
          framed(PHOTO, "wide"),
          say("If something has changed that we should have planned for, please tell me. A line or two is plenty, and my calendar is open if a conversation is easier."),
          act("Choose a time to talk"),
          sign("", "[Your name]", "[Your role]"),
          foot(WHY),
        ),
    },
    {
      key: "checklist",
      subject: "A quarterly review checklist for your team",
      preheader: "Six points to go through on your own, in an hour.",
      make: () =>
        parts(
          cover("A quarterly review, in an hour", { tag: "Checklist", lead: "Your team can run it without us." }),
          say(`${HI} this is the list we use with clients at the start of a quarter. Please keep it and share it.`),
          checks("Quarterly review", ["Results against last quarter's plan", "The three largest costs, and what changed", "Customers gained, lost and at risk", "Work that has stopped, and the reason", "One process to improve this quarter", "One owner and one date for each decision"]),
          beside(tallPhoto("presenter-talking-group"), "A second opinion", "Send us what you find, and we will tell you what we would look at first."),
          act("Discuss your results"),
          foot(WHY),
        ),
    },
    {
      key: "referral",
      subject: "An introduction, if someone comes to mind",
      preheader: "One name is enough. We will write to them with care.",
      to: "form",
      make: () =>
        parts(
          half("A company we could help", tallPhoto("designer-smiling-desk"), { tag: "Referral", lead: "One name is enough. We write to them with care.", go: "Refer a company" }),
          say(`${HI} much of our work begins with an introduction from a client. If a company comes to mind, we would be glad to hear about it.`),
          note("A good fit", "We do our best work with [Ideal client]. We mention your name only if you agree."),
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
