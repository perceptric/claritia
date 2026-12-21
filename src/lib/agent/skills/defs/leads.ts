// Get leads: forms that turn visitors into leads, things worth an email address, and knowing who's on a list.

import type { Def } from "./shared.ts";

export const LEADS: Def[] = [
  {
    slug: "build-a-lead-form",
    title: "Build a lead form",
    group: "leads",
    speed: "quick",
    result: "Form draft",
    ready: true,
    tools: [
      "list_forms",
      "get_form",
      "create_form",
      "edit_form",
      "set_form_page",
      "publish_form",
    ],
    description:
      'Builds a form that turns visitors into leads: the few fields the team will use, a title that promises something, a button that says what happens and an ending that says what\'s next. Use it when someone says "make a form", "sign-up form", "demo request", "contact form", "waitlist", "lead form" or "get leads from my site". Do not use it to change one field of a form that exists (just change it) or for a long quiz or survey (use Form Studio\'s own Tia).',
    starter: "Build a form for ",
    body: `One short form for one job, ready to share. Fewer fields fill more often, so every field has to earn its place.

## When to use
- The team wants a new way for visitors to raise their hand: a demo, a waitlist, a download, a contact, an event.
- A campaign needs its sign-up form.

## When not to use
- One change to a form that exists ("make phone optional"): get_form and edit_form, no skill needed.
- A quiz, survey or application with many pages: Form Studio's Tia is built for that.

## What you have
- list_forms: every form with its fills, so names don't clash and an existing form for the same job is offered first.
- get_form: one form's fields, pages and ending.
- create_form: a new form from a title, intro, fields, button words and ending. It's a draft until published.
- edit_form and set_form_page: change fields, their order, and the pages.
- publish_form: makes it live. The person confirms on a card.

## Steps
1. list_forms. If a form already does this job, say so and ask whether to change it or make a new one. Wait for the answer.
2. Work out the one thing the form is for: demo, waitlist, download, contact or event. Ask once only when it can't be guessed.
3. Pick the fields. Email always. Name only when a person will reply. At most two more, and only ones the team will use: company size for demos, role for events, what they need for contact forms. Never ask for a phone number unless the team says it calls people.
4. Write the title as the promise ("Get the pricing guide"), a one-line intro, and button words that say what happens ("Send me the guide", "Book my demo"), never "Submit".
5. Write the ending: what happens next and when ("The guide is in your inbox. We'll reply within a day.").
6. create_form with all of it.
7. Reply with the form's link and offer to publish it. publish_form shows the person a card.

## Hard calls
- They ask for ten fields: build the four that matter and list the rest as worth asking later, on the thank-you page or in the first email.
- A demo form for a team that sells self-serve: make it a waitlist or a trial sign-up and say why in one line.
- A form for a campaign: links to it carry the campaign's tag, so its fills count as the campaign's sign-ups.

## Output
Two lines: what you made and the one choice you made for them ("I left phone out: you don't call leads"). The form shows as a link under your reply.

## Tips
- A specific promise beats a generic one: "Get the 12-point launch checklist" fills better than "Subscribe".
- An ending that sets a time ("within a day") cuts follow-up questions.`,
    always: ["CONFIRM", "DRAFTS", "VOICE", "LINKS"],
  },
  {
    slug: "write-a-lead-magnet",
    title: "Write a lead magnet",
    group: "leads",
    speed: "deep",
    result: "Guide, form and email",
    ready: true,
    tools: [
      "list_forms",
      "create_form",
      "create_email",
      "add_doc",
      "add_piece",
    ],
    description:
      'Writes a short guide, checklist or template people get in exchange for their email, plus the form that gives it and the email that delivers it. Use it when someone says "lead magnet", "free guide", "checklist people can download", "something to give for their email" or "gated content". Do not use it for a blog post (use Write a post from notes) or a plain sign-up form (use Build a lead form).',
    starter: "Write a lead magnet for ",
    body: `Three pieces that work together: the thing worth an email address, the form that asks for it, and the email that hands it over.

## When to use
- The team wants more sign-ups and has nothing to offer for them.
- A campaign needs something to give away.

## When not to use
- A blog post anyone can read: use Write a post from notes.
- The team already has the guide and only needs the form: use Build a lead form.

## What you have
- create_form: the form that asks for the email.
- create_email: the email that delivers it.
- add_doc: inside a campaign, the guide itself as a doc on the campaign.
- add_piece: puts the form and email on the campaign's plan.
- Your notes about the team (in your instructions): what they sell, to whom, their words.

## Steps
1. Get clear on the reader and the topic. If either is missing, ask one question with three choices drawn from what you know about the team.
2. Pick the shape. A checklist (10 to 15 items) when the reader does a job often. A one-page guide (5 short sections) when they're learning. A template (parts to fill in) when they make something again and again.
3. Write it. Every item is something the reader can do today, in the team's voice. No filler intro, no "in conclusion".
4. Inside a campaign, add_doc with the guide. Outside one, put the guide in your reply.
5. Build the form as Build a lead form does, with the magnet's name as the promise ("Get the 12-point launch checklist").
6. create_email that delivers it: subject "Your <magnet>", two lines, one button to it.
7. Inside a campaign, add_piece for the form and the email.

## Hard calls
- You know nothing real about the topic from the team's notes: say so, and offer a checklist built from what the team does, never invented expertise.
- They ask for an ebook: make a one-page guide and say a short one gets read; they can grow it later.

## Output
The guide (or its doc), then the form and email as links under your reply, and two lines on what to check before sharing.`,
    always: ["DRAFTS", "VOICE", "LINKS"],
  },
  {
    slug: "find-the-right-people",
    title: "Find the right people",
    group: "leads",
    speed: "quick",
    result: "Audience",
    ready: true,
    tools: ["list_audiences", "remember"],
    description:
      'Picks who an email or campaign goes to from the team\'s lists and segments, and says the count. Use it when someone says "who should get this", "send to people who", "which list", "everyone who opened" or "people who filled". Do not use it to clean a list (use Clean a list).',
    starter: "Who should get ",
    body: `The right audience for a send, picked from what the team already has, with its real count.

## When to use
- Before an email or campaign, to pick who it goes to.
- Someone asks which list or segment fits.

## When not to use
- Cleaning a list (bad addresses, quiet people): use Clean a list.

## What you have
- list_audiences: every list and segment with how many people are on it.
- The ready-made views every team has: Opened in 30 days, Never opened, Filled a form.
- remember: keep a lasting fact about an audience.

## Steps
1. list_audiences.
2. Match the ask to a list or segment that exists. Prefer what the team made over a ready-made view.
3. When the ask is about what people did (opened, filled a form), name the ready-made view that fits.
4. Say the audience and its count, from the tool.
5. When you learn something lasting ("Customers is paying teams only"), keep it with remember (kind audience).

## Hard calls
- Nothing fits: say which is closest and what's different, and that a segment for exactly this can be made in Audiences.
- The ask needs data Claritia doesn't keep (company size with no such field): say so plainly.

## Output
One line: the audience, its count, and why it fits.`,
  },
  {
    slug: "clean-a-list",
    title: "Clean a list",
    group: "leads",
    speed: "quick",
    result: "Cleanup plan",
    ready: false,
    tools: [
      "audience_overview",
      "audience_stats",
      "check_list",
      "list_duplicates",
      "find_people_in",
      "save_segment",
      "tag_people",
    ],
    description:
      'Finds what hurts a list\'s sending (bad and risky addresses, duplicates, people who haven\'t opened in a year) and offers fixes as segments and tags, never deletions. Use it when someone says "clean my list", "list hygiene", "remove inactive", "bounces are high" or "duplicates". Do not use it to pick who gets an email (use Find the right people).',
    starter: "Clean the list ",
    body: `A short health check of one list and at most three fixes.

## When to use
- Bounces or complaints went up, or a list hasn't been looked at in months.

## When not to use
- Picking who gets a send: use Find the right people.

## What you have
- audience_stats, check_list, list_duplicates, find_people_in, save_segment and tag_people.

## Steps
1. audience_stats for the list.
2. check_list for bad, risky, role and dead-domain addresses.
3. list_duplicates for its people.
4. find_people_in for people with no open in 365 days who joined over 90 days ago.
5. Offer at most three fixes: a segment to leave out or win back, a tag for bad addresses, Merge in Audiences for duplicates.

## Hard calls
- Under 200 people and bounces under 2%: say it's healthy.
- Never delete, unsubscribe or block anyone. A person does that in Audiences.

## Output
A short table (issue, people, fix), then the fixes as cards.`,
    always: ["CONFIRM"],
  },
];
