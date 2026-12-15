// Post templates (docs/transactional-newsletter-v4-plan.md K3): the New post picker offers Blank, the team's saved
// templates (emails of kind 'template', saved from a post's ⋯ menu) and the 12 starters below. A starter is only
// blocks: the newsletter's brand kit gives every template its colors and fonts when it's built. "Save as template"
// keeps the words, or only the layout with each part's words swapped for a short stand-in.

import { newEmailId, newSection, newWidget, readEmailDoc, type Block, type EmailDoc } from "../design/email/doc.ts";

export type Starter = { id: string; name: string; subject: string; preheader: string; blocks: () => Block[] };

const id = newEmailId;
const p = (html: string): Block => ({ id: id(), type: "text", html });
const BIG = 2;
const SMALL = 3;
const LINKS = 5;
const h = (text: string, level: typeof BIG | typeof SMALL = BIG): Block => ({ id: id(), type: "heading", text, level });
const quote = (text: string, cite?: string): Block => ({ id: id(), type: "quote", text, ...(cite ? { cite } : {}) });
const list = (items: string[], ordered = false): Block => ({ id: id(), type: "list", items, ordered });
const line = (): Block => ({ id: id(), type: "divider" });
const button = (label: string, url = "https://example.com"): Block => ({ id: id(), type: "button", label, url, align: "left" });
const link = (title: string, note: string) => `<p><a href="https://example.com"><b>${title}</b></a><br>${note}</p>`;
const widget = (kind: string, props: Record<string, unknown>): Block => {
  const b = newWidget(kind);
  return b.type === "widget" ? { ...b, props: { ...b.props, ...props } } : b;
};

export const STARTERS: Starter[] = [
  {
    id: "essay",
    name: "Essay",
    subject: "A title that makes one promise",
    preheader: "One line on why it matters now",
    blocks: () => [p("<p>Open with a moment, a question or a surprising fact.</p>"), h("The idea"), p("<p>Say the main idea in plain words. Then back it up.</p>"), quote("A line worth sharing goes here."), h("What it means for you"), p("<p>Close with what the reader can do or think about next.</p>")],
  },
  {
    id: "roundup",
    name: "Roundup with 5 links",
    subject: "5 things worth your time this week",
    preheader: "The best links, read so you don't have to",
    blocks: () => [p("<p>Here's what caught my eye this week.</p>"), p(Array.from({ length: LINKS }, (_, i) => link(`Link ${i + 1}`, "One or two lines on why it's worth a click.")).join("")), p("<p>See you next week.</p>")],
  },
  {
    id: "digest",
    name: "Weekly digest",
    subject: "This week: the short version",
    preheader: "What happened, what's next",
    blocks: () => [h("This week"), list(["The biggest news in one line", "A number that stood out", "Something we shipped or learned"]), line(), h("Coming up"), p("<p>What readers can look forward to.</p>"), line(), h("One more thing"), p("<p>A tip, a quote or a small win.</p>")],
  },
  {
    id: "interview",
    name: "Interview Q&A",
    subject: "A conversation with a guest",
    preheader: "What they learned, in their own words",
    blocks: () => [p("<p>A short intro: who they are and why you asked them.</p>"), h("Your first question?", SMALL), p("<p>Their answer.</p>"), h("Your second question?", SMALL), p("<p>Their answer.</p>"), quote("The best line from the talk.", "Guest name"), h("Your last question?", SMALL), p("<p>Their answer.</p>")],
  },
  {
    id: "product",
    name: "Product update",
    subject: "New: what changed and why",
    preheader: "Three updates you'll notice right away",
    blocks: () => [p("<p>Here's what's new this month.</p>"), h("The big one"), p("<p>What it does and who it's for.</p>"), button("Try it"), h("Smaller fixes", SMALL), list(["A fix people asked for", "Something faster", "Something easier"]), p("<p>Reply and tell us what you'd like next.</p>")],
  },
  {
    id: "announcement",
    name: "Announcement",
    subject: "Big news",
    preheader: "The short version is in the first line",
    blocks: () => [h("Say the news in one line"), p("<p>Why it matters and what changes for the reader.</p>"), button("Learn more"), p("<p>Questions? Just reply.</p>")],
  },
  {
    id: "event",
    name: "Event invite",
    subject: "You're invited",
    preheader: "Save your seat",
    blocks: () => [h("Join us"), p("<p>What the event is, who it's for, and what you'll get from it.</p>"), list(["When: the date and time", "Where: the place or the link", "Cost: free"]), widget("countdown", { label: "Until doors open" }), button("Save my seat")],
  },
  {
    id: "reading",
    name: "Curated reading list",
    subject: "What I'm reading",
    preheader: "A few pieces worth saving",
    blocks: () => [p("<p>A short note on this week's theme.</p>"), h("Read", SMALL), p(link("A long read", "Why it's worth the time.")), h("Listen", SMALL), p(link("A podcast episode", "The part to skip to.")), h("Watch", SMALL), p(link("A short video", "What it shows."))],
  },
  {
    id: "letter",
    name: "Personal letter",
    subject: "A note from me",
    preheader: "Something I wanted to share",
    blocks: () => [p('<p>Hi {{first_name | "there"}},</p>'), p("<p>Write the way you'd talk to a friend. Share what's on your mind and why.</p>"), p("<p>Talk soon,<br>Your name</p>")],
  },
  {
    id: "tutorial",
    name: "Tutorial with steps",
    subject: "How to do one useful thing",
    preheader: "Done in a few steps",
    blocks: () => [p("<p>What you'll be able to do by the end, and how long it takes.</p>"), h("What you need", SMALL), list(["The first thing", "The second thing"]), h("Steps"), list(["Do the first step.", "Then the next one.", "Check that it worked."], true), p("<p>Stuck? Reply and I'll help.</p>")],
  },
  {
    id: "case",
    name: "Case study",
    subject: "How a customer got a result",
    preheader: "The problem, what they did, the numbers",
    blocks: () => [h("The problem"), p("<p>Where they started and what was in the way.</p>"), h("What they did"), p("<p>The steps they took.</p>"), h("The result"), quote("A line from them about the result.", "Customer name"), button("Read the full story")],
  },
  {
    id: "podcast",
    name: "Podcast episode",
    subject: "New episode: the guest and the topic",
    preheader: "Listen in 30 minutes",
    blocks: () => [p("<p>What this episode is about, in two lines.</p>"), button("Listen now"), h("In this episode", SMALL), list(["The first topic", "The second topic", "The best moment"]), widget("poll", { question: "What should the next episode cover?", answers: ["Option one", "Option two", "Option three"] })],
  },
];

export const starterById = (key: string) => STARTERS.find((s) => s.id === key);

/** A starter's doc: its blocks and the footer, in one section, with the newsletter's own look. */
export function starterDoc(s: Starter): EmailDoc {
  return { ...readEmailDoc({}), sections: [newSection([...s.blocks(), { id: id(), type: "footer" }])] };
}

const LAYOUT_TEXT: Partial<Record<Block["type"], (b: Block) => Block>> = {
  text: (b) => ({ ...b, html: "<p>Write here.</p>" }) as Block,
  heading: (b) => ({ ...b, text: "Heading" }) as Block,
  quote: (b) => ({ ...b, text: "A quote goes here." }) as Block,
  list: (b) => (b.type === "list" ? { ...b, items: b.items.map(() => "A point") } : b),
};

/**
 * The doc a template keeps. Its kit and the email's own colors are left out, so the newsletter's brand applies when a
 * post is made from it. `keepText` false swaps each part's words for a stand-in and keeps the layout.
 */
export function templateDoc(doc: EmailDoc, keepText: boolean): EmailDoc {
  const swap = (b: Block) => (keepText ? b : (LAYOUT_TEXT[b.type]?.(b) ?? b));
  const { email: _cls, ...classes } = doc.classes ?? {};
  const { email: _sty, ...styles } = doc.styles ?? {};
  const { kitId: _kit, ...rest } = doc;
  return { ...rest, classes, styles, sections: doc.sections.map((s) => ({ ...s, columns: s.columns.map((c) => ({ ...c, blocks: c.blocks.map(swap) })) })) };
}
