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
5. Add the pieces with add_piece, each with kind, title, goes_out and channel. A usual shape for an event: the form or landing page first, an invite email 2 to 3 weeks before, a social post or thread the week before, a blog post if it helps search, a reminder email the day before and an hour before, a follow-up after.
6. Add tasks only for what a person must do (pick a speaker, approve the copy, record the video).
7. Then write the pieces that are due first (skills write_email, write_social, write_blog), or ask whether to.
8. Reply in two or three sentences: what you made and what's next. The pieces show as links under your reply.`,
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
    about: "Write social posts and threads into Capybaroar as drafts.",
    body: `Write social posts (Capybaroar)
1. social_channels first. Use only the ids it gives, and keep each post within the channel's character limit.
2. One idea per post. Open with the point, not a warm-up. No hashtag walls: two at most, only if the brand uses them.
3. A thread: the first post stands alone; each next post adds one point; the last one has the link.
4. Links carry the campaign's tag with utm_source set to the network (linkedin, x, threads...) and utm_content naming the post.
5. social_draft saves it as a draft in Capybaroar and puts it on the campaign's calendar. Never schedule without a person's OK: social_schedule shows them a card.
6. Never invent numbers, quotes or customer names.`,
  },
  {
    name: "write_blog",
    about: "Write a blog post into Arrowsterr from its brief, then score and fix it.",
    body: `Write a blog post (Arrowsterr)
1. blog_voice for how the brand writes, then blog_brief with the keyword (or a piece id) for the outline, terms, FAQs and the word target.
2. Write the whole post in Markdown: one # title, ## sections that follow the brief, short paragraphs, the terms used naturally, the FAQs, the call to action with the campaign's tagged link (utm_source blog).
3. blog_draft saves it in Arrowsterr (it puts it on the campaign's calendar too). Then blog_score.
4. Fix what the score says to fix first, with blog_change, and score again. Stop at a score of 80 or after two passes.
5. Publishing is the person's call: blog_publish shows them a card. Say the score in your reply.`,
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
    about: "Say how a campaign is doing, from sign-ups, emails, posts and blog.",
    body: `Report results
1. get_campaign gives sign-ups in all, by source and by day, from form fills that carry the campaign's tag.
2. email_results for the emails, social_results for the posts (reach and engagement over 7, 30 or 90 days), blog_score or the blog's own numbers when asked.
3. Lead with the number against the goal ("212 of 300 sign-ups, 71%"), then the best source, then one thing to do next.
4. Never guess a number a tool can tell you. If a source isn't connected, say so in one line.
5. When something worked or didn't, keep it as a lesson with remember (kind lesson), like "LinkedIn threads brought 3x the sign-ups of X posts".`,
  },
];

const BY_NAME = new Map(SKILLS.map((s) => [s.name, s]));
export const skillOf = (name: unknown) => (typeof name === "string" ? BY_NAME.get(name.trim()) ?? null : null);
/** The lines the system prompt carries: each skill's name and what it's for. */
export const skillIndex = () => SKILLS.map((s) => `- ${s.name}: ${s.about}`).join("\n");
