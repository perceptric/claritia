import { act, band, checks, details, foot, framed, items, parts, say, steps, title, top } from "../../design/email/gallery/kit.ts";
import { sitePhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because you completed our scorecard.";
const HI = "Hello {{first_name|there}},";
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
      preheader: "The five areas behind your score, and what each one shows.",
      make: () =>
        parts(
          top("Scorecard result"),
          title("The five areas behind your score", `${HI} thank you for completing the scorecard. A higher score means the company runs with less help from its founder.`),
          framed(PHOTO, "wide"),
          items("Areas measured", [
            ["coins", "Spending approval", "Who can say yes to a cost"],
            ["users", "Largest customer", "Who holds the relationship"],
            ["chart", "New sales", "What happens while the founder is away"],
            ["page", "Written processes", "What a new person could follow"],
            ["calendar", "Time away", "The longest absence in the past year"],
          ]),
          act("Reserve a results review"),
          foot(WHY),
        ),
    },
    {
      key: "customer",
      subject: "A first change: your largest customer",
      preheader: "Three steps to share the relationship with a manager.",
      make: () =>
        parts(
          band("Your largest customer", { left: true, lead: "You told us this relationship depends on the founder alone. It is the first thing we would change." }),
          say(`${HI} the customer should gain a contact, and lose nothing. Three steps are usually enough.`),
          steps(null, [
            ["Choose the manager", "Someone the customer has already met, or will meet soon."],
            ["Hold two meetings together", "The founder opens the first. The manager leads the second."],
            ["Move the daily contact", "Requests go to the manager, and the founder joins once a quarter."],
          ]),
          act("Reserve a results review"),
          foot(WHY),
        ),
    },
    {
      key: "process",
      subject: "A first change: one written process",
      preheader: "One critical task, documented well enough to hand over.",
      make: () =>
        parts(
          top("First change"),
          title("One task, written down", `${HI} your answers show relationships that are already shared. The next step is a task only the founder performs today.`),
          checks("Parts of a finished process", ["One named owner, who is not the founder", "Each step in the order it happens", "The limits for a decision without approval", "A date for the first run without the founder"]),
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
          top("Results review"),
          title("A plan from your result", `${HI} a short review turns the score into a list of changes, in the right order.`),
          details("The review", [
            ["Length", "30 minutes"],
            ["Who attends", "The founder and one manager"],
            ["What you receive", "[Review deliverable]"],
          ]),
          act("Reserve a results review"),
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
