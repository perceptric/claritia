# Campaigns run by chat (Tia's tools, skills and memory)

Campaigns is a sidebar item above Audiences. A team asks Tia for a campaign ("Plan a webinar on Dec 10 with 300
sign-ups"), and she writes the plan, makes each piece in the app it belongs to, and keeps a running list of what
she made. Every piece opens in its own editor, so a person can change the final words by hand. Email moved to
"Emails" in the sidebar so the two names don't clash.

Migration: `supabase/migrations/216_campaign_plans.sql`. Browser check: `scripts/campaigns-check.ts`.

## Part 1: the data (216)

- `campaign_plans`: name, status (planning, running, done), start and end days, owner, goal and goal count, brief,
  link tag (`utm_campaign`), audience, channels, made by Tia or a person.
- `campaign_items`: one row per piece. Kind (email, social, blog, form, page, workflow, meeting, other), app
  (Claritia, Capybaroar, Arrowsterr), title, channel, when it goes out, status (idea to done, or failed), `ref` (the
  id in its app), note, made by.
- `campaign_tasks`: the to-do list (text, done, who, due).
- `tia_notes`: Tia's memory for the team (goal, audience, lesson, fact; 500 characters each).
- `agent_chats.plan_id`: a campaign's chat.
- Limits per team: 200 campaigns, 300 pieces and 200 tasks per campaign, 60 notes.
- `campaign_plans_overview` gives the list with pieces, the next piece and sign-ups. `campaign_plan_signups` counts
  form fills whose `utm_campaign` matches the link tag, by source and by day, with spam and tests left out.
- Capybaroar and Arrowsterr are on every plan (`plan_tool`).

## Part 2: Tia's tools (`src/lib/agent/campaignTools.ts`)

- Campaigns: `list_campaigns`, `get_campaign`, `create_campaign`, `change_campaign`, `add_piece`, `change_piece`,
  `remove_piece`, `add_task`, `check_task`.
- Memory and skills: `remember`, `forget`, `read_skill`.
- Social (Capybaroar): `social_channels`, `social_draft`, `social_change`, `social_schedule`, `social_results`.
- Blog (Arrowsterr): `blog_voice`, `blog_brief`, `blog_draft`, `blog_score`, `blog_change`, `blog_publish`.
- `social_schedule` and `blog_publish` show a Confirm card first. Posts and drafts are saved as drafts otherwise.
- The social and blog tools are offered only when the app is connected in Apps.
- Every tool returns what it made, and the chat shows each as a link to the campaign or the piece.
- A piece a person changed by hand is theirs: Tia changes it only when asked.
- Tia can take up to 12 steps a turn (was 6).

Both apps are reached over their MCP endpoints (`https://app.capybaroar.com/api/mcp`,
`https://app.arrowsterr.com/api/mcp`) with the team's API key, saved sealed like other app keys
(`src/lib/agent/suite.ts`, `src/lib/sources/suiteApps.ts`).

## Part 3: skills and memory

Skills are short playbooks in `src/lib/agent/skills.ts`: `plan_campaign`, `find_people`, `write_email`,
`write_social`, `write_blog`, `build_pieces`, `respect_edits`, `report_results`. Tia sees a one-line index of them
on every turn and reads a full skill with `read_skill` when she needs it, so the long text is only paid for on the
turns that use it.

Memory is the team's notes. Tia saves a note with `remember` when she learns something that should last (a goal, an
audience, what worked), and every turn starts with the notes, today's date, the connected apps and the open
campaign. People see and delete notes on Campaigns › Tia's notes.

## Part 4: the screens (`src/components/app/campaigns`)

- Campaigns: a first screen ("Plan a campaign with Tia") until there's one, then a table with tabs All, Planning,
  Running and Done (name, status, dates, pieces, next, sign-ups of the goal). Since December 21, 2026 Tia is the
  Ask Tia box at the foot, as on every page, and her chat opens in a column on the right only once asked (a request
  the page sends, like Write it or Schedule, opens it too). With no campaigns, the page is Tia's face, "What are we
  launching?" and the box in the middle.
- A campaign: Notion-style properties (status, dates, goal, audience, channels, link tag), the brief, the plan as a
  table or a calendar, tasks, and results (sign-ups of the goal and where they came from). Tia's chat (the foot box,
  then the column once asked) is the campaign's own.
- A piece: social posts open in a post editor (text with each channel's limit, a thread, a day and time) and blog
  posts in a draft editor (title, meta, Markdown, word count, Score). Save writes back to Capybaroar or Arrowsterr
  (`/api/campaigns/piece`). Emails, forms, pages and workflows open in their own Claritia editors.
- Addresses: `/campaigns`, `/campaigns/notes`, `/campaigns/<id>`, `/campaigns/<id>/piece/<piece>`.

## Part 5: headless

People tell Tia what they want and say yes or no. Editing by hand is the exception.

- Campaigns opens on one prompt, "What are we launching?", with three ideas and a line showing where each piece is made
  (Claritia, and Capybaroar and Arrowsterr with Connect until they're connected). There's no name box: the chat that
  makes a campaign becomes that campaign's chat, and the campaign opens as soon as Tia has made it (`madePlanOf`,
  the reply's `planId`). The campaigns sit in a table under the prompt. New focuses the prompt.
- A campaign opens as a report: status and dates, then Goal (sign-ups of the goal with a bar), Pieces out and Next.
- Needs you lists the pieces that wait on a person. A draft has Approve (it becomes Ready; the words stay Tia's) and
  Change (puts `Change "<piece>": ` in Tia's box). A piece not written yet has Write it. Approve all takes every
  draft. Approved pieces get Schedule with Tia, which asks Tia to schedule them, with her Confirm card first.
- The plan is read-only (table or calendar), with "changed by hand" on a person's piece. The brief, audience,
  channels and link tag show as text. Tasks and Where sign-ups came from stay.
- Edit opens every field (status, dates, goal, audience, channels, brief, each piece's day and status, adding and
  removing pieces). Done closes them.

## Part 6: social accounts built in (Capybaroar's partner API)

Social posts work the way Morning Telos does it: Capybaroar runs behind Claritia and nobody sees it.

- Claritia holds one partner key (`CAPYBAROAR_PARTNER_KEY`, from Settings › API › New partner key in Claritia's own
  Capybaroar workspace). Each Claritia workspace gets one Capybaroar brand (`external_id` is the workspace id) and a
  brand key that sees only that brand, saved sealed as the workspace's `capybaroar` source (`ensureBrand`,
  `src/lib/social/partner.ts`). Tia uses the brand key on Capybaroar's MCP like before (`suiteKey`).
- Social › Accounts (`/social/accounts`, `src/components/app/social/AccountsPage.tsx`; it was Campaigns › Social
  accounts, and `/campaigns/accounts` still opens it, `docs/social-plan.md`) lists the connected accounts with
  Connected or Needs reconnect, Reconnect and Disconnect, and a button per network. A network button calls
  `POST /api/social` (connect), which makes the brand the first time (owners only), starts the connect and sends the
  person straight to the network's own sign-in. The network sends them back to `/campaigns/accounts` with
  `cb_status`: connected shows a toast, an error shows its reason in plain words (`REASON_TEXT`), and a pick shows
  the Pages or accounts the network shared, with checkboxes and Connect N.
- Capybaroar is gone from Apps (`builtIn` in the catalog). The start page shows Social posts with the connected
  networks, or No accounts yet and Connect accounts. Every word people and Tia see says social accounts; Tia is told
  never to name the tool behind them. Arrowsterr stays a key in Apps.
- Checks: `tests/socialAccounts.test.ts`, and `scripts/campaigns-check.ts` against a stand-in partner API (the list,
  Needs reconnect, a connect that comes back with a pick).

To turn it on:

1. In Claritia's own Capybaroar workspace, make a partner key (Settings › API › New partner key).
2. Set `CAPYBAROAR_PARTNER_KEY` on `claritia-web`. Without it, Social accounts says it isn't set up yet.
3. Add `app.tryclaritia.com` to Capybaroar's `PARTNER_RETURN_HOSTS`, so the networks can send people back.
4. Later: point Capybaroar's partner webhook (`PUT /api/partner/webhook`) at Claritia for lost accounts.

## Part 7: no blog posts or SEO

Campaigns are emails, forms, pages, workflows, meetings and social posts. The blog chip, the blog idea, Tia's blog
tools and the write_blog skill are gone, Tia is told never to plan or offer blog posts, and Arrowsterr is gone from
Apps. Old blog pieces still show on their campaigns. The blog code stays in `campaignTools.ts` unused.

## Running cost

No new server. Social accounts run on Claritia's own Capybaroar partner
account, billed per brand (one per workspace) at Capybaroar's partner price (check); it's our own product, so the cost
is its servers, already paid. The cost is Claude
tokens for Tia (Sonnet 5.5 at $2 in and $10 out per million tokens, from `src/lib/ai/cache.ts`, check).

- A campaign built in chat takes about 10 turns of up to 12 steps, around 150k tokens in and 15k out: about $0.45.
- A skill read adds 2k to 5k tokens on the turns that use it. Notes add at most 60 short lines.
- Assume 20 campaigns per team a month, plus everyday chat about them.

| Stage | Servers | Services | Claude tokens | Total |
| --- | --- | --- | --- | --- |
| Beta (50 teams) | $0 | $0 | about $300 (check) | about $300 a month |
| Growth (500 teams) | $0 | $0 | about $3,000 (check) | about $3,000 a month |

Each turn goes through the step cache, so a repeated question costs nothing.
