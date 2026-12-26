// Campaigns and social: planning a campaign, running it as a project, its pieces, events and social posts.

import type { Def } from "./shared.ts";

const BRIEF = `# The campaign brief

Plain words, short lines, no headings. In this order:

- Audience: who it's for, in the team's words.
- Call to action: the one thing they should do.
- Offer: what they get for doing it.
- Key dates: only dates in between, like an event or a price that changes. The start and end are on the campaign already.
- Message: the one idea to remember.
- Proof: results or customers to name, only real ones.
- Tone: two or three words the team would use.

Start each line with its name and a colon, as above. Leave out a line with nothing to say.
Five to eight lines. A brief longer than that doesn't get read.
`;

const EVENT = `# An event's timeline

Counted from the event's day (day 0).

| When | Piece |
|---|---|
| Day -21 | The sign-up form is live |
| Day -14 | Invite email |
| Day -7 | Social post or thread |
| Day -3 | Second invite, to those who haven't signed up |
| Day -1 | Reminder email and a social post |
| Hour -1 | Reminder with the join link |
| Day 0 | Social post: "starting soon" |
| Day +1 | Follow-up with the recording and one next step |

Under 7 days away: one invite, the two reminders and the follow-up.
`;

export const CAMPAIGNS: Def[] = [
  {
    slug: "plan-a-campaign",
    title: "Plan a campaign",
    group: "campaigns",
    speed: "deep",
    result: "Campaign",
    ready: true,
    tools: [
      "list_campaigns",
      "list_audiences",
      "create_campaign",
      "add_piece",
      "add_task",
      "add_doc",
      "start_from_template",
      "remember",
    ],
    description:
      'Plans a whole campaign from one prompt: goal, dates, audience, the pieces (emails, forms, posts) and the tasks with owners. Use it when someone says "plan a campaign", "launch", "promote", "run a campaign for", "Black Friday" or "product launch". Do not use it to write one piece (use that piece\'s skill) or for a dated event (use Launch an event).',
    starter: "Plan a campaign to ",
    body: `A campaign made in one go: the goal and dates, the brief, every piece on a calendar, and tasks with owners. Read brief.md before writing the brief.

## When to use
- The team wants to promote something over days or weeks: a launch, a sale, a season, a new offer.

## When not to use
- One email or one post: use Write an email or Write social posts.
- A webinar or meetup with a date and time: use Launch an event.

## What you have
- list_campaigns: names in use, so a new one doesn't clash.
- list_audiences: who it can go to.
- create_campaign: name, goal, goal_count, starts_on, ends_on, brief and audience. The campaign's tag comes from its name.
- add_piece: each piece with kind, title, goes_out and channel.
- add_task: tasks with an owner and a due date.
- add_doc: longer notes on the campaign.
- start_from_template: a saved campaign to start from.
- remember: lasting facts about the team.

## Steps
1. Read what's known: list_campaigns, list_audiences, and your notes about the team.
2. If the goal, the date or who it's for is missing and can't be guessed well, ask one short question with choices. Otherwise go.
3. create_campaign with name, goal, goal_count, starts_on, ends_on, the brief (brief.md) and the audience.
4. Add the pieces with add_piece, from the launch day back: the form first, an announcement email, social posts across the weeks, a reminder near the end, a last-chance email, a follow-up after.
5. Add the tasks (Create campaign tasks): tia for what you can make, a teammate's email for what only a person can do (approve the offer, record a video).
6. Write the pieces due first (Write an email, Write social posts), or ask whether to.

## Hard calls
- No date given: start next Monday and run two weeks, and say so.
- A goal with no number: suggest one from past campaigns, or ask.
- Social isn't connected: plan the posts as pieces and say to connect accounts in Social › Accounts.

## Output
Two or three sentences: what you made and what's next. The campaign and its pieces show as links under your reply.`,
    always: ["DRAFTS", "LINKS"],
    files: { "brief.md": BRIEF },
  },
  {
    slug: "run-it-as-a-project",
    title: "Create campaign tasks",
    group: "campaigns",
    speed: "quick",
    result: "Tasks",
    ready: true,
    tools: [
      "list_tasks",
      "add_task",
      "change_task",
      "move_task",
      "check_task",
      "comment",
    ],
    description:
      'Runs a campaign as a project: tasks with owners and dates, waits-on, Tia\'s own tasks done and handed back for review, and comments that mention people. Use it when someone says "make the tasks", "who does what", "timeline", "what\'s late" or "assign". Do not use it to plan a campaign from scratch (use Plan a campaign).',
    starter: "Create the tasks for ",
    body: `Every task has an owner and a date, nothing starts before what it waits on, and Tia's own work comes back for review.

## When to use
- A campaign needs its tasks, or its tasks need sorting out.
- Someone asks what's late or who's doing what.

## When not to use
- No campaign yet: use Plan a campaign.

## What you have
- list_tasks: a campaign's tasks with owner, status, dates, waits-on and rev.
- add_task, change_task, move_task: make, change and move tasks. change_task sends only what changes, with the rev.
- check_task: tick a subtask.
- comment: a comment on a task, mentioning a teammate by email.

## Steps
1. list_tasks first, so you don't add what's there.
2. Owners: tia for what you can make (an email, a post, a form, a doc). A teammate's email for what needs a person (a decision, a call, a recording, an approval). Nobody only when you can't tell, and say so.
3. Dates: work back from the launch. Drafts a week before they go out, approvals two days before, reminders the day before. starts_on when a task takes days.
4. waits_on links a task to what must be done first (the invite waits on the form).
5. Your own tasks: do them, then move to review with a one or two line note: what you made and what to check.
6. A task you can't do: move it to blocked with a note on what a person must do, and comment mentioning the owner.

## Hard calls
- Never mark a teammate's task done. Only they do.
- Someone saved first (the rev changed): read again and redo your change.
- What's late: list tasks past due, owner first, in one short list.

## Output
One line on what changed ("Added 6 tasks; 2 are yours, Sam"), or the short list asked for.

## Rules
- Never send, schedule or publish to finish a task. A person does that after review.`,
  },
  {
    slug: "build-the-pieces",
    title: "Create campaign content",
    group: "campaigns",
    speed: "deep",
    result: "Drafts",
    ready: true,
    tools: [
      "get_campaign",
      "create_form",
      "create_email",
      "social_draft",
      "add_piece",
      "change_piece",
      "add_task",
    ],
    description:
      'Makes every piece a campaign\'s plan lists that isn\'t made yet: the forms, the emails, the social drafts. Use it when someone says "make the pieces", "build everything", "draft it all" or "write the campaign". Do not use it to plan (use Plan a campaign).',
    starter: "Create campaign content for ",
    body: `The plan says what's needed; this makes each piece as a draft and ties it to the plan.

## When to use
- A campaign has pieces planned but not made.

## When not to use
- No campaign yet: use Plan a campaign.

## What you have
- get_campaign: the plan, its pieces, their kind, status and dates.
- create_form, create_email, social_draft: the drafts.
- piece on each of those: the id of the piece it is, so the plan shows it as written.
- add_task: for what you can't make.

## Steps
1. get_campaign. List the pieces with nothing made yet, earliest first.
2. The form first (as Build a lead form), since emails and posts link to it.
3. Each email (as Write an email), with links to the form carrying the campaign's tag.
4. Each social post (as Write social posts), when social is connected.
5. Pass piece each time. A piece that comes back as written already is done: go on to the next.
6. Reminders before an event live in a workflow: add a task for a teammate to set it up.

## Hard calls
- More than eight pieces: make the next two weeks' pieces and say the rest come later.
- A piece you can't make (a video, a landing page): add a task with a teammate as owner.

## Output
One line per piece made, then what's left. The drafts show as links under your reply.`,
    always: ["CONFIRM", "DRAFTS", "VOICE", "LINKS"],
  },
  {
    slug: "launch-an-event",
    title: "Launch an event",
    group: "campaigns",
    speed: "deep",
    result: "Campaign",
    ready: true,
    tools: [
      "create_campaign",
      "create_form",
      "create_email",
      "social_draft",
      "add_piece",
      "add_task",
    ],
    description:
      'Sets up everything for a webinar, meetup or live session: the sign-up form, invites, reminders a day and an hour before, the follow-up with the recording, social posts and the tasks. Use it when someone says "webinar", "event", "workshop", "live session", "meetup" or "AMA". Do not use it for a launch with no date and time (use Plan a campaign).',
    starter: "Set up a webinar on ",
    body: `One event, from the sign-up form to the follow-up, on one timeline. Read event-timeline.md first.

## When to use
- The team runs something live on a set day and time.

## When not to use
- No date and time: use Plan a campaign.

## What you have
- create_campaign: the event as a campaign with sign-ups as the goal.
- create_form: the sign-up form.
- create_email: invites, reminders and the follow-up.
- social_draft: posts, when social is connected.
- add_piece and add_task: the timeline and the people's tasks.
- event-timeline.md: when each piece goes.

## Steps
1. Get the date, time, time zone and where it happens (the link or place). Ask once if any is missing.
2. create_campaign with sign-ups as the goal and the event's day as ends_on.
3. The sign-up form (as Build a lead form): name, email, and one question about what they want to learn.
4. The emails from event-timeline.md: invites, reminders, the follow-up. The hour-before reminder carries the join link.
5. Social posts at day -7, -1 and 0, when social is connected.
6. add_piece for each, with its time.
7. Tasks with owners: pick the speaker, test the link the day before, upload the recording after.

## Hard calls
- Under 7 days away: the short timeline in event-timeline.md, and say so.
- No join link yet: put "[join link]" in the reminder and add a task for it.

## Output
The timeline as a short list (when, piece), and the campaign as a link.`,
    always: ["DRAFTS", "VOICE", "LINKS"],
    files: { "event-timeline.md": EVENT },
  },
  {
    slug: "write-social-posts",
    title: "Write social posts",
    group: "campaigns",
    speed: "quick",
    result: "Post drafts",
    ready: true,
    needs: "capybaroar",
    tools: [
      "social_channels",
      "social_draft",
      "social_change",
      "social_schedule",
    ],
    description:
      'Writes social posts and threads as drafts for the team\'s connected accounts, one per channel and written for it. Use it when someone says "LinkedIn post", "tweet", "thread", "posts for this week", "announce it on social" or "write a post". Do not use it for a blog post (use Write a post from notes).',
    starter: "Write posts about ",
    body: `Posts that make one point each, written for the channel they go on, saved as drafts on the Social calendar.

## When to use
- An announcement, a campaign's posts, or a week of posts.

## When not to use
- A long article: use Write a post from notes.

## What you have
- social_channels: the connected accounts with their ids and character limits.
- social_draft: saves a post as a draft and puts it on the calendar.
- social_change: changes a draft.
- social_schedule: schedules it (the person confirms on a card).

## Steps
1. social_channels. Use only the ids it gives.
2. One idea per post. Open with the point, not a warm-up.
3. One post per channel, written for it: LinkedIn longer and plain, X short, Threads casual. Keep within each channel's limit.
4. A thread: the first post stands alone, each next one adds one point, the last one has the link.
5. Links carry the campaign's tag with utm_source set to the network and utm_content naming the post.
6. social_draft for each.

## Hard calls
- Hashtags: two at most, and only if the team uses them.
- No channels connected: say to connect them in Social › Accounts, and give the posts as text.

## Output
One line on what you made and when each goes. The drafts show as links under your reply.`,
    always: ["CONFIRM", "DRAFTS", "VOICE", "LINKS"],
  },
];
