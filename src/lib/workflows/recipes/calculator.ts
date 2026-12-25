import { act, foot, parts, say } from "../../design/email/gallery/kit.ts";
import { card, compare, cover, half, mast, open, tiles } from "../../design/email/gallery/scenes.ts";
import { sitePhoto, tallPhoto } from "./photos.ts";
import type { Recipe } from "./types.ts";

const WHY = "You received this email because you used our website cost calculator.";
const HI = "Hi {{first_name|there}},";
const PHOTO = sitePhoto("designer-smiling-desk");
/** An estimate from which a lead gets its own alert. */
const LARGE = 20_000;

/** For agencies: from a price someone worked out alone to a fixed quote, with larger projects called out. */
export const CALCULATOR: Recipe = {
  key: "calculator-to-quote",
  name: "Price calculator to quote",
  who: "Agencies",
  line: "The estimate explained, a way to spend less and a fixed quote",
  form: "agency.website-cost-calculator",
  stops: ["booked"],
  style: "sprint",
  photo: PHOTO,
  emails: [
    {
      key: "estimate",
      subject: "Your website estimate, and what's in it",
      preheader: "The four parts of the price, and the one that changes it most.",
      make: () =>
        parts(
          cover("The parts of your estimate", { tag: "Website estimate", lead: "Four choices make up the price, and all four can still change.", go: "Turn it into a quote", photo: PHOTO }),
          say(`${HI} thank you for using the calculator. It gives you a fair first number, and this is where that number comes from.`),
          tiles("What you're paying for", [
            ["page", "Pages", "Each one planned, written and built"],
            ["target", "Design", "The part that changes the price most"],
            ["key", "Features", "A store, bookings or logins, priced one by one"],
            ["shield", "Care after launch", "Updates and backups, if you'd like them"],
          ]),
          foot(WHY),
        ),
    },
    {
      key: "stages",
      subject: "The same website, for less at the start",
      preheader: "Two stages, a smaller first bill and an earlier launch.",
      make: () =>
        parts(
          mast("Website estimate"),
          open("The same website,", "in two stages", { lead: `${HI} if the estimate was higher than you hoped, you don't have to choose a lesser website. Many projects go live with the important pages first, and the rest follows.` }),
          compare("All at once", "In two stages", [
            ["At launch", "Every page", "The pages that bring in work"],
            ["First bill", "The full price", "A part of it"],
            ["Later pages", "Decided today", "Decided once you've seen results"],
          ]),
          act("Plan your stages with us", "Bring the estimate. We'll mark what can wait."),
          foot(WHY),
        ),
    },
    {
      key: "quote",
      subject: "From your estimate to a fixed price",
      preheader: "One call, then a quote in writing that doesn't move.",
      make: () =>
        parts(
          half("A price that stays put", tallPhoto("woman-desk-phone"), { tag: "Fixed quote", lead: "An estimate can move. A quote from us doesn't." }),
          say(`${HI} a calculator can't see your current website or ask what it's for. We can, and it takes one call. After that you'll have a price you can take to whoever signs.`),
          card({
            bar: "Quote call",
            status: "Open for booking",
            big: "30 minutes",
            sub: "One call",
            rows: [
              ["Good to have", "Your current website, and two you like"],
              ["What you receive", "[Quote contents]"],
              ["Ready in", "[Quote time]"],
            ],
            go: "Reserve a quote call",
          }),
          say("If the project has moved to later in the year, reply with a month and we'll write to you then."),
          foot(WHY),
        ),
    },
  ],
  steps: [
    { when: [{ field: "answer.q.total", op: "gt", value: LARGE }], yes: [{ alert: "A larger website estimate, over $20,000" }], no: [{ alert: "New website estimate" }] },
    { mail: "estimate" },
    { days: 2 },
    { mail: "stages" },
    { days: 5 },
    { mail: "quote" },
  ],
  blanks: { "Quote contents": "A fixed price, a page list and a launch date", "Quote time": "Three business days" },
};
