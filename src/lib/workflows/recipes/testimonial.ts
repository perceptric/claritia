import { act, checks, foot, framed, note, parts, say, steps } from "../../design/email/gallery/kit.ts";
import { beside, cover, half, mast, open, timeline } from "../../design/email/gallery/scenes.ts";
import { sitePhoto, tallPhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because we completed a project together.";
const HI = "Hi {{first_name|there}},";
const PHOTO = "handshake" as const;
/** The satisfaction score, 0 to 10, as Client NPS asks it. */
const SCORE = "answer.q.how_likely_are_you_to";

/** For agencies: a finished project. Only a happy client is asked for a quote; an unhappy one gets a person first. */
export const TESTIMONIAL: Recipe = {
  key: "project-testimonial",
  name: "Finished project to testimonial",
  who: "Agencies",
  line: "A satisfaction score, a quote from happy clients and a review for everyone else",
  linked: "agency.client-nps",
  starts: [
    { kind: "list", name: "Finished projects" },
    { kind: "event", name: "project.completed" },
  ],
  clients: true,
  again: 60,
  stops: [],
  style: "fieldnotes",
  photo: PHOTO,
  emails: [
    {
      key: "score",
      subject: "Your project is complete, and thank you",
      preheader: "One score and one comment, whenever you have a minute.",
      to: "form",
      make: () =>
        parts(
          cover("Thank you for the work together", { tag: "Project complete", lead: "One score and one comment, whenever you have a minute.", go: "Rate the project", photo: PHOTO }),
          say(`${HI} your project is finished, and it took your time and decisions as well as ours. Thank you. We'd like to know how it went from your side, and a low score helps us as much as a high one.`),
          note("Your handover", "[Handover details]"),
          foot(WHY),
        ),
    },
    {
      key: "quote",
      subject: "Two sentences from you, if you're willing",
      preheader: "You approve every word before anyone sees it.",
      make: () =>
        parts(
          mast("Client story"),
          open("Your words,", "on our website", { lead: `${HI} thank you for the high score. If you're willing, a few words from you would help someone who is deciding whether to work with us.` }),
          steps("Three points to choose from", [
            ["The situation before", "What was slow, costly or unclear before."],
            ["The result", "A number helps, if you can share one."],
            ["The way we worked", "What you would tell a colleague about us."],
          ]),
          beside(tallPhoto("designer-smiling-desk"), "Two sentences", "A reply is enough, and we'll tidy it up. You approve every word before it appears. If you'd rather not, that's completely fine.", true),
          act("Tell us on a short call", "If it's easier to say than to write, we'll take notes and send you a draft."),
          foot(WHY),
        ),
    },
    {
      key: "review",
      subject: "A closing review of your project",
      preheader: "What went well, what didn't and what's still open.",
      make: () =>
        parts(
          half("Anything left to settle", tallPhoto("people-talking-coffee"), { tag: "Closing review", lead: "Twenty minutes to put right anything that's still open.", go: "Schedule the review" }),
          say(`${HI} before we close the project, we'd like to know what you expected and didn't get. If you'd rather not have a call, a reply works just as well.`),
          checks("Covered in 20 minutes", ["Open points from the handover", "What we should do differently next time", "Questions from people who joined late"]),
          foot(WHY),
        ),
    },
    {
      key: "next",
      subject: "Your results since the project ended",
      preheader: "A short look at the numbers, six weeks on.",
      make: () =>
        parts(
          mast("Six weeks on"),
          open("Results", "since the handover", { lead: `${HI} the work has now been in use for about six weeks, long enough to show what it changed for you. We'd like to look at the numbers together and make sure it's still earning its place.` }),
          framed(sitePhoto("printed-charts-phones"), "wide"),
          timeline("A short results call", [
            ["First", "Results", "Before and after, side by side"],
            ["Then", "Upkeep", "What needs attention, and who looks after it"],
            ["Last", "Next priorities", "What would help you most now"],
          ]),
          act("Schedule a results call", "If all is well and you're busy, a one-line reply is just as good."),
          foot(WHY),
        ),
    },
  ],
  steps: [
    { mail: "score" },
    { formWithin: 7, sent: [], late: [] },
    { days: 1 },
    {
      when: [{ field: SCORE, op: "gte", value: 9 }],
      yes: [{ mail: "quote" }],
      no: [{ when: [{ field: SCORE, op: "lte", value: 6 }], yes: [{ alert: "Low satisfaction score: call this client today" }], no: [] }, { mail: "review" }],
    },
    { days: 34 },
    { mail: "next" },
  ],
  blanks: { "Handover details": "Files, passwords and the guide are in your shared folder. Support is included for 30 days." },
};
