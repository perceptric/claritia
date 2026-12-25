// Email: one-off emails, series that follow up, and getting them opened.

import type { Def } from "./shared.ts";

const CHECKLIST = `# Before an email goes out

Each line is Pass or Fix.

## The top
- Subject under 60 characters, not in capitals, no "RE:" or "FWD:" tricks.
- Preview text set, and it adds to the subject instead of repeating it.
- From name is a person or the brand, the same as last time.

## The body
- The point is in the first two lines.
- One button, and its words say what happens.
- Every link works and carries the campaign's tag.
- Pictures have alt text; the email still makes sense with pictures off.
- Names and merge fields have a fallback ("there" when there's no first name).

## The foot
- The team's postal address.
- An unsubscribe link.

## Who and when
- The audience is the one meant, and its count is what the team expects.
- Not to a list where many people haven't opened in 90 days without saying so.
- Not sent in the middle of the night where most readers are.
`;

const SUBJECTS = `# Subject lines

## What works
- Plain and specific: what's inside, in the reader's words. "Your March numbers" beats "Big news!".
- Short: under 50 characters shows whole on a phone.
- A number when there is one: "3 changes to your plan".
- A name the reader knows: the product, an event, a person on the team.
- A question only when the reader would ask it themselves.

## What to avoid
- All capitals, more than one "!", emoji, "Free", "Act now", "Last chance" unless it's true.
- Teasers that hide what's inside.
- The same opening word as the last three emails.

## Testing
- Test two subjects at a time, on at least 1,000 people each, and judge by clicks when opens are unreliable.
`;

export const EMAIL: Def[] = [
  {
    slug: "write-an-email",
    title: "Write an email",
    group: "email",
    speed: "quick",
    result: "Email draft",
    ready: true,
    tools: [
      "list_emails",
      "list_audiences",
      "create_email",
      "change_email",
      "send_test",
      "schedule_campaign",
      "add_piece",
    ],
    description:
      'Writes or changes one email in the brand\'s voice: subject, preview text, body and one button. Use it when someone says "write an email", "draft an announcement", "email my list about", "newsletter this week" or "rewrite this subject". Do not use it for a series that follows up over days (use Welcome workflow or Re-engage inactive subscribers).',
    starter: "Write an email about ",
    body: `One email with one job: the reader knows in two lines what it's about and what to do.

## When to use
- An announcement, update, invite, offer or newsletter.
- Changing an email that exists: its subject, its length, its tone.

## When not to use
- Several emails over days or weeks: that's a workflow (Welcome workflow, Re-engage inactive subscribers).
- Checking a finished email: use Pre-send check.

## What you have
- create_email: a new email from a brief. The email writer knows the brand's voice, how each kind of email works and how to lay it out. It sees only what you pass in about.
- change_email: change an email's words, looks, subject or preview. Pass the exact change, with any new words or dates.
- list_emails: recent emails, so a new one doesn't repeat the last.
- list_audiences: who it can go to, with counts.
- send_test: sends a copy to the person (a card first).
- schedule_campaign: sends or schedules it (a card first).
- add_piece: inside a campaign, puts the email on the campaign's calendar.

## Steps
1. Get clear on three things: the reader, the one action, the date. Ask one question only when the action is unknown.
2. list_emails, so the subject and opening don't repeat the last send.
3. Look for the best true detail in what they said or in your notes: the dish, the date, what a customer asked for. That's what makes the email theirs.
4. create_email with a full brief in about: the person's own words, the kind of email (offer, invite, letter), who gets it, the one step and where it goes, every date, price and code, the tone they like, and what's still unknown. For an email that exists, change_email with only the change they asked for.
5. Read back what the writer says. Tell the person each blank to fill in, like [price].
6. Inside a campaign, pass piece: the id of the email on the plan. One that isn't planned gets add_piece with kind email, the send time and the email's id as ref.
7. Offer a test to the person's own address, and to schedule it when they're happy.

## Hard calls
- Two actions in one email: pick the main one for the button and put the other as a line near the end.
- "Make it go viral" or "make it pop": write it plain and specific; say nothing about virality.
- They changed the email by hand: change only what they ask now.
- They gave you almost nothing ("write something nice for our customers"): write a short letter around what the business does, and ask in your reply what news to add.
- They want several versions: make one, then offer a second that takes a different idea.

## Output
The email as a link under your reply, and one line on the choice you made ("Subject leads with the date, since it's an invite").`,
    always: ["CONFIRM", "DRAFTS", "VOICE", "LINKS"],
  },
  {
    slug: "check-before-sending",
    title: "Pre-send check",
    group: "email",
    speed: "quick",
    result: "Checklist",
    ready: true,
    tools: ["list_emails", "list_audiences", "change_email", "send_test"],
    description:
      'Checks an email before it goes out: subject and preview, links and tags, the button, the footer and unsubscribe, the audience and the send time. Gives a short Pass or Fix list. Use it when someone says "check this email", "is it ready", "before I send", "review my email" or "anything wrong with this". Do not use it to write the email (use Write an email).',
    starter: "Check my email ",
    body: `A short, honest pass over one email before it goes out. Read checklist.md first and go through it in order.

## When to use
- An email is written and about to be scheduled or sent.

## When not to use
- The email isn't written yet: use Write an email.

## What you have
- list_emails: the email, its subject, preview, audience and when it's set to go.
- list_audiences: the audience's count.
- change_email: fix what the person asks you to fix.
- send_test: a copy to the person (a card first).
- checklist.md: every line to check.

## Steps
1. Find the email with list_emails. If several match, ask which.
2. Read checklist.md with use_skill (file checklist.md).
3. Go through each line. Mark it Pass or Fix, and for Fix say exactly what's wrong.
4. Check the audience's count with list_audiences and say it.
5. Offer to fix the Fix lines (change_email), then a test send.

## Hard calls
- You can't see something (whether a link works): say "Check by hand" instead of Pass.
- Everything passes: say "Ready to send" and nothing else.

## Output
A list, one line per check: Pass, Fix (what to change) or Check by hand. "Ready to send" only when every line passes.

## Rules
- Never send or schedule from this skill. A person does, after the check.`,
    always: ["CONFIRM"],
    files: { "checklist.md": CHECKLIST },
  },
  {
    slug: "welcome-workflow",
    title: "Welcome workflow",
    group: "email",
    speed: "deep",
    result: "Workflow draft",
    ready: false,
    tools: [
      "list_forms",
      "list_audiences",
      "list_workflows",
      "get_workflow",
      "create_workflow",
      "change_workflow",
      "create_email",
      "change_email",
      "publish_workflow",
    ],
    description:
      'Builds the emails new sign-ups get in their first two weeks as one workflow: when each goes, what each says, and when to stop. Use it when someone says "welcome email", "onboarding emails", "new subscriber series", "what do new sign-ups get" or "nurture new leads". Do not use it for one email (use Write an email) or for people who went quiet (use Re-engage inactive subscribers).',
    starter: "Create a welcome series for ",
    body: `Four emails over ten days that turn a sign-up into someone who knows what to do next.

## When to use
- New sign-ups get nothing, or one email and silence.

## When not to use
- One email: use Write an email. People who went quiet: use Re-engage inactive subscribers.

## What you have
- list_workflows, get_workflow, create_workflow, change_workflow, publish_workflow, list_forms, list_audiences, create_email.

## Steps
1. list_workflows. If a welcome exists, read it and say what's weak before making another.
2. Find the trigger: which form or list people join.
3. Usually four emails: right away, day 2, day 5, day 10. Stop when they buy, book or reply.
4. create_workflow from words, then write each email: thanks and what was promised; the one thing to do first; a how-to (a customer story only if the team's notes have one); the offer.
5. Leave it a draft. Going live goes through publish_workflow, on a card.

## Hard calls
- No form or list to start from: start on the main list and say so.
- No customer stories: never invent one.

## Output
A timeline (day, subject), the workflow as a link, and what to check first.`,
    always: ["CONFIRM", "DRAFTS", "VOICE", "LINKS"],
  },
  {
    slug: "win-back-the-quiet-ones",
    title: "Re-engage inactive subscribers",
    group: "email",
    speed: "deep",
    result: "Segment and workflow",
    ready: false,
    tools: [
      "audience_stats",
      "find_people_in",
      "save_segment",
      "create_workflow",
      "create_email",
      "tag_people",
      "publish_workflow",
    ],
    description:
      'Finds people who stopped opening and builds a short win-back series that tags those who still don\'t respond, so they can be left out. Use it when someone says "re-engage", "win back", "inactive subscribers", "people who stopped opening" or "sunset". Do not use it to just clean a list (use Clean a list).',
    starter: "Re-engage contacts who ",
    body: `Three emails to people who went quiet, then a clean line between those who came back and those who didn't.

## When to use
- A big share of the list hasn't opened in months.

## When not to use
- A one-off cleanup: use Clean a list.

## What you have
- audience_stats, find_people_in, save_segment, create_workflow, create_email, tag_people, publish_workflow.

## Steps
1. Quiet means no open in 90 days and on the list over 120 (180 and 200 for monthly senders).
2. Count them, then save_segment (a card).
3. Three emails: "Still want these?" with a one-click stay; the best thing sent lately; "Last one", then tag quiet and stop.
4. Leave it a draft; going live is a card.

## Hard calls
- Quiet people over 40% of the list: send to them in batches of 1,000 a day and say why.

## Output
The count, the segment and the workflow as links.`,
    always: ["CONFIRM", "DRAFTS", "VOICE"],
  },
  {
    slug: "fix-low-opens",
    title: "Improve open rates",
    group: "email",
    speed: "quick",
    result: "Causes and subject lines",
    ready: true,
    tools: ["list_emails", "email_results", "list_audiences", "change_email"],
    description:
      'Finds why emails aren\'t opened (subjects, send times, list health) and suggests the fixes that matter most, with new subject lines to try. Use it when someone says "opens are low", "nobody opens", "improve open rate", "better subject lines" or "test the subject". Do not use it for clicks inside an email (use Write an email to change the body).',
    starter: "Improve my open rates ",
    body: `The two causes that matter most, with their numbers, and five subject lines for the next send. Read subject-lines.md before writing subjects.

## When to use
- Open rates fell, or are lower than the team wants.
- Someone wants better subject lines.

## When not to use
- People open but don't click: that's the email's body. Use Write an email.

## What you have
- list_emails: recent sends with subject, audience and when they went.
- email_results: each email's opens, clicks, bounces and unsubscribes.
- list_audiences: list sizes.
- change_email: put a new subject on a draft, or add a second version to test.
- subject-lines.md: what works and what to avoid.

## Steps
1. list_emails for the last ten sends, then email_results for each.
2. Compare the three best and three worst by open rate: subject length and words, day and hour sent, audience.
3. Name the two causes the numbers point to, each with its numbers ("Your three Monday 7am sends averaged 18%; the Thursday 10am ones 31%").
4. Read subject-lines.md (use_skill, file subject-lines.md).
5. Write five subject lines for the next email.
6. Offer to put two of them on the next draft as an A/B test.

## Hard calls
- Opens look high but clicks are tiny: Apple Mail opens inflate the count. Say opens can't be trusted here and judge by clicks.
- Fewer than five sends: say there isn't enough to compare and give subject lines only.
- One list gets far lower opens than the rest: say that list needs cleaning (Clean a list, when it's ready).

## Output
Two causes with numbers, then five subject lines, then the offer to test.`,
    files: { "subject-lines.md": SUBJECTS },
  },
];
