import { act, checks, foot, note, parts, say, steps } from "../../design/email/gallery/kit.ts";
import { beside, cover, finish, half, mast, open, pull, timeline } from "../../design/email/gallery/scenes.ts";
import { sitePhoto, tallPhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because you requested one of our guides.";
const HI = "Hi {{first_name|there}},";
const PHOTO = sitePhoto("man-reading-tablet");
/** The guides someone reads when a purchase is near. */
const BUYING = ["the buyer's checklist", "the pricing report"];

/** For any B2B team: a download, followed by something useful for where the reader is, and only then a call. */
export const GUIDE: Recipe = {
  key: "guide-to-call",
  name: "Guide download to first call",
  who: "Any B2B team",
  line: "The guide at once, a way to use it, then help that fits what they chose to read",
  form: "general.content-download",
  address: { name: "Guide", hint: "The page or file with your guides.", example: "https://yourcompany.com/guides" },
  again: 30,
  stops: ["booked"],
  style: "sundown",
  photo: PHOTO,
  emails: [
    {
      key: "guide",
      subject: "Your guide is ready",
      preheader: "The link, and the page we'd read first if time is short.",
      to: "product",
      make: () =>
        parts(
          cover("Your guide is ready", { tag: "Guide", lead: "Yours to keep, and to share with your team.", go: "Open the guide", photo: PHOTO }),
          say(`${HI} thank you for asking for our guide. A guide is easy to save and hard to find time for, so here's the shortest way to get something out of this one.`),
          note("The page to read first", "[Best page]. If you only have five minutes, that's the one."),
          foot(WHY),
        ),
    },
    {
      key: "use",
      subject: "One idea from the guide, put to use",
      preheader: "Three small steps, and no help from us needed.",
      make: () =>
        parts(
          mast("Your guide"),
          open("One idea,", "put to use", { lead: `${HI} a guide only helps once something changes on Monday morning. Here's a simple way to get there, even if you've only read a page or two.` }),
          steps(null, [
            ["Choose one idea", "The one your team would agree on without a meeting."],
            ["Give it two weeks", "One team, one task and one person who looks after it."],
            ["Compare one number", "Hours, cost or errors, before and after."],
          ]),
          act("Ask us about your idea", "Reply with it if you'd rather write. We'll tell you what we've seen work."),
          foot(WHY),
        ),
    },
    {
      key: "compare",
      subject: "Six questions for every supplier you consider",
      preheader: "Ask us the same ones. They make the prices easier to compare.",
      make: () =>
        parts(
          half("A fair comparison", tallPhoto("handwritten-notes-beside"), { tag: "Checklist", lead: "Useful with any supplier, including us." }),
          say(`${HI} the guide you chose is one people often read before they buy. If that's where you are, these six questions will save you a few meetings.`),
          checks("Questions to send", ["The full cost of the first year, in one number", "What isn't included in that number", "Who does the setup, and how long it takes", "Two customers of your size you can call", "What it costs to leave", "Who answers when something breaks"]),
          act("Go through our answers", "We'll have all six ready, in writing."),
          foot(WHY),
        ),
    },
    {
      key: "story",
      subject: "What changed for one of our customers",
      preheader: "The same subject as your guide, in a real company.",
      make: () =>
        parts(
          half("One company, before and after", tallPhoto("colleagues-working-laptops"), { tag: "Customer story", lead: "The guide's main idea, in a real company." }),
          say(`${HI} a guide can only describe an idea. Here's what it did for a company that tried it.`),
          pull("[Customer result]"),
          note("How it began", "[Customer first step]"),
          act("Ask how they did it", "We'll tell you what went well, and what they'd do differently."),
          foot(WHY),
        ),
    },
    {
      key: "call",
      subject: "A first call, if it would help",
      preheader: "Twenty minutes on your own situation. This is our last email.",
      make: () =>
        parts(
          mast("A first call"),
          open("Your situation,", "in 20 minutes", { lead: `${HI} this is our last email about the guide. If you'd like to talk any of it through, here's how a first call with us goes.` }),
          timeline("A first call", [
            ["10 min", "Your situation", "What you do today, and what's getting in the way"],
            ["5 min", "Our honest view", "Whether we can help, and who could if we can't"],
            ["5 min", "Next steps", "Only if you'd like some"],
          ]),
          beside(tallPhoto("woman-laptop-cup"), "Nothing to prepare", "Come with a question, or with half of one."),
          finish("Whenever it suits you", "The calendar stays open after this email.", "Choose a time"),
          foot(WHY),
        ),
    },
  ],
  steps: [
    {
      when: [{ field: "answer.q.guide", op: "one_of", value: BUYING }],
      yes: [{ alert: "A new lead is reading about buying: the checklist or the pricing report" }],
      no: [{ alert: "New guide download" }],
    },
    { mail: "guide" },
    { days: 3 },
    { mail: "use" },
    { days: 4 },
    { when: [{ field: "answer.q.guide", op: "one_of", value: BUYING }], yes: [{ mail: "compare" }], no: [{ mail: "story" }] },
    { days: 5 },
    { mail: "call" },
  ],
  blanks: {
    "Best page": "Page 6, the cost comparison",
    "Customer result": "Northwind cut its month-end closing from nine days to four.",
    "Customer first step": "One team tried it for two weeks before anyone else changed a thing.",
  },
};
