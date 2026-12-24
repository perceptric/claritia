// Outlines written by hand to the two email skills, for some of the briefs: the score's own test uses them, and
// `scripts/email-writer-check.ts --samples` draws them, so the parts and the score can be checked without a key.

import type { ComposePart } from "../../src/lib/design/email/compose.ts";

export const SAMPLES: Record<string, { subject: string; preheader: string; reason?: string; parts: ComposePart[] }> = {
  "bakery-hours": {
    subject: "Sundays, 8 to 1, starting March 7",
    preheader: "The cinnamon buns come out of the oven at 9.",
    parts: [
      { kind: "hero", look: "color", title: "We're open Sundays now", lead: "Starting March 7, from 8 to 1.", button: "Get directions" },
      { kind: "photo", photo: "cafe-room" },
      { kind: "text", paragraphs: ["You've asked for this for a while, usually while holding the last loaf.", "So we're setting the alarm. Bread is ready when the door opens, and the coffee is on before that."] },
      { kind: "note", title: "Worth getting up for", text: "The cinnamon buns come out at 9. They smell like a good decision, and they go fast." },
      { kind: "sign", text: "See you Sunday. Slippers are fine.", name: "[Your name]" },
    ],
  },
  "shop-sale": {
    subject: "20% off everything until Sunday night",
    preheader: "Bowls, tea towels and the rest, with the code LINEN20.",
    parts: [
      { kind: "hero", look: "huge", title: "20% off", lead: "Everything in the shop, this weekend.", button: "Shop the sale", note: "Ends Sunday at midnight" },
      { kind: "photo", photo: "blue-plates" },
      { kind: "rows", heading: "A good place to start", items: [{ title: "Bowls", text: "Deep enough for soup, wide enough for pasta.", right: "$24" }, { title: "Tea towels, set of two", text: "They get softer every time you wash them.", right: "$28" }] },
      { kind: "code", code: "LINEN20", text: "Paste it at checkout before Sunday at midnight." },
    ],
  },
  "gym-challenge": {
    subject: "12 classes in 30 days. Are you in?",
    preheader: "Our April challenge is free, and it starts April 1.",
    parts: [
      { kind: "photo", photo: "gym-class" },
      { kind: "hero", look: "center", title: "The April challenge", lead: "Come to 12 classes in 30 days. It's free for members and starts April 1." },
      { kind: "stats", color: true, items: [{ number: "12", label: "classes" }, { number: "30", label: "days" }, { number: "Free", label: "for members" }] },
      { kind: "steps", heading: "How it works", items: [{ title: "Tell us you're in", text: "One tap, and we'll keep count for you." }, { title: "Take any class", text: "Every class counts, the slow ones too." }, { title: "Finish and get the T-shirt", text: "We only give it to people who make it to 12." }] },
      { kind: "button", label: "Count me in" },
      { kind: "split", photo: "yoga-sunset", title: "Worried about your knees?", text: "Stretch counts. Plenty of people get through a challenge on Stretch and stubbornness.", flip: true },
    ],
  },
  "agency-results": {
    subject: "April: 118 leads from search, and one flop",
    preheader: "Leads cost $38 each. Here's what worked and what we stopped.",
    parts: [
      { kind: "hero", eyebrow: "April report", title: "Search did the heavy lifting" },
      { kind: "number", number: "$38", text: "is what each new lead cost you in April." },
      { kind: "chart", heading: "Where the leads came from", items: [{ label: "Search ads", value: "118" }, { label: "Email", value: "57" }, { label: "Social", value: "37" }] },
      { kind: "note", title: "What didn't work", text: "The video ad flopped, so we've paused it. We'd sooner tell you now than hide it in a chart." },
      { kind: "text", heading: "What's next", paragraphs: ["Search earned more budget, and that's where we'd like the video money to go. Reply with a yes and we'll move it this week."] },
      { kind: "button", label: "View the full report" },
      { kind: "sign", name: "[Your name]" },
    ],
  },
  "house-open": {
    subject: "14 Fern Street is open on Saturday",
    preheader: "Come between 1 and 3 pm, and look for the pear tree.",
    parts: [
      { kind: "hero", look: "center", title: "Come and see 14 Fern Street", lead: "The door's open on Saturday. You don't need to book." },
      { kind: "photo", photo: "house-porch" },
      { kind: "event", title: "Open house", when: "Saturday, May 15, 1 to 3 pm", where: "14 Fern Street. Park on Alder.", button: "Tell me you're coming" },
      { kind: "photos", photos: ["house-living", "kitchen-lemons"] },
      { kind: "list", heading: "Worth a look while you're there", items: ["The original oak stairs. Try the third step.", "The new roof, so that's one job done.", "The big pear tree out back."] },
      { kind: "sign", text: "Can't make Saturday? Reply and we'll find a time.", name: "[Your name]" },
    ],
  },
  "advisor-letter": {
    subject: "One idea for your scheduling day",
    preheader: "Let the shift leads approve swaps, and see what comes back.",
    parts: [
      { kind: "text", paragraphs: ["Hi Dana,", "Thank you for yesterday. You said scheduling eats about a day a week, and that stayed with me.", "Here's the one idea I promised: let the shift leads approve swaps themselves. Most of that day sounds like small yeses that wait for you."] },
      { kind: "note", title: "A small way to try it", text: "Select one shift lead and let them approve swaps for two weeks. If nothing breaks, hand it to the others." },
      { kind: "button", label: "Select a time to talk" },
      { kind: "sign", text: "Reply with what I've missed. You know the place better than I do.", name: "[Your name]" },
    ],
  },
};
