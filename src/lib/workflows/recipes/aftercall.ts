import { act, details, foot, items, parts, say, sign } from "../../design/email/gallery/kit.ts";
import { card, cover, half, mast, open, pull, timeline } from "../../design/email/gallery/scenes.ts";
import { sitePhoto, tallPhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because we spoke on a call.";
const HI = "Hi {{first_name|there}},";
const PHOTO = sitePhoto("people-talking-across");

/** For any B2B team: the two weeks after a good first call, when the buyer has to convince people who weren't on it. */
export const AFTER_CALL: Recipe = {
  key: "after-sales-call",
  name: "After the sales call",
  who: "Any B2B team",
  line: "The next steps, a summary to forward, two references and an easy way to answer",
  starts: [
    { kind: "list", name: "Sales calls" },
    { kind: "event", name: "call.completed" },
  ],
  clients: true,
  again: 30,
  stops: ["booked"],
  style: "meridian",
  photo: PHOTO,
  emails: [
    {
      key: "next",
      subject: "Thank you for your time on the call",
      preheader: "What happens next, and a way to reach us in between.",
      make: () =>
        parts(
          cover("What happens next", { tag: "After our call", lead: "Three steps, at the pace that suits your team.", go: "Schedule the next call", photo: PHOTO }),
          say(`${HI} thank you for the time, and for being open about how things work today. If we left a question unanswered, reply to this email and you'll have an answer.`),
          timeline("From here", [
            ["Now", "Open questions", "Answered by reply, without another meeting"],
            ["Next", "Price and terms", "In writing, so you can share them"],
            ["Then", "The people who decide", "One call, with everyone's questions at once"],
          ]),
          foot(WHY),
        ),
    },
    {
      key: "forward",
      subject: "A short summary for colleagues who weren't there",
      preheader: "Written to be forwarded, so you don't have to explain it all.",
      make: () =>
        parts(
          mast("For your colleagues"),
          open("The short version,", "ready to forward", { lead: `${HI} someone will probably ask you what the call was about. This is written for them, so you can simply pass it on.` }),
          card({
            bar: "In short",
            rows: [
              ["What it does", "[What you sell]"],
              ["Usual result", "[Usual result]"],
              ["Usual cost", "[Usual cost]"],
              ["Time to start", "[Time to start]"],
            ],
          }),
          act("Bring a colleague to a call", "They can ask us directly, and you can sit back."),
          foot(WHY),
        ),
    },
    {
      key: "references",
      subject: "Two customers you can call",
      preheader: "They'll tell you what we're like to work with, without us there.",
      make: () =>
        parts(
          half("A second opinion", tallPhoto("people-shaking-hands"), { tag: "References", lead: "From people who once sat where you're sitting." }),
          say(`${HI} we'd say good things about ourselves, so here are two people who don't have to. Ask them what went wrong, too.`),
          details("Happy to talk", [
            ["First", "[First reference]"],
            ["Second", "[Second reference]"],
          ]),
          act("Ask us for an introduction", "We'll put you in touch, and then stay out of it."),
          foot(WHY),
        ),
    },
    {
      key: "answer",
      subject: "Where things stand: one word is enough",
      preheader: "Yes, later or no. Each one helps, and none needs a reason.",
      make: () =>
        parts(
          mast("Your decision"),
          open("One word", "is enough", { lead: `${HI} two weeks is no time at all when several people have to agree. I'd just like to know whether to keep going, wait or leave you in peace.` }),
          items("Any of these, by reply", [
            ["target", "Yes", "We'll send two times for the next call"],
            ["calendar", "Later", "Add a month, and we'll write to you then"],
            ["flag", "No", "We'll close it here, and thank you for looking"],
          ]),
          pull("A no is a perfectly good answer, and it saves us both a few emails."),
          act("Choose a time to talk"),
          sign("", "[Your name]", "[Your role]"),
          foot(WHY),
        ),
    },
  ],
  steps: [
    { mail: "next" },
    { days: 3 },
    { mail: "forward" },
    { days: 4 },
    { mail: "references" },
    { days: 6 },
    { alert: "Two weeks since the call and no next meeting: a personal note helps" },
    { mail: "answer" },
  ],
  blanks: {
    "What you sell": "Order tracking for food suppliers",
    "Usual result": "Half as many calls about late orders",
    "Usual cost": "From $900 a month, setup included",
    "Time to start": "Two weeks from signing",
    "First reference": "Priya Nair, Head of Operations at Northwind",
    "Second reference": "Tom Becker, Finance Director at Contoso",
    "Your name": "Sam Ortiz",
    "Your role": "Account Executive",
  },
};
