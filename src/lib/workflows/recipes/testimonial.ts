import { act, checks, foot, framed, note, parts, say, steps } from "../../design/email/gallery/kit.ts";
import { beside, cover, half, mast, open, timeline } from "../../design/email/gallery/scenes.ts";
import { sitePhoto, tallPhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because we completed a project together.";
const HI = "Hello {{first_name|there}},";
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
      subject: "Your project is complete: a short review",
      preheader: "One score and one comment. It takes a minute.",
      to: "form",
      make: () =>
        parts(
          cover("Thank you for the work together", { tag: "Project complete", lead: "One score and one comment. It takes a minute.", go: "Rate the project", photo: PHOTO }),
          say(`${HI} the project is finished, and we would like to know how it went from your side. A low score is as useful to us as a high one.`),
          note("Your handover", "[Handover details]"),
          foot(WHY),
        ),
    },
    {
      key: "quote",
      subject: "A short quote about our work",
      preheader: "Two sentences in a reply are enough.",
      make: () =>
        parts(
          mast("Client story"),
          open("Your words,", "on our website", { lead: `${HI} thank you for the high score. New clients trust the people who have worked with us more than anything we write.` }),
          steps("Three points to choose from", [
            ["The situation before", "What was slow, costly or unclear."],
            ["The result", "A number helps, if you can share one."],
            ["The way we worked", "What you would tell a colleague about us."],
          ]),
          beside(tallPhoto("designer-smiling-desk"), "Two sentences", "A reply to this email is enough. You approve every word before it appears.", true),
          act("Record it on a short call"),
          foot(WHY),
        ),
    },
    {
      key: "review",
      subject: "A closing review of your project",
      preheader: "What went well, what did not and what is still open.",
      make: () =>
        parts(
          half("Anything left to settle", tallPhoto("people-talking-coffee"), { tag: "Closing review", lead: "Twenty minutes before we file the project away.", go: "Schedule the review" }),
          say(`${HI} we would like to hear what you expected and did not get. A reply to this email works just as well.`),
          checks("Covered in 20 minutes", ["Open points from the handover", "What we should have done differently", "Questions from people who joined late"]),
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
          open("Results", "since the handover", { lead: `${HI} by now the work has been in use long enough to show what it changed. We would like to look at the numbers with you.` }),
          framed(sitePhoto("printed-charts-phones"), "wide"),
          timeline("A short results call", [
            ["First", "Results", "Before and after, side by side"],
            ["Then", "Upkeep", "What needs attention, and who does it"],
            ["Last", "Next priorities", "What would make the largest difference now"],
          ]),
          act("Schedule a results call"),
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
