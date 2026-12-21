// Sample data for the Blog demo (docs/blog-plan.md): a workspace's posts, its teammates, its CMS sites and the draft
// Tia writes from notes. Replaced by the real tables once the demo is approved.

import type { DocJson } from "@/lib/campaigns/shape";
import type { CmsSite, Post } from "@/lib/blog/post";

const text = (t: string) => ({ type: "text", text: t });
const p = (t: string) => ({ type: "paragraph", content: [text(t)] });
const h2 = (t: string) => ({
  type: "heading",
  attrs: { level: 2 },
  content: [text(t)],
});
const ul = (items: string[]) => ({
  type: "bulletList",
  content: items.map((i) => ({ type: "listItem", content: [p(i)] })),
});
const doc = (...content: object[]): DocJson => ({ type: "doc", content });

export const BRAND = "Momos";
export const MEMBERS = [
  { id: "m1", label: "Mai Tran" },
  { id: "m2", label: "Sam Rivera" },
  { id: "m3", label: "Lena Park" },
];

export const SITES: CmsSite[] = [
  {
    id: "wp",
    kind: "wordpress",
    name: "WordPress",
    site: "momos.com",
    connected: true,
  },
  {
    id: "wf",
    kind: "webflow",
    name: "Webflow",
    site: "learn.momos.com",
    connected: true,
  },
  { id: "hs", kind: "hubspot", name: "HubSpot", site: "", connected: false },
  { id: "sh", kind: "shopify", name: "Shopify", site: "", connected: false },
  { id: "gh", kind: "ghost", name: "Ghost", site: "", connected: false },
  { id: "fr", kind: "framer", name: "Framer", site: "", connected: false },
];

export const POSTS: Post[] = [
  {
    id: "p1",
    title: "The 3-question content audit",
    description:
      "A content audit should end in decisions, not a spreadsheet. Three questions to ask, and the ten pages to start with.",
    slug: "three-question-content-audit",
    tags: ["Content", "Founders"],
    authors: ["m1"],
    date: "2026-12-14",
    status: "published",
    published: {
      cms: "wp",
      url: "momos.com/blog/three-question-content-audit",
    },
    updated: "2026-12-14T10:00:00Z",
    body: doc(
      p(
        "Most content audits start with a spreadsheet of every page on the site. Three weeks later the sheet is done and nothing on the site has changed.",
      ),
      p(
        "An audit is only worth doing if it ends in decisions: what to keep, what to fix and what to write next. It comes down to three questions.",
      ),
      h2("What's working?"),
      p(
        "Find the ten pages that bring the most signups. Not the most traffic, the most signups. They tell you what buyers came looking for.",
      ),
      h2("What's stale?"),
      p(
        "Open each of those ten and check the dates, the screenshots and the prices. Fix what's wrong before you write anything new.",
      ),
      h2("What's missing?"),
      p(
        "Read your last twenty sales calls. Every question a buyer asked that no page answers is your next post.",
      ),
    ),
  },
  {
    id: "p2",
    title: "How we cut our signup form to four fields",
    description:
      "We dropped seven fields from our demo form and signups rose by a third. Here's what we kept, what we cut and how we still route every lead.",
    slug: "signup-form-four-fields",
    tags: ["Forms", "Conversion"],
    authors: ["m2", "m1"],
    date: "2026-12-28",
    status: "scheduled",
    published: null,
    updated: "2026-12-19T15:20:00Z",
    body: doc(
      p(
        "Our demo form had eleven fields. People filled the first three and left.",
      ),
      h2("What we kept"),
      ul([
        "Work email",
        "Company size",
        "What you want to fix",
        "When you want to start",
      ]),
      p(
        "Everything else, from the phone number to the job title, we now learn after the call or from the email domain.",
      ),
    ),
  },
  {
    id: "p3",
    title: "Lead scoring without a data team",
    description: "Score leads on what they do on your site, not on guesses.",
    slug: "lead-scoring-without-a-data-team",
    tags: ["Visitors", "Sales"],
    authors: ["m3"],
    date: null,
    status: "draft",
    published: null,
    updated: "2026-12-20T09:05:00Z",
    body: doc(
      p("A pricing page visit is worth more than ten blog reads. Start there."),
    ),
  },
  {
    id: "p4",
    title: "What 1 million welcome emails taught us",
    description:
      "Send it within five minutes, ask for one thing and say what happens next. The three habits behind welcome emails that get opened and clicked.",
    slug: "welcome-emails-lessons",
    tags: ["Email", "Content"],
    authors: ["m1", "m3"],
    date: "2026-11-30",
    status: "published",
    published: {
      cms: "wf",
      url: "learn.momos.com/blog/welcome-emails-lessons",
    },
    updated: "2026-11-30T08:00:00Z",
    body: doc(
      p(
        "Welcome emails are the most opened emails most teams send, and the most wasted.",
      ),
    ),
  },
];

/** What the notes chip puts in the box, and the post Tia writes from it. */
export const SAMPLE_NOTES = `Teams keep asking why their welcome emails get ignored. Turn my notes into a post, in our voice:
- send it within 5 minutes, not the next morning
- one ask, not five links
- say what happens next`;

export const DRAFT: Pick<
  Post,
  "title" | "description" | "slug" | "tags" | "body"
> = {
  title: "Your welcome email has five minutes",
  description:
    "Most welcome emails are sent too late, ask for too much and leave people guessing. Three fixes that take an afternoon and lift every email after it.",
  slug: "welcome-email-five-minutes",
  tags: ["Email", "Onboarding"],
  body: doc(
    p(
      "Someone just gave you their email. For the next five minutes they remember why. By tomorrow morning, you're one more sender in a crowded inbox.",
    ),
    p(
      "Most welcome emails miss that window, and then ask for five things at once. Here's how to fix both in an afternoon.",
    ),
    h2("Send it while they still care"),
    p(
      "Send the welcome email the moment someone signs up. Waiting for the morning batch costs you the one moment they're already thinking about you.",
    ),
    h2("Ask for one thing"),
    p(
      "Pick the one step that matters most, book a call or finish setup, and make it the only button. Five links read as homework, so people do none of them.",
    ),
    h2("Say what happens next"),
    p(
      "Tell them what's coming and when: the next email on Thursday, a check-in after their first week. People open what they expect.",
    ),
    ul([
      "Send within five minutes",
      "One ask, one button",
      "Say what's next and when",
    ]),
  ),
};

/** Tia's shorter first line for "Tighten the intro". */
export const TIGHTER_INTRO =
  "Someone just gave you their email, and for five minutes they remember why.";
