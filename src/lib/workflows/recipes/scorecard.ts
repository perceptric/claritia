import { act, checks, foot, framed, items, parts, say, steps } from "../../design/email/gallery/kit.ts";
import { beside, card, cover, half, mast, open } from "../../design/email/gallery/scenes.ts";
import { sitePhoto, tallPhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because you completed our scorecard.";
const HI = "Hi {{first_name|there}},";
const PHOTO = sitePhoto("presenter-talking-group");

/** For consulting firms: a scorecard result, the one change that fits their answers, and a review of it. */
export const SCORECARD: Recipe = {
  key: "scorecard-review",
  name: "Scorecard results to a call",
  who: "Consulting firms",
  line: "The result explained, a first change chosen by their answers and a review",
  form: "consulting.founder-dependency-scorecard",
  stops: ["booked"],
  style: "atrium",
  photo: PHOTO,
  emails: [
    {
      key: "meaning",
      subject: "Your scorecard result, explained",
      preheader: "What your score is made of, and where it can change.",
      make: () =>
        parts(
          cover("The five areas behind your score", { tag: "Scorecard result", lead: "A higher score means the company runs with less help from its founder.", go: "Reserve a results review", photo: PHOTO }),
          say(`${HI} thank you for completing the scorecard. A low score in any of these areas is a place to start, and nothing to worry about.`),
          items("Areas measured", [
            ["coins", "Spending approval", "Who can say yes to a cost"],
            ["users", "Largest customer", "Who they call first"],
            ["chart", "New sales", "What happens while the founder is away"],
            ["page", "Written processes", "What a new person could follow"],
            ["calendar", "Time away", "The longest absence in the past year"],
          ]),
          foot(WHY),
        ),
    },
    {
      key: "customer",
      subject: "A first change: your largest customer",
      preheader: "Three steps to share the relationship with a manager.",
      make: () =>
        parts(
          mast("First change"),
          open("Your largest customer,", "shared", { lead: `${HI} you told us this relationship rests with the founder alone. That trust is worth protecting, so this is where we'd start: by sharing it with one more person, slowly.` }),
          steps("Three steps", [
            ["Choose the manager", "Someone the customer has already met, or will meet soon."],
            ["Hold two meetings together", "The founder opens the first. The manager leads the second."],
            ["Move the daily contact", "Requests go to the manager, and the founder joins once a quarter."],
          ]),
          beside(tallPhoto("people-shaking-hands"), "Nothing lost", "The customer gains a second person to call, and keeps the one they trust."),
          act("Reserve a results review"),
          foot(WHY),
        ),
    },
    {
      key: "process",
      subject: "A first change: one written process",
      preheader: "One task, written down well enough to hand over.",
      make: () =>
        parts(
          mast("First change"),
          open("One task,", "written down", { lead: `${HI} good news in your answers: your largest customer already knows more than one of you. The next step is a task that only the founder does today.` }),
          framed(sitePhoto("handwritten-notes-beside"), "wide"),
          checks("Parts of a finished process", ["One named owner, other than the founder", "Each step in the order it happens", "What someone can decide without asking", "A date for the first run without the founder"]),
          act("Reserve a results review"),
          foot(WHY),
        ),
    },
    {
      key: "review",
      subject: "Your scorecard: a 30-minute review",
      preheader: "Your result, the first change and a plan for 90 days.",
      make: () =>
        parts(
          half("A plan from your result", tallPhoto("team-talking-around"), { tag: "Results review", lead: "Your score, turned into a short list in the right order." }),
          say(`${HI} you don't have to fix five areas at once. Half an hour with the founder and one manager is enough to agree on the first change, and to leave the rest for later.`),
          card({
            bar: "Results review",
            status: "Open for booking",
            big: "30 minutes",
            sub: "One session",
            rows: [
              ["Who attends", "The founder and one manager"],
              ["What you receive", "[Review deliverable]"],
            ],
            go: "Reserve a results review",
          }),
          foot(WHY),
        ),
    },
  ],
  steps: [
    { alert: "New scorecard result" },
    { mail: "meaning" },
    { days: 3 },
    { when: [{ field: "answer.q.largest_customer_relationship", op: "one_of", value: ["Founder only"] }], yes: [{ mail: "customer" }], no: [{ mail: "process" }] },
    { days: 5 },
    { mail: "review" },
  ],
  blanks: { "Review deliverable": "A written 90-day delegation plan" },
};
