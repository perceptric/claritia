import { act, foot, items, note, parts, say } from "../../design/email/gallery/kit.ts";
import { card, cover, half, mast, open } from "../../design/email/gallery/scenes.ts";
import { sitePhoto, tallPhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because we had a meeting planned.";
const HI = "Hello {{first_name|there}},";
const PHOTO = sitePhoto("woman-desk-phone");

/** For any B2B team: someone who did not join a meeting. Short, and without blame. */
export const MISSED: Recipe = {
  key: "missed-meeting",
  name: "Missed meeting rebooking",
  who: "Any B2B team",
  line: "Three short notes with a new time, ending when one is booked",
  starts: [
    { kind: "list", name: "Missed meetings" },
    { kind: "event", name: "meeting.missed" },
  ],
  clients: true,
  again: 14,
  stops: ["booked"],
  style: "dusk",
  photo: PHOTO,
  emails: [
    {
      key: "today",
      subject: "A new time for our meeting",
      preheader: "Days fill up. Choose any time that suits you better.",
      make: () =>
        parts(
          half("A new time, whenever it suits", tallPhoto("woman-desk-phone"), { tag: "Our meeting", lead: "15 minutes covers the essentials." }),
          say(`${HI} we missed each other, and that happens to everyone. Any open time in the calendar is yours.`),
          card({
            bar: "Our meeting",
            status: "New time needed",
            big: "Any open time is yours",
            rows: [
              ["Length", "15 or 30 minutes"],
              ["Who joins", "You, or a colleague in your place"],
            ],
            go: "Choose a new time",
          }),
          foot(WHY),
        ),
    },
    {
      key: "agenda",
      subject: "What we planned to cover",
      preheader: "The agenda, in case a colleague should join instead.",
      make: () =>
        parts(
          mast("Our meeting"),
          open("The agenda", "we prepared", { lead: `${HI} it is still ready, and so are we. If someone else is the better person for this, please forward it to them.` }),
          items("Meeting agenda", [
            ["chat", "Your situation", "What you have today, and what should change"],
            ["target", "Our suggestion", "[Meeting topic]"],
            ["flag", "Next steps", "A clear yes, no or later"],
          ]),
          act("Choose a new time"),
          foot(WHY),
        ),
    },
    {
      key: "written",
      subject: "The same answers, in writing",
      preheader: "If a meeting is not the right way, a reply works too.",
      make: () =>
        parts(
          cover("Answers without a meeting", { tag: "In writing", lead: "Not everything needs a call." }),
          say(`${HI} reply with your main question, and [Meeting host] will answer it in writing.`),
          note("Our last note", "We will not write about this meeting again. The calendar stays open."),
          act("Choose a new time"),
          foot(WHY),
        ),
    },
  ],
  steps: [{ mail: "today" }, { days: 2 }, { mail: "agenda" }, { days: 6 }, { alert: "Missed meeting not rebooked after a week" }, { mail: "written" }],
  blanks: { "Meeting topic": "A plan for your three warehouses", "Meeting host": "Dana Reed" },
};
