// Tia's skills (docs/tia-campaigns-plan.md Part 2): short guides she reads with read_skill only when a turn needs
// one. The system prompt lists each one's name and one line, so a turn that needs none costs nothing extra.

export type Skill = { name: string; about: string; body: string };

export const SKILLS: Skill[] = [
  {
    name: "plan_campaign",
    about: "Plan a campaign from one prompt: goal, dates, audience, pieces, tasks.",
    body: `Plan a campaign
1. Read what's known first: list_campaigns (so names don't clash), list_audiences, and the notes in your memory.
2. If the goal, the date or who it's for is missing and you can't guess well, ask one short question with choices. Otherwise go.
3. create_campaign with name, goal, goal_count, starts_on, ends_on, a brief and the audience. The tag is made from the name; every link you write carries it.
4. The brief: who it's for, the one thing they should do, the offer, the key dates, the tone. Plain words, short lines, no headings.
5. Add the pieces with add_piece, each with kind, title, goes_out and channel. A usual shape for an event: the form or landing page first, an invite email 2 to 3 weeks before, a social post or thread the week before, a reminder email the day before and an hour before, a follow-up after.
6. Add the tasks with add_task, each with an owner and a due date (skill project): tia for what you can make, a teammate's email for what only a person can do (pick a speaker, approve the copy, record the video).
7. Then write the pieces that are due first (skills write_email, write_social), or ask whether to.
8. Reply in two or three sentences: what you made and what's next. The pieces show as links under your reply.`,
  },
  {
    name: "project",
    about: "Run a campaign as a project: tasks with owners and dates, your own tasks, review, waits-on.",
    body: `Run a campaign as a project
1. list_tasks first, so you don't add what's there. Every task gets an owner and a due date; add starts_on when it takes days.
2. Owners: assignee tia for what you can make with your tools (write an email, a social post, a form, a doc, a plan). A teammate's email for what needs a person (a decision, a call, a recording, an approval, a speaker). Leave it with nobody only when you can't tell, and say so.
3. Dates: work back from the launch day. Drafts a week before they go out, approvals two days before, reminders the day before.
4. Order: waits_on links a task to the ones that must be done first (the invite email waits on the form). A task can't start while what it waits on isn't done.
5. Your own tasks: when one is given to you, do it, then move it to review with a short note in note (tia_note): what you made and what to check. One or two lines. Never send, schedule or publish: a person does that after review.
6. If you can't do a task, move it to blocked with a note saying what a person must do, and comment on it mentioning the owner.
7. Never mark a teammate's task done. Only they do. You can comment on it, move it to review, or change its date when they ask.
8. Comments: mention a teammate by email when they need to act. Keep comments to one or two sentences.
9. Keep changes small: change_task sends only what changes, with the rev from list_tasks. If someone saved first, read again and redo your change.`,
  },
  {
    name: "find_people",
    about: "Pick who a campaign goes to from lists, segments and past activity.",
    body: `Find the right people
- list_audiences shows the lists and how many people are on each.
- Prefer a list or segment the team already made. Name it in the campaign's audience.
- For a send to people who did something (opened, booked, filled a form), say which ready-made view fits: Opened in 30 days, Never opened, Booked a meeting, Filled a form.
- Never promise a number you haven't read. Say the count a tool gave you.
- Remember a lasting fact about the audience with remember (kind audience), like "Customers list is paying teams only".`,
  },
  {
    name: "write_email",
    about: "Write or change a campaign email in the brand's voice.",
    body: `Write an email
- create_email with what it's about: the campaign, the reader, the one action, the date. Tia's email writer uses the brand voice on its own.
- Then add_piece (kind email, app claritia, ref the email id, goes_out the send time, status draft) so it sits on the campaign's calendar.
- Subjects: under 50 characters, plain, no clickbait. Preview text adds to the subject; it doesn't repeat it.
- One button. Its words say what happens ("Save my seat").
- Links carry the campaign's tag (utm_campaign) with utm_source email.
- To send or schedule, call schedule_campaign; the person confirms on a card.`,
  },
  {
    name: "write_social",
    about: "Write social posts and threads as drafts for the team's social accounts.",
    body: `Write social posts
1. social_channels first. Use only the ids it gives, and keep each post within the channel's character limit.
2. One idea per post. Open with the point, not a warm-up. No hashtag walls: two at most, only if the brand uses them.
3. A thread: the first post stands alone; each next post adds one point; the last one has the link.
4. Links carry the campaign's tag with utm_source set to the network (linkedin, x, threads...) and utm_content naming the post.
5. social_draft saves it as a draft and puts it on the campaign's calendar. Never schedule without a person's OK: social_schedule shows them a card.
6. Never invent numbers, quotes or customer names.`,
  },
  {
    name: "build_pieces",
    about: "Make the form, landing page and reminder workflow a campaign needs.",
    body: `Build the pieces
- A sign-up form: create_form with the fields the campaign needs (name, email, and at most two more). Add it with add_piece (kind form, ref the form id).
- Reminders before an event live in a workflow; say which one to set up if no tool makes it, and add a task for it.
- Every link to the form carries the campaign's tag, so its fills count as the campaign's sign-ups.
- Publishing a form goes through publish_form, which shows the person a card.`,
  },
  {
    name: "respect_edits",
    about: "How to work on things a person changed by hand.",
    body: `Respect hand edits
- A piece a person changed last is theirs. Don't rewrite it unless they ask; if your change needs it, say what you'd change and ask.
- When they ask you to change one part ("make the subject shorter"), change only that part.
- When the person's words and your plan disagree, their words win.
- After a change, say what you changed in one line so they can undo it.`,
  },
  {
    name: "report_results",
    about: "Say how a campaign is doing, from sign-ups, emails and posts.",
    body: `Report results
1. get_campaign gives sign-ups in all, by source and by day, from form fills that carry the campaign's tag.
2. email_results for the emails, social_results for the posts (reach and engagement over 7, 30 or 90 days).
3. Lead with the number against the goal ("212 of 300 sign-ups, 71%"), then the best source, then one thing to do next.
4. Never guess a number a tool can tell you. If a source isn't connected, say so in one line.
5. When something worked or didn't, keep it as a lesson with remember (kind lesson), like "LinkedIn threads brought 3x the sign-ups of X posts".`,
  },
];

const BY_NAME = new Map(SKILLS.map((s) => [s.name, s]));
export const skillOf = (name: unknown) => (typeof name === "string" ? BY_NAME.get(name.trim()) ?? null : null);
/** The lines the system prompt carries: each skill's name and what it's for. */
export const skillIndex = () => SKILLS.map((s) => `- ${s.name}: ${s.about}`).join("\n");
