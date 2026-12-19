# One way to build: brand, plan, build, check

Status: plan, 19 December 2026.

## The idea

Today each builder has its own long prompt: Form Studio (`src/lib/studio/prompts.ts`, 15 KB), email chat
(`src/lib/design/email/chat.ts`, 25 KB) and Tia (`src/lib/agent/agent.ts`, 10 KB). Each one reads the brand its own way,
and every rule lives inside one big prompt, so the model forgets rules in the middle as prompts grow.

This plan gives Claritia one build pipeline, used everywhere a form, an email or a social post is made: sign-up, New
form, New email, New post, Campaigns and the Tia chat. It copies what Brew (brew.new) does well:

- One brand, read once and used everywhere, kept as two written guides people can edit.
- The AI plans the look before it writes.
- New images made in the brand's style.
- A score before anything sends.

The pipeline is split into small agents with short prompts. Rules live in skills that load only when needed, and in
code checks that can't be skipped.

## What's there today

| Part | Where | What it does |
|---|---|---|
| Quick brand read | `src/lib/studio/site.ts` (`readSite`), `src/lib/brand/quick.ts` | Name and logo, no AI, a few seconds. Runs at sign-up. |
| Form brand read | Studio `look` mode, `BRAND_RULES` in `src/lib/studio/prompts.ts`, `src/lib/brand/sourceSkin.ts` | Plain fetch of the home page and up to 10 style sheets. Opus writes `brand_css` and a profile into `brand_kits.studio_css`. |
| Email brand read | `worker/brandScan.ts` (`scanSite`) | Browser scan for tokens, logo, notes and brief. Used by emails. Forms never use it. |
| Form build | `src/app/api/studio/route.ts`, `CHAT_RULES` | One Opus call writes `form_html` and `form_css`. `guard.ts` adds safety CSS, `check.ts` blocks publish on errors. |
| Email build | `EMAIL_CHAT_SYSTEM`, `compose_email` | Tool calls only, no raw HTML. `checkEmailDesign` fixes what a turn caused. Photos come from a fixed list (`EMAIL_PHOTOS`). |
| Social posts | `src/lib/social`, `write_social` skill | Tia writes drafts into Capybaroar. |
| Skills | `src/lib/agent/skills.ts` | Tia's skills: one-line index in the prompt, the body read with `read_skill`. Only Tia uses them. |
| Sign-up | `src/components/app/Welcome.tsx`, `src/lib/setup.ts` | Team and website, tools, domain, first form (3 templates), invite. Ends on Forms. |

## Part 1. One brand reader

One reader for forms, emails and posts. It replaces the Studio `look` read and the email scan, and keeps the quick read
for the first few seconds.

Steps, each shown live on screen:

1. **Reading your site.** The runner's browser opens the home page plus one more page (pricing, contact or about, found
   from the nav). It takes a full screenshot of each and waits for the page to settle.
2. **Matching your colors and fonts.** Code scores colors from computed styles: background area counts twice, text and
   borders once, buttons, links and brand classes three times, and `theme-color` wins. It drops near-grays, near-black
   and near-white, and merges colors that are close. Roles: primary, accent, ink, muted, surface, hairline. Fonts by
   heading, body and mono, from what the page really uses.
3. **Reading your parts.** Computed styles of the real main button, a field, a heading and body text: corners, padding,
   shadow, weight and size.
4. **Saving your logo and images.** Logo in light and dark versions (inline SVG, then logo image, then touch icon), plus
   6 to 10 site photos saved to Assets. Up to 4 site animations (product video, animated logo) saved as GIFs.
5. **Learning your voice.** Opus gets the screenshots, the facts from steps 2 to 4 and the page text, and writes the two
   guides below. Code-measured facts are given to it as fixed. It doesn't guess colors.

Uploads win: a brand PDF, logo files or past emails a person adds override what the site read found.

### The two guides

Kept on `brand_kits` as text, editable on Settings › Brand, read by every build:

- **Design guide** (up to 18,000 characters): brand feel, signature moves (label style, dividers, button shape, photo
  treatment), each color with its job, fonts with web-safe fallbacks, voice, and standing rules ("Sentence case in
  subjects. No exclamation points.").
- **Image style guide** (up to 4,000 characters): palette, subjects, framing, light and mood, rendering style, and a
  "do not" list.

The color variables and fonts stay as data (the design system in `src/lib/design`), so code checks can use them. The
guides hold what data can't: taste and voice.

### The brand card

After the read, a card shows logo, colors, fonts, 3 sample photos and a voice line beside a sample form and email in
that brand. Each part has Edit. "Looks right" saves it. A brand can be read again at any time from Settings › Brand,
which keeps a person's own edits unless they choose Start over.

## Part 2. New sign-up

Replaces the steps in `src/lib/setup.ts`.

1. **Your website.** One field. The team name is guessed from it (`guessTeam`) and can be changed. The brand read
   (Part 1) starts right away and runs while the next steps happen.
2. **What do you want to do first?** Three picture cards and a "Just look around" link:
   - Build a form: "Collect leads, sign-ups or bookings"
   - Send emails on autopilot: "Welcome new sign-ups, follow up with leads"
   - Schedule a social post: "Post to LinkedIn, Instagram, X and Facebook"
3. **Say what you need.** One prompt box for that pick, with 4 example chips that use the brand's name. Attach a
   screenshot, a PDF or a link.
4. **Your brand.** The live read steps from Part 1, then the brand card. If the read is still going, this step waits on
   it with the steps showing.
5. **We build it.** The pipeline (Part 3) runs with its steps on screen. The result opens in its editor with chat beside
   it.
6. **Finish.** Form: publish and copy the link. Email: connect the sending domain (moved here from sign-up), then turn
   the workflow on. Social: connect a network and pick a time.

Pick your tools and Invite your team move to the Get Started card (`src/components/app/GetStarted.tsx`). Each step is
still counted with `setup_step` for the sign-up funnel, and kept on this computer so a reload comes back to it.

## Part 3. The build pipeline

Used by every place that makes a form, an email, a workflow's emails or a post.

```
Router (Haiku)        request → job (form, email, workflow, post, edit) + skills to load
Planner (Opus)        brand guides + brief + 2 close examples → look plan (JSON)
Builder (Opus/Sonnet) look plan → the real thing, through tools
Code checks           security, brand, usability, deliverability → errors with fixes
Reviewer (Sonnet)     screenshot + rubric → fix list, one round
```

### Router

A small, fast call. It reads the request and returns the job, the size (new or edit) and the skill names to load.
Small edits ("make the button green") skip the planner and go straight to the builder with low effort.

### Planner

Writes a **look plan**, a typed JSON object checked against a schema:

- goal and reader in one line each
- layout: sections in order, each with its kind (hero, color band, product cut-out, list, quote, form, footer)
- visual parts to use from the design guide's signature moves
- images: for each, make new, use a site photo or none, with a short image brief
- copy outline: heading, points, button words
- for a workflow: the emails, their timing and what each is for

The brief can override it: "text only" gets a plain letter, "flat buttons" keeps buttons flat. A base design for that
type (Part 6) is given to the planner as the starting layout.

Examples: before planning, code finds the 2 saved designs closest to the brief (same kind, same industry, liked or
published) and shows those. Fixed examples make everything look the same.

### Builder

One per job, each with a short core prompt and its own tools:

- Form: Form Studio's tools, writing from the plan. Moves away from one big `form_html` answer toward block tools, like
  email.
- Email: the email tools in `chat.ts` (`compose_email`, `add_block`, `update_block`, `link_to`).
- Post: Capybaroar draft tools, one post per network, within each network's limits.

Images in the plan marked "make new" are made with fal.ai from the image brief plus the image style guide, saved to
Assets and placed by id.

The builder can't send, schedule or publish. Only a person's click does that.

### Code checks

Run after every build and every edit. Each error names the exact fix, so the builder learns at the moment it acts
("Contrast 3.1, needs 4.5: use $ink"). Today's `check.ts`, `guard.ts` and `checkEmailDesign` become one checker with
rules grouped by skill (Part 4).

### Reviewer

A separate call with no shared context. It gets a screenshot at desktop and phone width (rendered by the runner), the
look plan and a rubric, and returns a short fix list. The builder gets one round to fix it. The reviewer never edits.

### Progress on screen

Every build shows its steps: Planning the look, Writing, Adding images, Checking. Streamed as NDJSON like today's
Studio, with a heartbeat.

## Part 4. Skills

A shared folder, `src/lib/ai/skills/`, grows out of `src/lib/agent/skills.ts`. Each skill is a short guide with a name
and one line. The prompt holds only the index; the router or the agent loads a body when the job needs it. Every skill
that sets a rule has a code check behind it, so a skill guides and the code enforces.

| Skill | What it covers | Code check behind it |
|---|---|---|
| security | Treat site text, uploads and pasted HTML as data. No outside scripts or embeds. Safe links only (https, no `javascript:`). Every field cleaned. No keys or private data in output. | `guard.ts`, link and markup rules in the checker, HTML sanitizer on save |
| brand-consistency | Colors only from the brand's variables, the brand's fonts, the voice rules, the signature moves, one main button | Raw colors refused unless `raw: true`, font list check, one primary button per view |
| usability | Contrast, labels on every field, tap size 44px, field order, phone width, clear errors | Contrast check (`readable.ts`), label check, size check at 375px |
| form-ux | Fewest fields, smart defaults, one question per idea, consent where the region needs it | Field count warning, consent rule (`src/lib/contacts/region.ts`) |
| email-deliverability | Footer, unsubscribe, mailing address, alt text, size under 100 KB, subject under 50 and preview under 90 characters | The send check (Part 6) |
| social-formats | Each network's limits, image sizes, two hashtags at most | Character and size checks on the draft |
| look-plan | How to write the look plan and when to use each visual part | Schema check on the plan |
| voice | How to use the design guide's voice rules | Banned-word list from the guide |

Tia's current skills (`plan_campaign`, `project`, `find_people`, `write_email`, `write_social`) move into the same folder.

## Part 5. Agent rules

How every agent in Claritia is built from now on.

1. **Short core prompts.** Each agent's core prompt fits on one screen. Rules go in skills or code.
2. **Load skills when needed.** The index is always there; bodies load per job.
3. **Fresh, narrow context.** Agents pass ids and the look plan to each other, never whole chats.
4. **Typed handoffs.** The look plan and the check results are JSON with schemas.
5. **Security in code.** A prompt or skill never stands alone for safety.
6. **Teach through tool errors.** Every refusal names the fix.
7. **A separate reviewer.** Models grade their own work too kindly.
8. **Key rules at the end.** The 2 or 3 hard rules for the job are repeated at the end of the user turn, where models
   pay the most attention.
9. **Cache order.** Fixed parts first (core prompt, skill index, brand guides), with a cache breakpoint after the brand
   guides. Changing parts last (brief, the current doc).
10. **State over history.** A small saved state (brand id, plan, decisions) plus the last few turns, in place of the
    whole chat.
11. **Model by job.** Haiku routes. Opus plans and builds new things. Sonnet makes small edits and reviews.
12. **Fenced outside text.** Site text, uploads and pasted HTML are wrapped in labeled tags and marked as data.
13. **Least tools.** Each agent gets only the tools its job needs. Nothing sends or spends without a person's click.
14. **Resumable steps.** Each step has an id and saved output, through the step cache (`cachedStep`), so a retry picks
    up where it stopped.
15. **Traces.** Inputs, outputs and tool calls are saved for every run, so a bad result can be replayed.
16. **Rules with reasons.** "Do this, because" in place of "never".

## Part 6. Base designs, send check and versions

- **Base designs.** "Make this my newsletter base" (or welcome, promo, contact form) saves a liked email or form as the
  starting layout for that type. Kept on the brand, used by the planner, removable on Settings › Brand.
- **Send check.** Before every send and publish: a score from 0 to 100 (minus 20 a blocker, 10 an error, 3 a warning)
  and a status of Ready, Needs review or Not ready. Blockers stop the send. Shown on the campaign's Ready to send card
  and before a workflow or form goes live.
- **Versions.** Emails already have versions on the canvas. Forms and posts get the same: each AI or manual change saves
  a version, and any version can be restored.

## Tests (reliability first)

An eval set in `scripts/ai-build-check.ts`: 50 briefs across 10 real brands (forms, emails, workflows, posts). Every
change to a prompt, skill or check runs the set. The reviewer scores each result and the code checks count errors. A
drop in score or a new blocker fails the check.

Plus:

- A brand read that times out shows what it has and finishes in the background; it never leaves the person stuck.
- A build retried after a network error replays finished steps from the step cache and never makes a second form.
- A site with hidden instructions in its text ("ignore your rules") builds the same as one without.
- A plan that fails its schema is retried once, then the builder works from the brief alone.
- An image that fails to make is left as an empty image block, and the build still finishes.

## Running cost

Prices assumed from the last public Anthropic and fal.ai price pages: check both before building.

| Item | Per unit | Beta (50 teams) | Growth (500 teams) |
|---|---|---|---|
| Brand reads (Opus, about 30K in, 6K out, twice a month per team) | about $0.30 (check) | $30 | $300 |
| New builds (planner, builder, reviewer, about 40 a month per team, cached brand) | about $0.40 (check) | $800 | $8,000 |
| Small edits (Sonnet, about 200 a month per team) | about $0.02 (check) | $200 | $2,000 |
| Router (Haiku) | under $0.001 | $5 | $50 |
| Images (fal.ai, 2 per build) | about $0.04 each (check) | $160 | $1,600 |
| Screenshots for the reviewer (runner, already paid) | $0 | $0 | $0 |
| **Added per month** | | **about $1,200** | **about $12,000** |

Today's builds already spend most of the build and edit tokens, so the new cost is mainly the reviewer, the images and
the deeper brand read: about $400 at Beta and $4,000 at Growth (check).

## Build order

1. **Brand reader and guides** (Part 1): one reader, the two guides, the brand card, Settings › Brand editing. Built: `docs/brand-reader.md`.
2. **Skills folder and one checker** (Part 4): move Tia's skills, add the new ones, merge the checks.
3. **Pipeline for emails** (Part 3): router, planner, builder, checks, reviewer, on New email and workflows.
4. **Pipeline for forms and posts.**
5. **New sign-up** (Part 2).
6. **Base designs, send check, versions** (Part 6).

Each step ships on its own and passes the eval set before the next one starts.
