import { act, band, checks, foot, framed, items, note, parts, say, steps, title, top } from "../../design/email/gallery/kit.ts";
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
          top("Project complete"),
          title("Thank you for the work together", `${HI} the project is finished, and we would like to know how it went from your side. A low score is as useful to us as a high one.`),
          framed(PHOTO, "wide"),
          note("Your handover", "[Handover details]"),
          act("Rate the project"),
          foot(WHY),
        ),
    },
    {
      key: "quote",
      subject: "A short quote about our work",
      preheader: "Two sentences in a reply are enough.",
      make: () =>
        parts(
          band("Your words, on our website", { left: true, lead: "Thank you for the high score." }),
          say(`${HI} new clients trust the people who have worked with us more than anything we write. Two sentences in a reply to this email would mean a lot.`),
          steps("Three points to choose from", [
            ["The situation before", "What was slow, costly or unclear."],
            ["The result", "A number helps, if you can share one."],
            ["The way we worked", "What you would tell a colleague about us."],
          ]),
          act("Record it on a short call", "We write it up, and you approve every word before it appears."),
          foot(WHY),
        ),
    },
    {
      key: "review",
      subject: "A closing review of your project",
      preheader: "What went well, what did not and what is still open.",
      make: () =>
        parts(
          top("Closing review"),
          title("Anything left to settle", `${HI} before we file the project away, we would like to hear what you expected and did not get.`),
          checks("Covered in 20 minutes", ["Open points from the handover", "What we should have done differently", "Questions from people who joined late"]),
          act("Schedule the closing review", "A reply to this email works just as well."),
          foot(WHY),
        ),
    },
    {
      key: "next",
      subject: "Your results since the project ended",
      preheader: "A short look at the numbers, six weeks on.",
      make: () =>
        parts(
          top("Six weeks on"),
          title("Results since the handover", `${HI} by now the work has been in use long enough to show what it changed. We would like to look at the numbers with you.`),
          items("Points to look at", [
            ["chart", "Results", "Before and after, side by side"],
            ["list", "Upkeep", "What needs attention, and who does it"],
            ["flag", "Next priorities", "What would make the largest difference now"],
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
