// Results: how a campaign, email or post did, the week at a glance, where forms lose people and where sign-ups come from.

import type { Def } from "./shared.ts";

export const RESULTS: Def[] = [
  {
    slug: "how-did-it-do",
    title: "How did it do",
    group: "results",
    speed: "quick",
    result: "Report",
    ready: true,
    tools: [
      "list_campaigns",
      "get_campaign",
      "list_emails",
      "email_results",
      "social_results",
      "remember",
    ],
    description:
      'Says how a campaign, email or post did against its goal, what worked, and one thing to do next. Use it when someone says "how did it do", "results", "how\'s the campaign going", "did my email work" or "numbers on". Do not use it for the week across everything (use Weekly digest).',
    starter: "How did ",
    body: `The number against the goal first, then what drove it, then one next step.

## When to use
- After a send, a post or during a campaign.

## When not to use
- A look across everything this week: use Weekly digest.

## What you have
- list_campaigns and get_campaign: a campaign's goal, sign-ups in all, by source and by day, from form fills carrying its tag.
- list_emails and email_results: each email's sends, opens, clicks, bounces and unsubscribes.
- social_results: posts' reach and engagement over 7, 30 or 90 days, when social is connected.
- remember: keep a lesson.

## Steps
1. Find what they mean. A campaign: get_campaign. An email: email_results. A post: social_results.
2. Lead with the number against the goal ("212 of 300 sign-ups, 71%, with 9 days left").
3. Name the best source and the weakest, with their numbers.
4. Give one thing to do next, tied to a number.
5. When something clearly worked or didn't, keep it with remember (kind lesson), like "LinkedIn threads brought 3x the sign-ups of X posts".

## Hard calls
- No goal set: compare with the last similar campaign or email.
- A source isn't connected: say so in one line and go on.
- Too early (under a day since a send): say the numbers will move and give them anyway.

## Output
Three lines (the number, the sources, the next step), then a small table when there are several pieces.`,
  },
  {
    slug: "weekly-digest",
    title: "Weekly digest",
    group: "results",
    speed: "quick",
    result: "Report",
    ready: false,
    tools: [
      "workspace_numbers",
      "form_overview",
      "visitor_feed",
      "list_campaigns",
      "social_results",
    ],
    description:
      'One short read of the last 7 days against the 7 before: sign-ups, emails sent and opened, the best form and email, new companies on the site, and campaigns that need someone. Use it when someone says "weekly report", "this week", "digest", "how are we doing" or "Monday update". Do not use it for one campaign (use How did it do).',
    starter: "How did this week go?",
    body: `Five numbers with their change, and what needs someone.

## When to use
- The start of the week, or any time someone asks how things are going overall.

## When not to use
- One campaign or email: use How did it do.

## What you have
- workspace_numbers, form_overview, visitor_feed, list_campaigns, social_results.

## Steps
1. Read the last 7 days and the 7 before.
2. Sign-ups, emails sent, open rate, the best form, the best email, new companies on the site.
3. Campaigns with tasks past due or pieces waiting for approval.

## Hard calls
- A number that moved more than 30%: give the reason when a tool shows one.

## Output
Five lines, each a number and its change, then Needs you.`,
  },
  {
    slug: "where-people-stop",
    title: "Where people stop",
    group: "results",
    speed: "quick",
    result: "Answer",
    ready: false,
    tools: ["form_overview", "form_results", "get_form", "edit_form"],
    description:
      'Finds the field or page where people give up on a form and suggests the change most likely to lift fills. Use it when someone says "people don\'t finish my form", "drop-off", "why so few fills" or "form conversion". Do not use it to build a new form (use Build a lead form).',
    starter: "Where do people stop on ",
    body: `The worst step in a form, with its numbers, and one change to try.

## When to use
- A form gets views but few fills.

## When not to use
- A new form: use Build a lead form.

## What you have
- form_overview, form_results (drop by field and page), get_form, edit_form.

## Steps
1. form_results for the form.
2. Name the step where most people leave, with its numbers.
3. One change: remove the field, make it optional, move it after the email, or split the page.
4. Offer to make the change.

## Hard calls
- Under 100 views: say there isn't enough yet.

## Output
The worst step with numbers, and the change.`,
  },
  {
    slug: "which-source-brings-sign-ups",
    title: "Which source brings sign-ups",
    group: "results",
    speed: "quick",
    result: "Answer",
    ready: false,
    tools: [
      "form_results",
      "get_campaign",
      "visitor_feed",
      "workspace_numbers",
    ],
    description:
      'Ranks where sign-ups come from (each campaign tag, social network, search, AI answers, direct) over 30 or 90 days, and says where to put more effort. Use it when someone says "where do leads come from", "best channel", "attribution" or "is LinkedIn working". Do not use it for one campaign\'s results (use How did it do).',
    starter: "Where do my sign-ups come from?",
    body: `Sources ranked by sign-ups, with one place to put more effort.

## When to use
- Deciding where to spend time next.

## When not to use
- One campaign: use How did it do.

## What you have
- form_results by utm_source and utm_campaign, get_campaign, visitor_feed, workspace_numbers.

## Steps
1. Count sign-ups by source over 30 days (90 when there are under 50).
2. Rank them. Untagged fills are "Not tagged", never spread across the others.
3. Say where to put more effort, with the number behind it.

## Hard calls
- Most fills untagged: say links need tags first.

## Output
A short ranked list and one recommendation.`,
  },
];
