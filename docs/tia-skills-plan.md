# Tia's skills

The full plan for skills in Claritia, built the way Omniscient builds them for Otto (`dev-omniscient/omniscient`, `src/lib/skills`, `supabase/migrations/123_skills.sql`), plus the sidebar utilities that make skills easy to reach. Steps 1 and 2 of Part 9 are built:

- **Skills in the new shape:** 24 Claritia skills (15 ready, 9 Soon until their tools come), in `src/lib/agent/skills` (`format.ts`, `system.ts`, `defs/*`, `markdown.ts` for the preview). `use_skill` replaces `read_skill`, and old skill names still find their skills.
- **Picking:** the catalog of usable skills in Tia's prompt; a picked skill goes last in the prompt and keys the step cache; a Deep skill moves Haiku up to Sonnet, and Tia loading a Deep skill herself on Haiku moves up for the rest of the turn. The reply shows "Used <skill>".
- **Screens:** `/` in every Tia box (swaps a picked skill too), the skill chip, cards on a new chat, Skills in the sidebar under Chat with a page of its own (`/skills`: a table with a tab per group and a search; `/skills/<slug>`: what it does, its facts, its files read as a preview, Use in chat), and New chat at the top of the sidebar (⌘⇧O, and in ⌘K).
- **API:** `GET /api/skills` (the list, no file text) and `GET /api/skills?key=` (one skill with its files).
- **Figures:** every skill has its own line drawing that answers the pointer, built on Hairline's engine (github.com/lucasmarkes/hairline, MIT, ported into `src/lib/hairline` with its notice; none of Hairline's own figures is used). Each is drawn for its skill in `src/components/app/skills/figures/<slug>.ts` (a clipboard whose fields lift and get typed into for Build a lead form, a rocket that lifts off as the countdown runs for Launch an event) and loads only when shown, on the skill's page beside the title and at the top of each card on a new chat. They rest still and move only under the pointer, follow light and dark through `.skill-figure`'s tokens, and rest under reduced motion. Each figure keeps Hairline's rules: one bright line at rest, no fills or colors, no words in the drawing, every motion on one shared frame loop.
- **Tests:** `tests/tiaSkills.test.ts`, `tests/skillFigures.test.ts`.

Steps 3 to 5 (the new tools, a team's own skills with 230, Library) are next. Running cost is in Part 11; what's built so far is all of it but the new tools, which add nothing.

Contents:
1. What a skill is
2. Where skills live
3. How Tia uses a skill (picked, suggested, chosen by her)
4. How a skill reaches the model
5. Screens: the sidebar utilities, the `/` menu, the new-chat cards, the Skills page and making a skill
6. The new tools skills need
7. Every Claritia skill, written out
8. Data, API and files
9. Order of work
10. Checks
11. Running cost

---

## 1. What a skill is

A skill is a playbook Tia follows for one kind of job, such as "plan a campaign", "write a welcome workflow" or "why are my opens low". It says:
- when to use it, and when not to
- what each tool gives
- the steps
- the hard calls
- the shape of the answer
- the rules

A skill is not a tool. Tools act: they read data or make a draft. A skill tells Tia which tools to use, in what order, and what a good result looks like.

### The format

A skill is a small folder of text files in the Agent Skills format, the same one Omniscient and Claude use, so a skill can move between them. The first file is `SKILL.md`:

```
---
name: welcome-workflow
description: Builds a welcome workflow for new sign-ups ... Use it when someone says "welcome email", "onboarding emails" ... Do not use it for a one-time send (use Write an email).
speed: deep
result: Workflow draft
tools: list_audiences, list_forms, list_workflows, create_workflow, create_email, change_email
---
# Welcome workflow

The body: plain markdown sections, in this order:
## When to use
## When not to use
## What you have
## Steps
## Hard calls
## Output
## Rules
## Tips
```

Fields at the top:

| Field | Required | Meaning | Limit |
|---|---|---|---|
| `name` | yes | The slug: lowercase, dashes | 64 characters |
| `description` | yes | What it does, the words people use when they want it, and what it's not for. Tia picks skills by this alone, so it has to be specific. | 1,000 characters |
| `speed` | no, default `quick` | `quick` or `deep`. Deep moves a Haiku question up to Sonnet (Part 4). | |
| `result` | no | What comes back, shown on the card: Answer, Email draft, Workflow draft, Form draft, Segment, Campaign, Report, Post drafts, Skill. | 40 characters |
| `tools` | no | The tools it uses. Shown on the skill's page, and used to hide a skill whose tools aren't connected (Part 4). | |

The title is the first `# ` line of the body. Without one, the name is used with dashes as spaces and the first letter capitalized.

Limits, the same as Omniscient:

| Limit | Value |
|---|---|
| Files per skill | 12 |
| Characters per file | 40,000 |
| Description | 1,000 characters |
| Whole skill | 600 KB |

Extra files hold long reference text the steps point to, such as `subject-lines.md` (Fix low opens), `voice.md` (Edit in our voice) or `checklist.md` (Check before sending). Tia reads a file only when a step names it.

### Three kinds of skills

| Kind | Where | Who sees it | Who changes it |
|---|---|---|---|
| Claritia | In code, `src/lib/agent/skills/defs/*.ts` | Everyone | Nobody. Copy and edit makes your own copy. |
| Workspace | `tia_skills` row, scope `workspace` | Everyone in the workspace | Owners and admins |
| Personal | `tia_skills` row, scope `personal` | Only its maker | Its maker |

Claritia's own skills are built into the code, so each update improves them for every team without touching the database. A team's own skills are rows, so they can be changed at any time.

### The rules every Claritia skill ends with

Each built-in skill ends with an `## Always` section built from shared lines (`defs/shared.ts`), like Omniscient's `BASE_RULES`:

- **FACTS:** "Use only what the tools return. When something isn't found, say so, and never fill a gap with a guess. Never invent numbers, quotes, customers or results."
- **CONFIRM:** "Anything that sends, schedules, publishes or deletes goes on a Confirm card. Never do it without that click."
- **DRAFTS:** "Make drafts. A person reads, changes and sends."
- **EDITS:** today's respect_edits skill, folded in as a rule: "A piece a person changed last is theirs. Change only what they ask, and say in one line what you changed."
- **LINKS:** "Every link you write carries the campaign's tag (utm_campaign) when there is one."
- **VOICE:** "Write in the brand's voice from Settings › Brand. Use plain words and short lines. Never use emoji, hype, or 'unlock', 'elevate', 'seamless'."

Each skill picks the lines it needs. Every skill gets FACTS and EDITS.

---

## 2. Where skills live

```
src/lib/agent/skills/
  format.ts        parseSkill, buildSkillMd, skillFromRow, matchSkills, catalogText, skillPrompt; limits; types
  system.ts        SYSTEM_SKILLS: each Def turned into a Skill with its SKILL.md and the Always section
  server.ts        listSkills(sb, ws, user), resolveSkill(sb, ws, user, key): system and own, one list
  available.ts     which skills are on for a workspace (Capybaroar and Arrowsterr connected?)
  defs/shared.ts   GROUPS, Def type, the Always lines, SKILL_TOOLS (the tools a skill may name)
  defs/leads.ts    Get leads
  defs/email.ts    Email
  defs/campaigns.ts  Campaigns and social
  defs/writing.ts  Blog and writing (files from src/lib/writing)
  defs/results.ts  Results
  defs/helpers.ts  Helpers
src/components/app/skills/
  SkillsView.tsx   the Skills page
  SlashMenu.tsx    the / menu in every Tia box
  SkillCards.tsx   the cards on a new chat
  SkillChip.tsx    the picked skill in the box
  useSkills.ts     the list, cached per workspace (useQuery "tia_skills:<ws>")
src/app/api/skills/route.ts   GET list, POST new, PATCH files/scope, DELETE
supabase/migrations/230_tia_skills.sql
```

Today's `src/lib/agent/skills.ts` (8 skills read with `read_skill`) moves into `defs/*`. `read_skill` becomes `use_skill` (Part 4). The old name still works for chats saved before the move.

### The type

```ts
type Skill = {
  key: string;            // "system:<slug>" or the row's uuid
  scope: "system" | "workspace" | "personal";
  slug: string;
  title: string;
  description: string;
  speed: "quick" | "deep";
  result: string;
  tools: string[];
  group: Group | "own";   // own skills sit under Workspace or Personal
  ready: boolean;          // false: shown with Soon, can't be picked
  needs?: SuiteApp;        // "capybaroar" | "arrowsterr": off until connected
  files: Record<string, string>; // "SKILL.md" first
  ownerId: string | null;
  updatedAt: string | null;
};
```

### Groups

Each group has a hue from `src/lib/nav.ts` and an icon from `src/components/Icons`. These are shown on cards and in the tree.

| Key | Label | Hue (as the section) | Icon |
|---|---|---|---|
| `leads` | Get leads | Forms | FileText |
| `email` | Email | Emails | Mail |
| `campaigns` | Campaigns and social | Campaigns | Megaphone |
| `writing` | Blog and writing | Blog | PenLine |
| `results` | Results | Performance | ChartLine |
| `helpers` | Helpers | Chat | Sparkles |

---

## 3. How Tia uses a skill

There are three ways in, as in Omniscient. In all of them there is at most one skill per question.

### 3.1 The person picks one: `/` in any Tia box

- **Opening the menu:** `/` at the very start of the box opens the menu: the Chat page, the box at the foot of each page, the panel, Campaigns' Tia, Social's Tia and Blog's Tia. A `/` typed anywhere later in the text is plain text.
- **Filtering:** typing after `/` filters the list (`/wel` → Welcome workflow).
- **Order:** "Your skills" first (Personal, then Workspace), then "Claritia skills" in group order. Skills that aren't ready, and skills whose app isn't connected, show greyed with "Soon" or "Connect Capybaroar". They can't be picked.
- **Keys:** ↑ and ↓ move, Enter or Tab picks, Esc closes and leaves the `/` text, and Backspace on an empty filter closes.
- **Side card:** on screens 900px and wider, the highlighted skill shows its title, its description cut to 3 lines with the rest on hover, Quick or Deep, and what you get.
- **After picking:** the `/…` text is removed and the skill shows as a chip at the start of the box: the group's icon in its hue, the title, and ×. Backspace at the start of an empty box removes it. The placeholder reads "Ask with Welcome workflow".
- **What gets sent:** `skill: "<key>"` goes with the message. The chip stays for the next message in the same chat until × is pressed, so a back-and-forth keeps the skill.
- **Ranking** (`matchSkills`, as in Omniscient): title starts with the words, then a word in the title starts with them, then the description has them, then everything else. Ties go to own skills first, then group order.

### 3.2 Suggested: cards on a new chat

- **Where:** on the Chat page with no chat open, under the box, in place of today's 3 ideas (`IDEAS` in AgentBar.tsx).
- **Groups:** a segmented switch shows Popular, Get leads, Email, Campaigns and social, Blog and writing, Results, and Yours (only when the team has own skills).
- **Popular:** Plan a campaign, Write an email, Welcome workflow, How did it do, Build a lead form, Write a post from notes. These are fixed for now; later, the 6 skills the workspace used most in 30 days.
- **Each card:** the group's HueTile with its icon, the title, a 2-line description and what you get. Six cards fit in a 3 by 2 grid at 1,280px, 2 columns under 900px and 1 under 600px.
- **Clicking a card:** picks the skill (the chip) and puts its starter line in the box, ready to finish. For example, Welcome workflow puts "Welcome people who …", with the cursor at the end. The card never sends on its own: nothing moves until a click, and sending is a second click.
- **Other places:** each skill's page also has **Use in chat**, which opens Chat with the skill picked.

### 3.3 Tia picks one herself

- **The catalog:** the system prompt carries a catalog of up to 40 ready skills, one line each: `key | title | description`. It is cached with the tools, so it costs almost nothing after the first question of 5 minutes.
- **`use_skill`:** Tia calls `use_skill({ key })` when a question clearly matches one. The tool returns the skill's `SKILL.md` and the list of its extra files; `use_skill({ key, file })` reads one file.
- **The catalog's rules:**
  - "Load a skill when the question asks for the job it describes. Don't load one for a quick lookup ('how many people are on Newsletter?')."
  - "Load at most one skill a question."
  - "If the person picked a skill, follow it and don't load another."
- **Which 40:** with more than 40 ready skills, the catalog keeps own skills first (Personal, then Workspace, newest first), then Claritia skills in group order.
- **Showing it:** when Tia loads a skill herself, the answer shows a small line above it: the skill's icon and "Used Welcome workflow". Clicking it opens the skill's page.

### What is saved

- Each assistant message in `agent_chats.messages` gets `skill: { key, title }` when one was used.
- The Chat list shows nothing extra. The thread shows the "Used …" line.
- Picked and loaded skills are counted per workspace for Popular: `tia_skill_uses` (workspace, key, day, count), one upsert a turn.

---

## 4. How a skill reaches the model

### The system prompt, in order

`agentTurn` in `src/lib/agent/agent.ts` today builds one system string. It becomes blocks, as in Omniscient's `ask.ts`:

1. **The base prompt** (today's SYSTEM), cached.
2. **The tool list**, cached as today.
3. **The skill catalog** (3.3), cached. It changes only when skills change, and the cache key includes a hash of it.
4. **The brand line** (name, voice in 3 lines), cached.
5. **The picked skill**, last and not cached, so the parts above stay cached:

```
The person picked the skill "Welcome workflow". Follow its steps and rules. Where a step needs a tool you don't have,
say what you'd need and carry on with the rest.
<skill>
...SKILL.md...
</skill>
<skill_files>welcome-timing.md, subject-lines.md (read one with use_skill and file)</skill_files>
```

### The step cache

The cache key (`hashKey` in agent.ts) adds the picked skill's key and the hash of its `SKILL.md`. Changing a skill means a new key, so its old answers are never replayed for the new text. A step that passes still replays from the cache and never calls the model (CLAUDE.md, reliability rule).

### Which model

- **The default:** the model the person picked in the box (Opus, Sonnet or Haiku) stays.
- **Deep skills:** a Deep skill on Haiku moves that one turn up to Sonnet. The box shows "Sonnet for this skill" beside the picker while the chip is on. It never moves a question down: Opus stays Opus.
- **Quick skills:** a Quick skill changes nothing.
- **Tia picking a Deep skill herself:** when Tia loads a Deep skill on Haiku, the rest of that turn runs on Sonnet.

### Tools

- Tia keeps all her tools whatever the skill, as in Omniscient. A skill's `tools` list documents the skill and hides it when it can't work.
- `needs: "capybaroar"` (social skills) or `needs: "arrowsterr"` (blog skills that use its tools) hides the skill from the catalog and greys it in the menu until that app is connected. This uses the same check as `agentTools(connected)`.

### Errors

| Case | What happens |
|---|---|
| Picked skill deleted while the chip is on | The send goes without it, and a toast says "That skill was deleted." |
| Own skill with a broken header | It shows on the Skills page with "Fix the top of SKILL.md" and can't be picked |
| `use_skill` with an unknown key | Returns "No skill with that key"; Tia goes on without one |

---

## 5. Screens

### 5.1 Utilities at the top of the sidebar

Like the top of Claude's sidebar (New, Search, Projects, Library, Plugins). Claritia already has Projects (Campaigns) and Plugins (Apps, at the foot of the sidebar). The top holds:

| Item | Icon | Opens | Key |
|---|---|---|---|
| New chat | Pencil | The Chat page with a fresh chat, the box focused | ⌘⇧O |
| Search | Search | The ⌘K palette as now, plus "Ask Tia: <words>" as its first row and "Skills" as a group of matches | ⌘K |
| Skills | Box | The Skills page | |
| Library | Books | Part 5.6 (later; hidden until built) | |

- **Chat:** stays the first item under them, as now, and lists every chat (PR 219).
- **Create:** the black + button stays above them.
- **Folded:** each is an icon with its name on hover (Tooltip), and the key on hover too.
- **On phones:** they join the top row after Create.
- **Lighting:** Skills lights like any page (`activeItem("skills")`); New chat lights nothing.
- **Changes:** `nav.ts` gets a "tools" group drawn before "top" in `GROUPS`. Skills is a real route, `/skills` and `/skills/<key>`. New chat is a button, not a route.
- **Since December 25, 2026** New chat and Skills are at the top of the chats' own sidebar (`ChatsSidebar` in `ChatsNav.tsx`, `docs/tia-everywhere.md`). What was built first:
- **Built:** the top of the open sidebar is plain rows like Claude's: New chat (⌘⇧O), Search (⌘K), Chat and Skills, each an icon and a name with no tile or box, the keys on the right (`Utility` in `Sidebar.tsx`). Chat and Skills light black when open, like any page. Folded, each is its icon with the name and key on hover. On phones Chat and Skills stay in the top row.

### 5.2 The `/` menu

- **Size:** a popover above the box, 360px wide (480 with the side card), at most 8 rows tall, then it scrolls. Rows are 36px.
- **Headings:** "Your skills" and "Claritia skills", in 12px gray.
- **Each row:** the group's icon in its hue, the title, and Quick or Deep as a gray tag on the right.
- **No match:** "No skill matches." and a "New skill" row that opens the Skills page on a blank skill.
- **Theme:** works in light and dark. It is the app's own popover (same as `Select`), not a browser control.

### 5.3 Cards on a new chat

As described in 3.2. Cards sit on `shadow-rest` with 12px corners and hover to `shadow-hover`. Each card opens on its skill's figure (Part 5.4), above the HueTile and the title. The table on `/skills` keeps the HueTile alone.

### 5.4 The Skills page (`/skills`)

Its layout follows Omniscient's SkillsView.

**The header:** a 48px row with the Skills tile, "Skills", and on the right "New skill", one black button with the Plus icon.

**The left tree** (240px, hidden under 900px, where a Select of the same items takes its place):
- **Workspace:** the team's shared skills, with a + for owners and admins.
- **Personal:** only yours, with +.
- **Claritia:** six folders, one per group, each opening to its skills.
- Rows show the title. Skills that aren't ready show "Soon", and skills whose app isn't connected show a gray plug icon.
- The open skill is lit like the sidebar's open link.

**Explore** (the page with no skill open):
- **Tabs:** All, Yours, then each group with its count.
- **Search:** a search box that matches titles and descriptions, every word.
- **Cards:** the same as on a new chat. A click opens the skill.
- **Empty search:** the `Empty drawing="nomatch"` screen with "No skills match."

**A skill's page** (`/skills/<key>`):
- **The title:** the title with the group's tile, then the tags:
  - Claritia, Workspace or Personal
  - Quick or Deep
  - Soon, when it isn't ready
  - "Needs Capybaroar", when its app isn't connected
- **Actions,** one row that wraps:
  - **Use in chat:** the black primary button.
  - **Copy and edit:** Claritia skills only. It makes a Personal copy named "<title> (copy)" and opens it in Edit.
  - **Share with the workspace / Make it personal:** on own skills. Moving to Workspace needs owner or admin.
  - **Delete:** own skills only, through askConfirm: "Delete Welcome workflow? Chats that used it keep their answers."
- **Facts,** a short property list like a Notion page:
  - What you get (result)
  - Group (or Workspace or Personal)
  - Tools, as chips
  - Made by and last changed (own skills)
  - Used (the count over 30 days)
- **Files:** `SKILL.md` first, then extra files. Each own file has rename and delete in a … menu, and "Add file" adds one (up to 12).
- **Preview and Edit,** a segmented switch:
  - Preview shows `SKILL.md` as formatted text.
  - Edit is a plain text area with the file. It saves 800ms after typing stops, with a "Saved" line in the header (as Campaigns' brief does).
  - Saves check `updated_at`. When someone else saved first: "Someone changed this skill. Reload to see their change."
  - Claritia skills are Preview only, with "Copy and edit" in place of Edit.
- **Checks while editing,** each a red line under the text area that blocks a save until fixed:
  - A missing `name` or `description`
  - A file over 40,000 characters
  - More than 12 files
  - A `name` already used by another own skill in the workspace: "Another skill is called welcome-workflow."

### 5.5 Making a skill

There are three ways:
1. **New skill:** a Personal skill from a blank `SKILL.md` with every section heading, opened in Edit.
2. **Copy and edit** a Claritia skill.
3. **The Create a skill skill** (Part 7.6): Tia asks what the job is and writes the skill. The skill is saved through a Confirm card ("Save the skill Weekly LinkedIn recap? Personal"), and the card has a "Workspace" switch for owners and admins.

### 5.6 Library (later, after skills)

This is the one place for what Tia reads about the team:
- **Brand and Voice:** moved from Settings, which keeps a link.
- **Notes:** Tia's memory from `remember`, now shown and editable.
- **Files:** offers, prices, case studies and FAQs as text, read by a `read_library` tool. These are stored in `tia_library` (title, text, kind), up to 200 per workspace.

Skills can name Library files in their steps ("Read the offer in Library first"). Library is its own build after skills; it is in this plan so the sidebar has room for it.

---

## 6. The new tools skills need

Tia's tools today:
- **Forms:** list_forms, get_form, create_form, edit_form, set_form_page, get_answers, publish_form
- **Emails:** list_emails, list_audiences, create_email, change_email, send_test, schedule_campaign, email_results
- **Routing:** get_router, route_explain, route_test, route_suggest
- **Campaigns:** create_campaign, change_campaign, get_campaign, list_campaigns, add_piece, change_piece, remove_piece, add_task, change_task, move_task, list_tasks, check_task, comment, add_doc, read_doc, edit_doc, start_from_template, save_view
- **Memory:** remember, forget
- **Social** (with Capybaroar): social_channels, social_draft, social_change, social_schedule, social_results
- **Blog** (with Arrowsterr): blog_brief, blog_draft, blog_change, blog_score, blog_voice, blog_publish

The skills below need these new tools. Each one wraps an RPC or code that already exists, so no new tables are needed for them.

| Tool | Reads or does | Built on | Confirm card |
|---|---|---|---|
| `use_skill` | Loads a skill or one of its files (3.3) | skills/server.ts | no |
| `audience_overview` | Every list and segment with counts, last change, folders | `audiences_overview`, `audience_ready_counts` | no |
| `audience_stats` | One audience's numbers: people, opened in 30 and 90 days, never opened, bounced, unsubscribed | `audience_stats` | no |
| `find_people_in` | People in an audience matching a filter, up to 50, with total | `audience_people`, `audience_rule_preview` | no |
| `save_segment` | Makes or changes a Live segment from rules | `audience_segment_save` | yes: "Save segment Quiet for a year? 312 people" |
| `tag_people` | Adds or removes a tag on people matching a filter | `audience_tag_save`, `audience_person_update` | yes, with the count |
| `list_duplicates` | Possible duplicates from the nightly check | Audiences › Possible duplicates | no |
| `check_list` | Runs Check list on an audience: bad, risky, role and dead-domain addresses | Check list (`deadDomains.ts`, `sendCheck.ts`) | no (it only reads) |
| `form_overview` | Every form with fills over 7 and 30 days and its trend | `forms_overview` | no |
| `form_results` | One form's fills, where people stop, where fills come from | `form_results_summary` | no |
| `list_workflows` | Workflows with status, folder, trigger and emails | `workflows_overview` | no |
| `get_workflow` | One workflow's steps, emails and waits, in words | `workflows/explain.ts` | no |
| `create_workflow` | A draft workflow from words: trigger, waits, emails, branches | `workflows/fromWords.ts` | no (a draft never runs) |
| `change_workflow` | Changes a draft's steps | `workflows/tree.ts` | no; going live is `publish_workflow` |
| `publish_workflow` | Turns a workflow on | the Publish flow | yes: shows each email once, like Publish |
| `workspace_numbers` | Sends, opens, clicks, sign-ups, unsubscribes by week, and the best and worst emails | `workspace_analytics` | no |
| `visitor_feed` | Accounts and visits on the site over 7 or 30 days, with source | `site_visits_feed` | no |
| `brand` | Brand name, voice, words to use and avoid, the logo's address | Settings › Brand and Voice | no |

Every tool:
- checks the person's role like the email tools do
- returns text Tia reads plus `data` for cards
- caps lists at 50 with a total
- has a test (Part 10)

---

## 7. Every Claritia skill

There are 24 skills in 6 groups. Today's 8 skills are rewritten in this format: plan_campaign, project, find_people, write_email, write_social, build_pieces, report_results, and respect_edits, which becomes the EDITS rule. 17 skills are new.

Each skill below lists:
- its slug, speed, result and tools
- the description (what Tia picks by)
- the body in short: when, when not, steps, hard calls, output, rules

The finished bodies in `defs/*.ts` are written out in full prose to the level of Omniscient's "Prep for a meeting".

### 7.1 Get leads

#### Build a lead form
- **slug:** `build-a-lead-form` · **speed:** quick · **result:** Form draft
- **tools:** list_forms, get_form, create_form, edit_form, set_form_page, brand, publish_form
- **description:** Builds a form that turns visitors into leads: the right few fields, a clear promise, an ending that says what happens next. Use it when someone says "make a form", "sign-up form", "demo request", "contact form", "waitlist", "get leads from my site". Do not use it to change one field of a form that exists (just change it) or for a quiz or survey with many pages (use Form Studio's own Tia).
- **When:** a new form for leads. **When not:** small changes to an existing form; long surveys.
- **Steps:**
  1. list_forms, so the name doesn't clash and an existing form for the same job is offered first ("You have Demo request already. Change it or make a new one?").
  2. Work out the one thing the form is for: demo, waitlist, download, contact, event.
  3. Fields: email always. Add name only when a person will reply. Add at most two more, and only fields the team will use (company size for demos, role for events). Never ask for a phone number unless the team calls people.
  4. create_form with the title as the promise ("Get the pricing guide"), a one-line intro, the fields, and the button's words saying what happens ("Send me the guide").
  5. Ending: say what happens next and when ("The guide is in your inbox. We'll reply within a day.").
  6. Reply with the form's link and offer to publish. publish_form goes on a card.
- **Hard calls:** a "demo" form for a team that sells by self-serve gets a waitlist shape and says why in one line. A request for 10 fields: build 4 and list the rest as "worth asking later, on the thank-you page".
- **Output:** two lines: what you made and the one choice you made for them ("I left out phone: you don't call leads"), then the form card.
- **Rules:** FACTS, CONFIRM, DRAFTS, EDITS, VOICE.

#### Write a lead magnet
- **slug:** `write-a-lead-magnet` · **speed:** deep · **result:** Doc and form
- **tools:** brand, list_forms, create_form, add_doc (when inside a campaign), create_email
- **description:** Writes a short guide, checklist or template people get in exchange for their email, plus the form that gives it and the email that delivers it. Use it when someone says "lead magnet", "free guide", "checklist people can download", "something to give for their email". Do not use it for a blog post (use Write a post from notes).
- **Steps:**
  1. Ask one question when the topic or reader isn't clear, with three choices taken from the brand.
  2. Pick the shape: a checklist (10 to 15 items), a one-page guide (5 sections), or a template (fill-in parts).
  3. Write it in the brand's voice: concrete steps, each something the reader can do today.
  4. create_form (as Build a lead form) with the magnet's name as the promise.
  5. create_email that delivers it, with the subject "Your <magnet>" and one button.
  6. Inside a campaign, add the doc and both pieces.
- **Hard calls:** no real expertise in the brand facts on the topic: say so and offer a checklist built from the team's own pages, rather than making things up.
- **Output:** the doc, the form card and the email card, with two lines on what to check.
- **Rules:** FACTS, DRAFTS, VOICE, LINKS.

#### Find the right people
- **slug:** `find-the-right-people` (today's find_people) · **speed:** quick · **result:** Audience pick
- **tools:** audience_overview, audience_stats, find_people_in, save_segment, remember
- **description:** Picks who an email or campaign goes to from the team's lists, segments and past activity, and makes a segment when none fits. Use it when someone says "who should get this", "send to people who", "make a segment of", "everyone who opened", "people who filled". Do not use it to clean a list (use Clean a list).
- **Steps:**
  1. audience_overview.
  2. Match the ask to a list or segment that exists. Say its count from the tool.
  3. When none fits, write segment rules from the ask (opened in 30 days, filled form X, tag Y, field Z) and preview the count with find_people_in.
  4. Offer to save it. save_segment goes on a card with the count.
  5. remember lasting facts ("Customers list is paying teams only").
- **Hard calls:** an ask that needs data Claritia doesn't have ("people at companies over 50 staff" with no company-size field) gets "No field for company size. The closest is …".
- **Output:** the audience, its count, and the rules in words.
- **Rules:** FACTS, CONFIRM.

#### Clean a list
- **slug:** `clean-a-list` · **speed:** quick · **result:** Cleanup plan
- **tools:** audience_overview, audience_stats, check_list, list_duplicates, find_people_in, save_segment, tag_people
- **description:** Finds what hurts a list's sending: bad and risky addresses, duplicates, people who haven't opened in a year. It then offers fixes as segments and tags, never deletions. Use it when someone says "clean my list", "list hygiene", "remove inactive", "bounces are high", "duplicates". Do not use it to pick who gets an email (use Find the right people).
- **Steps:**
  1. audience_stats for the list.
  2. check_list for bad, risky, role and dead-domain addresses.
  3. list_duplicates for the list's people.
  4. find_people_in for those not opened in 365 days and on the list over 90 days.
  5. Offer at most three fixes:
     - a segment "Quiet for a year" to leave out or win back
     - a tag "Bad address" to leave out
     - Merge in Audiences for the duplicates, with a link
- **Hard calls:** a list under 200 people: say it's healthy enough unless bounces are over 2%. Never delete, unsubscribe or block anyone; a person does that in Audiences.
- **Output:** a short table (issue, people, fix), then the offered fixes as cards.
- **Rules:** FACTS, CONFIRM. Never delete.

### 7.2 Email

#### Write an email
- **slug:** `write-an-email` (today's write_email) · **speed:** quick · **result:** Email draft
- **tools:** brand, list_emails, list_audiences, create_email, change_email, send_test, schedule_campaign, add_piece
- **description:** Writes or changes one email in the brand's voice: subject, preview text, body and one button. Use it when someone says "write an email", "draft an announcement", "email my list about", "newsletter this week", "rewrite this subject". Do not use it for a series that follows up over days (use Welcome workflow or Win back the quiet ones).
- **Steps:**
  1. Get clear on the reader, the one action and the date. Ask one question only when the action is unknown.
  2. Write the subject (under 50 characters, plain) and the preview (adds to the subject, doesn't repeat it).
  3. The body: the point in the first line, 3 to 5 short paragraphs, and one button whose words say what happens.
  4. create_email.
  5. Inside a campaign, add_piece with the send time.
  6. Offer send_test to the person's own address. Scheduling goes on a card (schedule_campaign).
- **Hard calls:** two actions asked for in one email: pick the main one, and put the other as a line in the footer. "Make it go viral": write it plain and say nothing about virality.
- **Output:** the email card, and one line on the choice made.
- **Rules:** FACTS, CONFIRM, DRAFTS, EDITS, VOICE, LINKS.

#### Welcome workflow
- **slug:** `welcome-workflow` · **speed:** deep · **result:** Workflow draft
- **tools:** brand, list_forms, list_audiences, list_workflows, get_workflow, create_workflow, change_workflow, create_email, change_email, publish_workflow
- **files:** `welcome-timing.md` (the waits and why), `welcome-examples.md` (three shapes: product, service, content)
- **description:** Builds the emails new sign-ups get in their first two weeks as one workflow: when each goes, what each says, and when to stop. Use it when someone says "welcome email", "onboarding emails", "new subscriber series", "what do new sign-ups get", "nurture new leads". Do not use it for one email (use Write an email) or for people who went quiet (use Win back the quiet ones).
- **Steps:**
  1. list_workflows: if a welcome exists, offer to improve it rather than make another (get_workflow, then say what's weak).
  2. Find the trigger: which form or list people join (list_forms, list_audiences). Ask one question if there are several.
  3. Pick the shape from `welcome-examples.md`: usually 4 emails: right away, day 2, day 5, day 10. Stop when they buy, book or reply (branch on the tag or event the team has).
  4. create_workflow from words with the trigger, waits and branches.
  5. Write each email (create_email in its step): the first says thanks and delivers what was promised; the second shows the one thing to do first; the third tells a customer story only if the brand facts have one, otherwise a how-to; the last makes the offer.
  6. Leave it as a draft. Going live goes through publish_workflow, which shows every email once on a card.
- **Hard calls:** no form or list to start from: build it on "Joins list" with the main list and say so. No customer stories: never invent one; use a how-to.
- **Output:** a short timeline (Day 0, 2, 5, 10, each with its subject), the workflow card, and what to check first.
- **Rules:** FACTS, CONFIRM, DRAFTS, EDITS, VOICE, LINKS.

#### Win back the quiet ones
- **slug:** `win-back-the-quiet-ones` · **speed:** deep · **result:** Segment and workflow draft
- **tools:** audience_stats, find_people_in, save_segment, create_workflow, create_email, tag_people, publish_workflow
- **description:** Finds people who stopped opening and builds a short win-back series that ends by tagging those who still don't respond, so they can be left out. Use it when someone says "re-engage", "win back", "inactive subscribers", "people who stopped opening", "sunset". Do not use it to just clean a list (use Clean a list).
- **Steps:**
  1. Define quiet: no open in 90 days, on the list over 120 days (or 180 and 200 for lists that send monthly).
  2. find_people_in to count them, then save_segment "Quiet 90 days" (card).
  3. create_workflow on "Joins segment" with 3 emails: day 0 "Still want these?" with a one-click stay button; day 4 the best thing sent lately; day 9 "Last one", then tag `quiet` and stop.
  4. Leave it as a draft. Going live goes through publish_workflow.
- **Hard calls:** quiet people over 40% of the list: say deliverability is at risk and suggest sending to the segment in batches of 1,000 a day.
- **Output:** the count, the segment card, the workflow card.
- **Rules:** FACTS, CONFIRM, DRAFTS, VOICE.

#### Fix low opens
- **slug:** `fix-low-opens` · **speed:** quick · **result:** Answer and subject lines
- **tools:** workspace_numbers, email_results, list_emails, change_email, audience_stats
- **files:** `subject-lines.md` (patterns that work and ones to avoid)
- **description:** Finds why emails aren't being opened (subjects, send times, list health, sending setup) and suggests the fixes that matter most, with new subject lines to test. Use it when someone says "opens are low", "nobody opens", "improve open rate", "better subject lines", "A/B test the subject". Do not use it for clicks inside the email (that's the email's body; use Write an email).
- **Steps:**
  1. workspace_numbers for the last 90 days: open rate by week and by email.
  2. Compare the best and worst 3 emails: subject length, words, day and hour sent.
  3. audience_stats for the main list: the share not opened in 90 days (a big quiet share lowers every rate).
  4. Say the top 2 causes, with their numbers.
  5. Write 5 subject lines for the next email using `subject-lines.md`. Offer an A/B test of 2 of them (change_email, versions).
- **Hard calls:** Apple Mail Privacy inflates opens; when opens look high but clicks are tiny, say opens can't be trusted here and use clicks. A sending-setup problem (no DKIM on the domain) goes first and links to Settings › Sending.
- **Output:** two causes with numbers, then 5 subject lines, then the offer to test.
- **Rules:** FACTS, EDITS.

#### Check before sending
- **slug:** `check-before-sending` · **speed:** quick · **result:** Checklist
- **tools:** list_emails, get_email (the content through change_email's read mode), audience_stats, check_list, send_test
- **files:** `checklist.md`
- **description:** Checks an email before it goes out: subject and preview, links and tags, the button, the footer and unsubscribe, the audience and its health, and the send time. Gives a short pass or fix list. Use it when someone says "check this email", "is it ready", "before I send", "review my email". Do not use it to write the email (use Write an email).
- **Steps:**
  1. Read the email. Go through `checklist.md`:
     - the subject is under 60 characters and not ALL CAPS
     - the preview is set
     - every link works and is tagged
     - there is one button
     - the footer has the address and unsubscribe
     - images have alt text
  2. Check the audience: its count and its share not opened in 90 days.
  3. Check the send time: not in the middle of the night where most readers are.
  4. Offer send_test.
- **Output:** a list in which each line is Pass or Fix with what to fix. "Ready to send" only when every line passes.
- **Rules:** FACTS. Never sends.

### 7.3 Campaigns and social

#### Plan a campaign
- **slug:** `plan-a-campaign` (today's plan_campaign) · **speed:** deep · **result:** Campaign
- **tools:** list_campaigns, list_audiences, create_campaign, add_piece, add_task, add_doc, start_from_template, remember
- **description:** Plans a whole campaign from one prompt: goal, dates, audience, the pieces (emails, forms, posts, pages) and the tasks with owners. Use it when someone says "plan a campaign", "launch", "promote", "run a campaign for", "Black Friday", "webinar". Do not use it to write one piece (use the piece's own skill) or for an event's own timeline (use Launch an event).
- **Steps:** today's 8 steps, kept, with the brief template moved to `brief.md`.
- **Rules:** FACTS, CONFIRM, DRAFTS, EDITS, LINKS.

#### Run it as a project
- **slug:** `run-it-as-a-project` (today's project) · **speed:** quick · **result:** Tasks
- **tools:** list_tasks, add_task, change_task, move_task, check_task, comment
- **description:** Runs a campaign as a project: tasks with owners and dates, waits-on, Tia's own tasks done and sent back for review, and comments that mention people. Use it when someone says "make the tasks", "who does what", "timeline", "what's late", "assign". Do not use it to plan the campaign from scratch (use Plan a campaign).
- **Steps:** today's 9 steps, kept.

#### Write social posts
- **slug:** `write-social-posts` (today's write_social) · **speed:** quick · **result:** Post drafts · **needs:** capybaroar
- **tools:** social_channels, social_draft, social_change, social_schedule, brand
- **description:** as today, plus the words people use: "LinkedIn post", "tweet", "thread", "posts for this week".
- **Steps:** today's 6, plus "one post per channel, written for it: LinkedIn longer, X short, Threads casual".

#### Build the pieces
- **slug:** `build-the-pieces` (today's build_pieces) · **speed:** deep · **result:** Drafts
- **tools:** get_campaign, create_form, create_email, create_workflow, add_piece
- **description:** Makes every piece a campaign's plan lists that isn't made yet: forms, emails, the reminder workflow. Use it when someone says "make the pieces", "build everything", "draft it all". Do not use it to plan (use Plan a campaign).
- **Steps:** today's, with create_workflow for reminders now that it exists.

#### Launch an event
- **slug:** `launch-an-event` · **speed:** deep · **result:** Campaign
- **tools:** create_campaign, create_form, create_workflow, create_email, social_draft (when connected), add_piece, add_task
- **files:** `event-timeline.md`
- **description:** Sets up everything for a webinar, meetup or live session: the sign-up form, invites, reminders 1 day and 1 hour before, the follow-up with the recording, and the social posts. Use it when someone says "webinar", "event", "workshop", "live session", "meetup", "AMA". Do not use it for a launch with no date and time (use Plan a campaign).
- **Steps:**
  1. Get the date, time, time zone and where it happens. Ask once if missing.
  2. create_campaign with the event as the goal (sign-ups).
  3. Build the form for the event.
  4. Build a workflow on the form's fill: a confirm right away, a reminder 1 day before, one 1 hour before with the join link, and after it a "Here's the recording" email (the link is a task for a person).
  5. Write the invite email to the chosen audience, 14 and 3 days before.
  6. Social posts at -7, -1 and the day of (when Capybaroar is connected).
  7. Tasks: pick a speaker, test the link, upload the recording. Each has an owner and a date.
- **Hard calls:** an event under 7 days away: shrink to one invite and the reminders, and say so.
- **Output:** the timeline (date, piece) and the campaign card.

### 7.4 Blog and writing

#### Write a post from notes
- **slug:** `write-a-post-from-notes` · **speed:** deep · **result:** Blog post draft
- **tools:** blog_brief, blog_draft, blog_voice, brand (with Arrowsterr: blog_score). It works without Arrowsterr through the Blog's own writer (the `/api/blog/tia` write mode as a tool, `blog_write`).
- **files:** humanizer, plain, proseshape (from `src/lib/writing`)
- **description:** Turns rough notes, a call transcript or bullet points into a blog post in the brand's voice: title, description, slug, tags and body. Use it when someone says "write a blog post", "turn these notes into a post", "article about", "draft a post". Do not use it to change words in a post that exists (use Edit in our voice).
- **Steps:**
  1. Read the notes. Pick the one point the post makes.
  2. Draft with the Blog's writer.
  3. Run humanizer and plain over the draft before showing it.
  4. Title under 60 characters; description under 160.
- **Output:** the post card and 2 lines on what to check.

#### Edit in our voice
- **slug:** `edit-in-our-voice` · **speed:** quick · **result:** Changes to apply
- **tools:** brand, change_email, blog_change, social_change
- **files:** humanizer, enforcer, orwell, redline
- **description:** Rewrites text so it sounds like the brand and not like AI. Changes come as find-and-replace edits the person applies. Use it when someone says "make it sound like us", "less AI", "humanize", "tighten this", "edit this". Do not use it to check facts (use Check the claims).
- **Steps:**
  1. Read the brand voice.
  2. Mark AI patterns (enforcer).
  3. Give at most 8 edits, each with the old words and the new.
  4. Nothing changes until Apply.

#### Check the claims
- **slug:** `check-the-claims` · **speed:** quick · **result:** Claims list
- **files:** claims
- **description:** Finds every claim in a draft (numbers, firsts, bests, customer results) and marks each as backed by the brand facts or sources, or not. It gives an honest rewrite for the ones that aren't. Use it when someone says "fact-check", "is this true", "can we say", "check claims". Do not use it to change the voice.

#### Proofread
- **slug:** `proofread` · **speed:** quick · **result:** Fixes
- **files:** proofread
- **description:** The last check on finished text: typos, repeated words, wrong names and broken links, as a short list of fixes. Use it when someone says "proofread", "typos", "final check".

### 7.5 Results

#### How did it do
- **slug:** `how-did-it-do` (today's report_results, widened) · **speed:** quick · **result:** Report
- **tools:** get_campaign, email_results, social_results, form_results, workspace_numbers, remember
- **description:** Says how a campaign, email, form or post did against its goal, what worked, and one thing to do next. Use it when someone says "how did it do", "results", "how's the campaign going", "did my email work", "numbers". Do not use it for the weekly view across everything (use Weekly digest).
- **Steps:**
  1. Lead with the number against the goal ("212 of 300 sign-ups, 71%").
  2. Name the best source.
  3. Give one next step.
  4. Remember a lesson when something clearly worked or didn't.
- **Output:** 3 lines, then a small table when there are several pieces.

#### Weekly digest
- **slug:** `weekly-digest` · **speed:** quick · **result:** Report
- **tools:** workspace_numbers, form_overview, visitor_feed, list_campaigns, social_results
- **description:** One short read of the last 7 days against the 7 before: sign-ups, emails sent and opened, best form, best email, new companies on the site, and campaigns that need someone. Use it when someone says "weekly report", "this week", "digest", "how are we doing", "Monday update". Do not use it for one campaign (use How did it do).
- **Output:** 5 lines, each a number with its change and the reason when a tool shows one, then "Needs you" items.
- **Later:** a scheduled send to Slack or email, once the person turns it on.

#### Where people stop
- **slug:** `where-people-stop` · **speed:** quick · **result:** Answer
- **tools:** form_overview, form_results, get_form, edit_form
- **description:** Finds the field or page where people give up on a form and suggests the change most likely to lift fills. Use it when someone says "people don't finish my form", "drop-off", "why so few fills", "form conversion". Do not use it to build a new form.
- **Steps:**
  1. form_results gives the drop by field and page.
  2. Name the worst step with its numbers.
  3. Suggest one change: remove the field, make it optional, move it after the email, or split the page.
  4. Offer to make the change in a draft.

#### Which source brings sign-ups
- **slug:** `which-source-brings-sign-ups` · **speed:** quick · **result:** Answer
- **tools:** form_results, get_campaign, visitor_feed, workspace_numbers
- **description:** Ranks where sign-ups come from (each campaign tag, social network, search, AI answers, direct) over 30 or 90 days, and says where to put more effort. Use it when someone says "where do leads come from", "best channel", "attribution", "is LinkedIn working".
- **Rules:** the counts come from form fills by `utm_source` and `utm_campaign`, plus Visitors' sources. Untagged fills are counted as "Not tagged", never spread across the others.

### 7.6 Helpers

#### Create a skill
- **slug:** `create-a-skill` · **speed:** quick · **result:** Skill
- **tools:** use_skill (to read others as examples), propose_skill (new; a Confirm card)
- **description:** Turns a job the team repeats into a skill Tia follows. It asks what the job is, what a good result looks like and what to avoid, then writes the SKILL.md. Use it when someone says "make a skill", "teach Tia", "save this as a skill", "every week I ask you to". Do not use it to run a job once.
- **Steps:**
  1. Ask at most 3 questions: the job, the result, the must-nots.
  2. Read one close Claritia skill as a model.
  3. Write the description with the trigger words.
  4. Write the body with every section.
  5. propose_skill puts it on a card with Personal or Workspace.
- **After a chat:** "Save this as a skill" under a good answer opens this skill with the chat as the example.

#### Build a workflow from words
- **slug:** `build-a-workflow-from-words` · **speed:** deep · **result:** Workflow draft
- **tools:** list_workflows, create_workflow, change_workflow, get_workflow, publish_workflow
- **description:** Builds any workflow from a sentence: "when someone fills the demo form, tag them, wait a day, email them, and alert Sam if they don't open". Use it when someone describes steps with "when", "then", "wait", "if". Do not use it for a welcome series (use Welcome workflow).
- **Steps:**
  1. Read the sentence into a trigger, steps and branches.
  2. Name anything missing (which form? which teammate?) in one question.
  3. create_workflow.
  4. Explain it back in words (get_workflow) so the person can check it.

---

## 8. Data, API and files

### 230_tia_skills.sql

```sql
create table if not exists public.tia_skills (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  scope text not null default 'personal' check (scope in ('workspace', 'personal')),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  files jsonb not null check (jsonb_typeof(files) = 'object' and pg_column_size(files) <= 600000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.tia_skills (workspace_id, scope);
alter table public.tia_skills enable row level security;
-- Workspace skills: everyone in the workspace reads. Personal: the owner only.
create policy "read" on public.tia_skills for select using (
  is_member(workspace_id) and (scope = 'workspace' or owner_id = auth.uid()));
-- Personal: the owner writes. Workspace: owners and admins write.
create policy "write" on public.tia_skills for all using (
  is_member(workspace_id) and (owner_id = auth.uid() and scope = 'personal' or has_role(workspace_id, array['owner','admin'])))
  with check (is_member(workspace_id) and (scope = 'personal' and owner_id = auth.uid() or has_role(workspace_id, array['owner','admin'])));
-- The owner and workspace never change after insert (guard trigger, as Omniscient's 123).

create table if not exists public.tia_skill_uses (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  key text not null check (length(key) <= 80),
  day date not null default current_date,
  uses int not null default 1,
  primary key (workspace_id, key, day)
);
```

The function names `is_member` and `has_role` follow what the database already has; the migration uses the real helpers in use since 190.

### `/api/skills`

| Call | Does |
|---|---|
| `GET ?workspaceId` | Every skill the person can see: Claritia's skills plus rows, with `used30` |
| `GET ?workspaceId&key` | One skill with all its files |
| `POST {workspaceId, files, scope}` | Makes one. Checks the header, the limits and that the name isn't taken. |
| `PATCH {workspaceId, id, files?, scope?, updatedAt}` | Saves. Answers 409 when `updatedAt` is stale. |
| `DELETE ?workspaceId&id` | Deletes |

`/api/agent` POST takes `skill?: string`. It resolves the skill server-side (never trusting text from the client), adds it to the prompt, saves `skill` on the message, and bumps `tia_skill_uses`.

---

## 9. Order of work

| Step | What | Takes in |
|---|---|---|
| 1 | Format, Claritia's skills in the new shape (today's 8 rewritten, plus 6 new ones that need no new tools: Build a lead form, Write a lead magnet, Write an email widened, Check before sending, Proofread, Edit in our voice), `use_skill`, the catalog, the cache key, Deep moving Haiku up | `src/lib/agent/skills/*`, agent.ts, route.ts |
| 2 | The `/` menu, the chip and new-chat cards in every Tia box; sidebar Skills and New chat; Skills page read-only (Explore, a skill's page, Use in chat) | `src/components/app/skills/*`, AgentBar.tsx, ChatView.tsx, nav.ts, Sidebar.tsx |
| 3 | The new tools (Part 6) and the skills that use them: Find the right people, Clean a list, Welcome workflow, Win back the quiet ones, Fix low opens, Launch an event, Build a workflow from words, How did it do, Weekly digest, Where people stop, Which source brings sign-ups | `src/lib/agent/tools/*` |
| 4 | Own skills: 230, `/api/skills`, New skill, Copy and edit, Edit with saves, Create a skill with propose_skill, Popular from uses | migration, API, SkillsView |
| 5 | Library | later plan |

Each step ships as its own PR.

---

## 10. Checks

**Format (`tests/skillFormat.test.ts`):**
- `parseSkill` reads a header with every field.
- A missing `name` or `description` is an error naming the field.
- A file over 40,000 characters, 13 files, and a whole skill over 600 KB are each refused.
- The title comes from `# `, or from the name when there is none.
- `buildSkillMd(parseSkill(x)) === x` for every Claritia skill (they round-trip).

**Claritia skills (`tests/systemSkills.test.ts`):**
- Every skill has the eight sections, a description under 1,000 characters with "Use it when" and "Do not use it", and only tools that exist (checked against `agentTools` plus the new tools).
- No two share a slug.
- Every file a step names exists.
- No skill says "always send" or names `schedule_campaign` or `publish_*` without the word "card".

**Picking (`tests/skillPick.test.ts`):**
- `matchSkills` ranks a title start over a word start over a description match.
- Own skills come before Claritia skills.
- The catalog is cut to 40, with own skills first.
- Unready skills and skills whose app isn't connected are left out of the catalog.

**Turn (`tests/agent.test.ts`, added):**
- A picked skill goes last in the system prompt.
- The cached blocks are byte-identical with and without a skill.
- The cache key changes when the skill's text changes.
- A Deep skill moves Haiku to Sonnet and leaves Opus as Opus.
- A replayed step never calls the model.
- A deleted skill makes the turn go on without it.

**Access (`scripts/skills-rls-check.ts` against a test database):**
- A teammate can't read your Personal skill.
- A member can't write a Workspace skill; an admin can.
- The owner can't be changed.

**Tools:** one test per new tool, with a fake RPC, covering:
- role checks
- the cap of 50
- the Confirm card for save_segment, tag_people and publish_workflow
- an empty result says "none found"

**Browser (`scripts/skills-check.ts`):**
- The `/` menu opens only at the start, filters, picks with Enter, and the chip comes off with Backspace.
- Cards put the starter line in the box and don't send.
- The Skills page in Explore and on a skill.
- Copy and edit opens Edit.
- Light and dark, at 1,280 and 390px. Nothing spills out of its box.

---

## 11. Running cost

There are no new servers or paid services. Every cost is Claude tokens, at the prices in `docs/tia-chat-box.md` (all "check"):

| Model | In / out per million |
|---|---|
| Sonnet 5.5 | $2 / $10 |
| Haiku 5.5 | $0.10 / $0.50 |
| Opus 5.5 | $4 / $20 |

**Per question:**
- **The catalog:** 40 skills × about 60 tokens = 2,400 tokens, cached. After the first question in 5 minutes it's read from the cache at about a tenth of the price: about $0.0005 a question on Sonnet.
- **A skill in use:** its `SKILL.md` is 1,500 to 3,000 tokens, not cached, and about 2,000 more when a step reads a file. That's about $0.006 a use on Sonnet.
- **Deep moving Haiku up:** a Sonnet turn in place of Haiku is about $0.05 more (20,000 in, 1,000 out).
- **The new tools:** database reads only, so no cost beyond the server already paid for.
- **The figures:** drawn in the browser from code shipped with the app, loaded per skill (a few KB each). They add nothing to the bill: $0 at Beta and at Growth.

**A month**, at 300 questions a team, 200 of them with a skill, and 1 in 10 skill uses a Deep skill moving Haiku up:

| Stage | Teams | Catalog | Skills in use | Deep moving up | Total change |
|---|---|---|---|---|---|
| Beta | 50 | about $8 | about $60 | about $50 | about $120 a month ("check") |
| Growth | 500 | about $75 | about $600 | about $500 | about $1,200 a month ("check") |

Replies replayed from the step cache cost nothing, so repeated questions (Weekly digest on the same week) cost less than this.
