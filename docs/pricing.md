# Pricing

Status: built December 29, 2026: a Free plan, new prices, and extra emails and AI credits. Replaces the package prices of
December 19, 2026 and the per-seat plans before them, both kept below as history. The plans live in `src/lib/plans.ts`
and `supabase/migrations/259_free_plan.sql`. The website (`claritia-site`: `/pricing`, the home pricing section,
`pricing.md` and `llms.txt`) says the same.

## Free plan and new prices (December 29, 2026)

| | Free | Growth | Pro | Scale | Enterprise |
|---|---|---|---|---|---|
| Price a month (monthly / yearly) | $0 | $59 / $47 | $199 / $159 | $499 / $399 | Custom |
| Emails a month | 500 | 10,000 | 50,000 | 200,000 | Custom |
| AI credits a month | 100 | 2,000 | 7,500 | 20,000 | Custom |
| Form submissions a month | 100 | 2,500 | 10,000 | Unlimited | Unlimited |
| Social accounts | 1 | 5 | 15 | 50 | Custom |
| Teammates | 1 | Unlimited | Unlimited | Unlimited | Unlimited |
| 10,000 more emails | — | $15, up to 3 | $10, up to 5 | $7 | Custom |
| 1,000 more AI credits | — | $25 | $22 | $18 | Custom |
| Claritia badge on forms | Yes | Removed | Removed | Removed | Removed |

- **The trial** is 14 days of Pro with no card: 1,000 emails, 100 AI credits, 250 submissions and 3 social accounts over
  the whole trial. It has everything Pro has, payments and signatures on forms included; Salesforce and the forms domain
  stay on Scale.
- **After the trial** the workspace is on Free by itself. Nothing is saved and no job runs: `workspace_billing.plan` keeps
  saying `trial`, and `workspace_plan` answers `free` once `plan_trial_end` has passed. So **read the plan from
  `workspace_plan` (server) or `plan_status` (browser), never from the table.** What was used in the month the trial ends
  counts toward Free's limits until the 1st.
- **Free's limits.** Emails past 500 wait for the next month. Submissions past 100 are saved and hidden until a plan is
  picked. No new teammate can be invited (the `invites_plan` trigger) and no new social account connected past 1; people
  and accounts already there stay.
- **Tools.** CRM sync alone needs a plan: `CRM_TOOLS` in `src/lib/plans.ts` and `plan_tool` in 259 on Growth and up,
  Salesforce on Scale. Slack, Google Sheets, Airtable, Notion, ad accounts and the rest are on every plan. A CRM
  connected in the trial stays in Apps; its leads show as skipped, and Send again works after an upgrade.
- **Extras** are billed at the plan's interval (a year is 12 months, no discount) and wait for the first payment, like
  email packs did (`workspace_sends_cap`, `workspace_credits_cap`).
- **Teams that already pay keep their price.** The prices of December 19 (`OLD_PLAN`, `OLD_PACKS`) and the per-seat ones
  (`OLD_SEAT`) still read as today's plan, with today's higher limits. A line in Stripe is swapped for one at today's
  price only when the owner changes that very thing: the plan or its interval, or how many of a pack. Someone with more
  packs than the plan takes now keeps them. Billing shows what each team really pays (`plan_cents`, `extras_cents`).
- **Ship it before January 11, 2027.** No trial has ended before then. Shipped later, emails that waited in an ended trial
  would go out at once, up to 500 a workspace, so clear the old ones first.

Tests: `tests/billing.test.ts` (old prices, extras, and a seat price that equals a pack's), `tests/planLocks.test.ts`,
`tests/pg/plans.pg.ts`, `tests/pg/planLocks.pg.ts`, `tests/pg/sendLimits.pg.ts`.

### Credits by model (January 2027)

One credit used to buy a step on any model, though Opus costs about 40 times what Haiku does. In Tia's chat and the Blog,
where the person picks the model, a step now uses 1 credit on Haiku (the default), 2 on Sonnet and 4 on Opus, times what
that step costs (a blog post is 2, so 4 on Sonnet). A Campaigns task Tia does in the background runs on Sonnet, so it uses
2 a step. Every other tool keeps its credits. `TIA_MODELS` in `src/lib/ai/chatModel.ts`, `tests/planCredits.test.ts`.

The $0.0015 a credit below holds for Haiku. Sonnet and Opus cost about $0.007 to $0.017 a credit ("check"), so a team that
spends every credit on them has a thinner margin than this table shows.

### Margin, used to the limit

| Cost a team a month | Free | Growth | Pro | Scale |
|---|---|---|---|---|
| Tia credits (about $0.0015 each at worst) | $0.15 | $3 | $11.25 | $30 |
| Email on SES, about $0.10 per 1,000 (check) | $0.05 | $1 | $5 | $20 |
| Storage, intake and hosting share (check) | $0.10 | $0.50 | $1 | $2 |
| Social on Capybaroar, tools on Composio (check) | check | check | check | check |
| **Cost** | **About $0.30** | **About $4.50** | **About $17.25** | **About $52** |
| **Gross margin, monthly price, before social and tools** | — | 92% | 91% | 90% |

10,000 more emails cost about $1 to send (check) and 1,000 more AI credits about $1.50.

### Running cost of this change

What it adds: Free teams that keep working after the trial, and the bigger AI credit limits. Mix assumed: Beta, 50 teams
(20 Free, 15 Growth, 10 Pro, 5 Scale); Growth, 500 teams in the same mix; every team used to its limit.

| Item | Beta (50 teams) | Growth (500 teams) |
|---|---|---|
| Free teams, about $0.30 each | $6 | $60 |
| More AI credits on Growth, Pro and Scale | $98 | $975 |
| Composio for tools and ad accounts on Free, per connection | check | check |
| Servers | $0 | $0 |
| **Added per month, at the most** | **About $104 plus Composio** | **About $1,035 plus Composio** |

In that mix new teams pay about $5,370 a month at Beta and $53,700 at Growth, against $4,220 and $42,200 at the old prices.

---

# Package pricing (December 19, 2026), replaced

Flat plans sold by email volume, like Brew (brew.new/pricing). Forms and Social are on every plan, and every teammate
is free.

| | Free trial | Growth | Pro | Scale | Enterprise |
|---|---|---|---|---|---|
| Price a month (monthly / yearly) | $0 for 14 days | $49 / $39 | $149 / $119 | $399 / $319 | Custom |
| Emails | 1,000 in the 14 days | 10,000/month | 50,000/month | 200,000/month | Custom |
| AI credits | 100 in the 14 days | 1,000/month | 5,000/month | 15,000/month | Custom |
| Form submissions | 250 in the 14 days | 2,000/month | 10,000/month | Unlimited | Unlimited |
| Social accounts | 3 | 5 | 15 | 50 | Custom |
| Teammates | Unlimited | Unlimited | Unlimited | Unlimited | Unlimited |
| Claritia badge on forms | Yes | Removed | Removed | Removed | Removed |

- **Email packs** on any paid plan, as many as wanted (up to 20 of each): +10,000 emails for $10/month, +50,000 for
  $40/month, +100,000 for $70/month. Billed at the plan's interval; a year is 12 months with no discount.
- **Feature tiers:** what was on Starter is on Growth (integrations, Slack, e-signatures, Stripe payments on forms,
  custom brand); Pro keeps a custom tracking domain, inbox health and routing by answer; what was on Business is on Scale (your own domain for forms, Salesforce).
  Where people leave, page by page, is on every plan. Removing the badge is on every
  paid plan. Enterprise is a deal billed as Scale with custom limits.
- **Tools on the trial** (December 27, 2026): a trial that hasn't ended has integrations too, so people can try Claritia
  with the tools they already use (`TRIAL_FEATURES` in `src/lib/plans.ts`, `plan_allows` in
  `supabase/migrations/251_trial_integrations.sql`). Salesforce stays on Scale. When the trial ends, connected tools stay
  in Apps but nothing new connects, leads stop going to them (each one shows as skipped, with the plan's line, and Send
  again works after an upgrade) and ad accounts stop being read. Added running cost: $0 at Beta (50 teams) and $0 at
  Growth (500 teams), as the calls go to the tools' own APIs and stop with the trial. Composio's price per connected
  account: check.
- **The trial** is 14 days and needs no card. It starts when the workspace is made, or when a form made in chat before
  sign-up is claimed if that leaves more time. Workspaces made before `supabase/migrations/254_trial_14_days.sql` ran
  keep the 30 days they were promised (`workspaces.trial_days`), and those on the old Free plan the date 225 gave them.
  Its emails, credits and submissions count over the whole trial, across the two months it may span (`plan_carry`). When it ends: sending waits (`send_month_room` is 0), Tia stops (`ai_credit_take`
  refuses), new social posts stop (`mayPost` in `src/lib/social/brandApi.ts`), leads stop going to tools, and forms keep saving every answer,
  hidden until a plan is picked. Picking a plan opens everything and shows every hidden answer.
- **Picking a plan during the trial** keeps the free days: Stripe's `trial_end` is the trial's end, or 49 hours from now
  when that's nearer (Stripe needs 48). The plan opens at once, but until the first payment goes through it sends at
  most Growth's 10,000 emails and email packs wait (`workspace_sends_cap` in 254), so nobody can send in bulk and leave
  unpaid. Settings › Billing says when the first payment is. Only for a workspace that never had a plan (`freeUntil` and `hadPlan` in `src/lib/plans.ts`), so canceling
  and buying again is charged at once. Changing plan or packs in those days keeps the date.
- **Trial emails**: one 3 days before the end and one when it ends, once each, to every workspace still on the trial that
  never had a plan (`docs/getting-started-emails.md`).
- **Social accounts** past the plan's number can't be connected (`/api/social`, 402 with the line).
- **Old plan ids** map over everywhere (`plan_norm` in SQL, `normPlan` in TypeScript): free to trial, starter to
  growth, team to pro, business to scale. A workspace_billing write with an old id is saved as the new one. A Stripe
  subscription still on an old per-seat price (`OLD_SEAT` in `src/lib/billing.ts`) keeps its plan until the owner
  changes plan; the change moves it to the flat price, prorated.

### Built

| Part | Where |
|---|---|
| The plan list, email packs, the trial length, feature tiers | `src/lib/plans.ts` |
| Plan ids, the trial end and whether it's open, caps, sends with packs, social accounts, the trial's carry, credits, the submission counter, what Billing reads | `supabase/migrations/225_package_pricing.sql` |
| Stripe: one plan line at the flat price plus a line per email pack; plan, interval and pack changes in one prorated update | `src/lib/billing.ts`, `src/app/api/billing/checkout`, `src/app/api/billing/change` (takes `packs`) |
| Settings › Billing: the plan or the trial's days left, emails, AI credits and submissions, the three paid plans and Enterprise, email packs | `src/components/app/views/BillingSettings.tsx` |
| Social: the account cap and posts stopping when the trial ends | `src/app/api/social/route.ts`, `src/lib/social/brandApi.ts` |
| Tests | `tests/billing.test.ts`, `tests/pg/plans.pg.ts`, `tests/pg/sendLimits.pg.ts`, `tests/pg/planLocks.pg.ts` |

### Locked features, shown (December 23, 2026)

People on a lower plan see what the next ones add, each with a Hairline drawing that answers the pointer. The words and
drawings are in `src/lib/planPeeks.ts`; the parts are in `src/components/app/PlanLock.tsx`.

| Part | Where it shows |
|---|---|
| `PlanPeek`: the drawing, what it does, Upgrade | The locked screen itself: a tool's sheet in Apps, a form's Sync tab, Left early in a form's Results (its tab shows a lock), Tracking domain and Inbox health in Settings › Sender, Settings › Link domain |
| `PlanCards` and `PlanTable` (`src/components/app/views/PlanCards.tsx`): the plans as on the website, and every plan side by side, read from `src/lib/plans.ts` | Settings › Billing |
| `PlanNudge`: a small card naming what the next plan adds | The sidebar, for owners, on windows 1,280px and wider. Closing it is kept on that computer until the plan changes |

Only owners get Upgrade; everyone else reads that an owner can move the team. Routing by answer isn't shown: it has no
screen since Scheduling was removed. Tests: `tests/planPeeks.test.ts`.

Running cost: $0 at Beta (50 teams) and $0 at Growth (500 teams). The plan was already read, and drawings run in the browser.

### Margin, used to the limit

| Cost a team a month | Trial (14 days) | Growth | Pro | Scale |
|---|---|---|---|---|
| Tia credits (about $0.0015 each at worst) | $0.15 | $1.50 | $7.50 | $22.50 |
| Email on SES, about $0.10 per 1,000 (check) | $0.10 | $1 | $5 | $20 |
| Storage, intake and hosting share (check) | $0.10 | $0.50 | $1 | $2 |
| Social on Capybaroar (check) | check | check | check | check |
| **Cost** | **About $0.35** | **About $3** | **About $13.50** | **About $44.50** |
| **Gross margin, monthly price, before social** | — | 94% | 91% | 89% |

An email pack costs about $1, $5 and $10 to send in full (check), against $10, $40 and $70.

### Running cost of this change

Mix assumed: Beta, 50 teams (20 on the trial, 15 Growth, 10 Pro, 5 Scale), about $4,220 a month in revenue. Growth,
500 teams in the same mix, about $42,200 a month.

| Item | Beta (50 teams) | Growth (500 teams) |
|---|---|---|
| Teams on their plans, used to the limit | About $410 | About $4,100 |
| Stripe Billing, 0.7% of billing (check) | $30 | $295 |
| Card fees, 2.9% plus $0.30 a charge (check) | $131 | $1,314 |
| Capybaroar per social brand (check) | check | check |
| **Added per month** | **About $570 plus Capybaroar** | **About $5,700 plus Capybaroar** |

The code adds nothing to the server bill: no new service, job or table.

### Running cost of the 14-day trial, free days kept and trial emails (December 28, 2026)

| Item | Beta (50 teams) | Growth (500 teams) |
|---|---|---|
| Trial emails, 2 a new workspace, on the current Resend plan (check the monthly cap) | $0 | $0 |
| Servers: one more small query in a run that's already there | $0 | $0 |
| Plan limits used during free days, before the first payment | Up to about $25 for each team that uses a whole month's limits (mostly AI on Scale, check) | The same for each team |
| **Added per month, normal use** | **About $0** | **About $0** |

A shorter trial costs less: its limits are the same, over 14 days. Emails are held at 10,000 until the
first payment, about $1 on SES (check).

---

# Per-seat pricing (November 3, 2026), replaced

## Part 1. The market

Form tools:

| Tool | Free | Paid | Model |
|---|---|---|---|
| Typeform | Low response cap | Basic $28, Plus $56, Business $91, Growth Flow $266 a month yearly (100 to 10,000 responses). Its page shows two price sets (check) | Flat, by responses |
| Fillout | 1,000 responses, unlimited seats | Starter $15, Pro $40, Business $75 a month. Partial submissions on Business | Flat, by responses |
| Jotform | 5 forms, 100 submissions | Bronze $34, Silver $39, Gold $99 a month yearly (1,000 to 10,000 submissions). One user | Flat, by submissions |
| involve.me | 50 submissions or 500 visits | Start $29, Grow $69, Scale $139 a month yearly (3 to 25 live funnels) | Flat, by funnels |
| Heyflow | About 100 leads, 1 flow (check) | €49 to €239 a month (check, its page blocks automated reading) | Flat, by responses |

Schedulers and routing:

| Tool | Free | Cheapest plan that routes | Model |
|---|---|---|---|
| Calendly | 1 event type, 1 calendar, confirmations only | Teams $16 a seat yearly, $20 monthly. Reminders from Standard ($10 to $12) | Per seat |
| Cal.com | 1 user, unlimited events, email and SMS reminders | Teams $12 a user yearly | Per seat |
| OnceHub | 1 user, 1 calendar, 1 link | Route $19 to $23 a seat (check which is yearly) | Per seat |
| RevenueHero | None | Essentials $79 plus $25 a seat yearly, $99 plus $35 monthly | Plan fee plus seats |
| HubSpot Sales Hub | 1 meeting link | Professional $90 to $100 a seat (check which tier routes forms) | Per seat |
| Chili Piper | None | Growth $15,000 a year with 15 seats, then $45 a seat | Yearly only |
| Default | None | Growth $12,000 a year plus $540 a seat a year | Yearly only |

What the market does:
- Schedulers and routers charge per seat. Form tools charge one price and cap responses.
- Yearly billing saves 17 to 31%.
- Six of the seven form and scheduling tools have a free plan.
- Removing the badge, partial submissions, routing and Salesforce sit on the higher tiers almost everywhere.
- AI is sold on top: Calendly Plus, Cal.ai at $0.29 a minute, involve.me credits.

## Part 2. How Claritia prices

Changed November 3, 2026, the same day: from a plan price with 1 seat in it plus a price for each extra seat, to one
price per seat, so the website reads like Calendly and Cal.com.

1. **One price per seat**, like Calendly and Cal.com. A seat is a teammate people can book a meeting with. Everyone
   who builds forms, edits workflows or reads results is free.
2. **Monthly billing.** Yearly saves 20%.
3. **A free plan** for 1 seat. No card needed.

## Part 3. Plans

| | Free | Starter | Pro | Business |
|---|---|---|---|---|
| Price per seat/month (monthly / yearly) | $0 | $15 / $12 | $39 / $31 | $79 / $63 |
| Seats | 1 | Unlimited | Unlimited | Unlimited |
| Editors | Unlimited | Unlimited | Unlimited | Unlimited |
| Forms | Unlimited | Unlimited | Unlimited | Unlimited |
| Submissions/month | 250 | 2,000 | 5,000 | Unlimited |
| Additional form submissions | — | $5 per 1,000 | $5 per 1,000 | — |
| AI credits/month | 100 | 500 | 2,000 | 5,000 |
| Workflow emails/month | 1,000 | 10,000 | 50,000 | 200,000 |
| Calendars per seat | 1 | 6 | 6 | 6 |
| Meeting types | 1 | Unlimited | Unlimited | Unlimited |
| Claritia branding | Badge | Small badge | Removed | Removed |

Calendars per seat count one person's own calendar accounts (a work Google Calendar and a personal Outlook, say), as
Calendly's do: 1 on Free and 6 on every paid plan. They never add people to book. Everyone in a round robin, team pool
or owner-first meeting is a host on that meeting type, and every host is a seat.

### Plan rules

- **An AI credit** is one thing Tia does when asked: write a form, add questions, write a meeting's text, draft a
  follow-up. A small change is 1 credit, a whole new form is 10. A step replayed from cache uses no credits.
- **Past the submission cap** the form keeps working, every submission is saved and its deliveries and workflows run
  as usual. On Free, submissions past 250 stay hidden on screen and in the CSV until the team upgrades or the month
  turns. Paid plans will pay $5 per 1,000 extra (counted now, not billed yet). A lead is never dropped. Counts reset on
  the 1st of each month for every plan.
- **Past the AI credit cap** Tia stops until the month resets. Forms, booking and workflows keep running.
- **Workflow emails** count each workflow or campaign email once, when it's sent. Past the month's emails they wait in
  line, never skipped or dropped, and go when the month turns or the team upgrades. Meeting emails, alerts and form
  auto-replies don't count. Sending pauses on its own when spam complaints reach 0.2% or hard bounces 5% of the
  week's sends (with enough sent to judge), and Settings › Sending shows why, with Resume
  (`supabase/migrations/144_send_limits.sql`).
- **Reminders** never go out for a canceled or moved meeting.

## Part 4. Every feature

The website's pricing page, in the owner's words (`claritia-site`, `tools/pricing.py`). "Soon" marks a feature that
isn't built yet.

**Free**
- Forms: Unlimited forms, Multi-page forms + progress bar, 15 field types, File uploads, Conditional logic and step skips, Calculations and formulas, Hidden fields (UTM tags, page, referrer), Pre-fill from the link, Checks on every field, Thank-you screen, 18 form styles, 435 form templates, Works on phones and by keyboard
- Meetings: Calendars per seat (1), Meeting types (1), Google Calendar and Outlook, Google Meet, Teams and Zoom links, Meeting booking inside forms, Working hours, buffers, notice and daily caps, The visitor's time zone and language, Reschedule and cancel links
- Sharing: Share form by link, Embed form with one script tag, Popup embed, QR code
- Automation workflows: Confirmation email with a calendar invite, Email reminders a day and an hour before, Emails when a meeting moves or is canceled
- Tia, the AI form builder: Build a form from plain language sentence, Add and fix questions, Write a meeting's text
- Integrations: Webhooks, CSV export, Embeds on WordPress, Webflow, Framer, Shopify and Squarespace, Google Analytics, Google Tag Manager, Meta Pixel and Google Ads tags, Google Forms import
- Security & Compliance: Cloudflare spam protection, Honeypot and rate limit, Disposable email blocking, GDPR wording
- Results: Every answer and booking saved, Repeat people merged by email, Views, starts and answers for each form
- Help: Help center, Email help

**Starter**, everything in Free, plus
- Forms: e-Signatures, Stripe payment, Redirect on completion, Custom brand
- Meetings: Calendars per seat (6), Meeting types (Unlimited), Booking pages for each person and the team, Group meetings with a guest limit, One-off meetings and single-use links, Secret meeting types, Meeting polls, Paid meetings with Stripe, Questions on the booking page, Copy open times into an email
- Automation workflows: Your own wording and times, Follow-up the next day until they book
- Integrations: HubSpot, Omniscient, Pipedrive, Attio, Close, Zoho CRM, Dynamics 365, GoHighLevel, Freshsales, Copper, Keap and monday CRM, Slack, Microsoft Teams and Discord, Google Sheets, Airtable, Notion, Excel Online, PostgreSQL and MySQL, Mailchimp, Klaviyo, ActiveCampaign, Brevo, Kit and MailerLite, Emails from your own Gmail or Outlook, Linear, Trello, ClickUp, monday.com, SmartSuite, Zendesk, Freshdesk and Intercom, Google Docs, DocuSign and PandaDoc, Files to Google Drive, OneDrive, Dropbox, Box and Amazon S3, Segment, PostHog, Mixpanel and Amplitude, Meta Conversions API and Google Ads offline conversions, Text and WhatsApp messages on your own Twilio, Webex and Whereby links, PayPal and Square payments, Answers and bookings from Typeform, Tally, Webflow, Calendly and Cal.com
- Help: Email help (Within 1 business day)

**Pro**, everything in Starter, plus
- Forms: Follow-up emails from your own domain, Form translation (Soon), Block duplicate answers (Soon)
- Meetings: Round robin with weights and priority, Meetings with everyone free, Team pools, Daily and weekly limits for each person, Away days
- Sharing: Remove Claritia branding
- Automation workflows: Thank-you after a held meeting, No-show follow-up with the reschedule link, SMS reminders (100/month) (Soon)
- Routing: Route by any answer to a meeting and a person, Route by past answers, Routing log
- Help: Email help (Priority)

**Business**, everything in Pro, plus
- Forms: Partial answers, Drop-off by question, A/B testing (Soon), Ad pixels (Soon), Your own domain for forms and booking pages
- Meetings: Owner first (the person's owner in your CRM), Double round robin (one from each of two teams)
- Automation workflows: SMS reminders (300/month) (Soon)
- Integrations: Salesforce
- Help: Chat help

Built and still in the app, no longer listed on the pricing page: answer piping, custom endings by answer, a copy of
the answers emailed to the person, full style control, your site's look copied in, and Tia's brief before each call.

## Part 5. Side by side

A team with 10 seats, per month (monthly / yearly billing):

| Tool | Cost |
|---|---|
| Calendly Standard | $120 / $100 |
| Cal.com Teams | $120 (yearly) |
| Claritia Starter | $150 / $120 |
| Calendly Teams | $200 / $160 |
| OnceHub Route | $230 / $190 (check) |
| **Claritia Pro** | **$390 / $310** |
| RevenueHero Essentials | $449 / $329 |
| **Claritia Business** | **$790 / $630** |
| HubSpot Sales Hub Pro | $900 to $1,000 (check) |
| Chili Piper Growth | $1,250 (yearly only) |
| Default Growth | $1,450 (yearly only) |

## Part 6. Margin

What one team costs Claritia on each plan, used to the limit:

| Cost a team a month | Free | Starter | Pro | Business |
|---|---|---|---|---|
| Tia credits (about $0.0015 each at worst, mostly Haiku) | $0.15 | $0.75 | $3 | $7.50 |
| Email on SES, about $0.10 per 1,000 (check) | $0.05 | $0.20 | $0.50 | $1 |
| SMS on Twilio, about $0.01 with fees (check, once built) | — | — | $1 | $3 |
| Storage, intake and hosting share (check) | $0.10 | $0.30 | $0.50 | $1 |
| **Cost** | **About $0.30** | **About $1.25** | **About $5** | **About $12.50** |
| Each seat (calendar sync, reminders) | — | $0.50 | $0.50 | $0.50 |
| **Gross margin, 1 seat, monthly price** | — | 88% | 86% | 84% |

## Part 7. Running cost of this change

Mix assumed, with 3 seats on each paid team:
- Beta: 20 Free, 15 Starter, 10 Pro and 5 Business teams, about $3,030 a month in revenue.
- Growth: 200 Free, 150 Starter, 100 Pro and 50 Business teams, about $30,300 a month.

| Item | Beta (50 teams) | Growth (500 teams) |
|---|---|---|
| Teams on their plans, used to the limit (Part 6) | $182 | $1,823 |
| Stripe Billing, 0.7% of billing (check) | $21 | $212 |
| Card fees, 2.9% plus $0.30 a charge (check) | $97 | $969 |
| **Added per month** | **About $300** | **About $3,004** |

That keeps about 90% of revenue at both stages. Claude tokens are inside the first line. Per-seat pricing raises the
revenue in this mix by about two thirds; the Stripe and card fees grow with it, and nothing else changes.

## Part 8. Built (November 3, 2026)

| Part | Where |
|---|---|
| The plan list: prices per seat, limits, which plan has each feature, AI credits per Tia step | `src/lib/plans.ts` |
| Plan ids (Team became Pro), interval and seats billed; caps; this month's usage; the submission counter and the hidden flag; credits taken and given back; seats; the meeting type and calendar checks; what Billing reads | `supabase/migrations/120_plans.sql`, `121_seat_words.sql`, `122_seat_pricing.sql` (6 calendars per seat on every paid plan) |
| Stripe: products made once, one seat line priced from the plan list with the seats as its quantity, monthly or yearly; plan changes in place, prorated; the seat count kept in step after each meeting type save and before each renewal (`invoice.upcoming`). A subscription from before per-seat pricing (a plan line with 1 seat in it and an extra-seat line) still reads with every seat, and the next seat sync folds the two into one seat line in a single prorated update | `src/lib/billing.ts`, `src/lib/billingHosts.ts`, `src/app/api/billing/` |
| Settings › Billing: the plan, this month's submissions, AI credits and seats, the four plans monthly or yearly | `src/components/app/views/BillingSettings.tsx` |
| Tia steps charged before the model runs; a cached step, unasked work and a failed call cost nothing | `src/lib/ai/cache.ts` |
| Limits enforced: the Claritia badge under live forms (full on Free, small on Starter, none from Pro, `formBadge` in `src/lib/plans.ts`), meeting kinds by plan, Free's 1 meeting type, 1 seat, paid meetings on Starter and up, calendars per seat, branded booking pages on Starter and up, the link domain on Business, Left early (partial fills) on Business, hidden submissions past Free's cap | `src/app/api/meetings/_lib/seat.ts`, `src/lib/meetings/providers/connect.ts`, `src/app/api/link-domain/route.ts`, `src/components/app/forms/Submissions.tsx` |
| Tests: the plan list, seat prices, the checkout line, subscriptions old and new, seat sync, folding an old extra-seat line in one update (and a retry changing nothing), plan changes, the webhook, AI credits, hidden fills; on Postgres, two fills racing for Free's last slot, twenty at once, repeats and spam, two Tia steps racing for the last credits, the meeting type and calendar checks (the 7th calendar on a paid plan refused) | `tests/billing.test.ts`, `tests/planCredits.test.ts`, `tests/pg/plans.pg.ts` |

### Plan locks (November 19, 2026)

Each lock is in `FEATURES` in `src/lib/plans.ts`, says where it is in one line (`lockLine`: "Meeting polls are on
Starter and up.", "Salesforce is on Business.") and is held in three places: the screen (the line, the plan's badge
and Upgrade, `src/components/app/PlanLock.tsx`), the route or job that runs it (`lockFor` in `src/lib/planGate.ts`),
and the database (`supabase/migrations/171_plan_locks.sql`, the same line word for word).

| Feature | Plan | Held where |
|---|---|---|
| Meeting polls, one-off meetings, single-use links | Starter | New link (`/api/book/links`, Slack's /book), the `meeting_links` trigger; a link or poll on a lower plan shows as closed to guests and takes no booking or vote; the host can't book a poll's winner |
| Integrations: connecting a tool (everything in Settings › Integrations but the webhook and Google Forms import), sending a form's leads to a tool or Slack, fills and bookings coming in from Typeform, Tally, Webflow, Calendly and Cal.com | Starter | `/api/sources/connect` and every sign-in's way back (`connectSource`), `/api/forms/destination`, the delivery (`sendDelivery`: skipped with the line, Send again works after an upgrade), the incoming hooks job (they wait, staged, until an upgrade), the `sources` and `form_destinations` triggers |
| Salesforce | Business | The same places as Integrations |
| Signatures and payments on forms | Starter | Publishing (`/api/forms/publish`, the MCP's publish_form; `src/lib/forms/planLocks.ts`); Form Studio's Add field marks them |
| Routing by answer and by past answers | Pro | The router (`route` in `src/lib/router/server.ts`: below Pro the rules don't run and every lead takes the policy's default path); publishing a form leaves its conditions out and says so |

A workspace that moves to a lower plan keeps every link, vote, tool, destination, fill, payment and meeting, and can
still delete them; only new ones and new runs stop. Booked meetings are never canceled. A plan read that hiccups is
tried again (150 ms, then 450 ms); a plan that still can't be read lets the work through, and the database still holds
every new link, tool and destination to the plan. Tests: `tests/planLocks.test.ts` (flaky plan reads on routing,
delivery and links) and `tests/pg/planLocks.pg.ts` (links made while the plan changes).

Not held back yet: billing for extra submissions (counted, not billed), the routing log, and the smaller Starter and
Pro meeting features (secret meeting types, questions on the booking page, copy open times, away days, daily and
weekly limits for each person). Workflow steps that post to Slack, Teams or Discord or send texts aren't held back
either.

### Running cost of the locks

Nothing new on the bill: the plan is one small database read, kept a minute on the booking and routing paths.

| | Beta (50 teams) | Growth (500 teams) |
|---|---|---|
| Added by this build | $0 | $0 |

### Running cost of this build

Nothing new on the bill beyond Part 7. Stripe products, prices and webhooks cost nothing; the extra calls are a few
Stripe API requests a day per paying team (free), and folding an old subscription into one seat line is one more call,
once. The usage counters are one small row a workspace a month.

| | Beta (50 teams) | Growth (500 teams) |
|---|---|---|
| Added by this build | $0 | $0 |

---

## Sources

- [Calendly](https://calendly.com/pricing), [Cal.com](https://cal.com/pricing), [Cal.ai](https://cal.com/ai)
- [Typeform](https://www.typeform.com/pricing), [Fillout](https://www.fillout.com/pricing),
  [Jotform](https://www.jotform.com/pricing/), [involve.me](https://www.involve.me/pricing)
- Heyflow: [Capterra](https://www.capterra.com/p/212782/heyflow/pricing/), [Toolradar](https://toolradar.com/tools/heyflow/pricing)
- [OnceHub](https://www.oncehub.com/pricing), [RevenueHero](https://www.revenuehero.io/pricing),
  [HubSpot Sales Hub](https://www.hubspot.com/pricing/sales), [Chili Piper](https://www.chilipiper.com/pricing),
  [Default](https://www.default.com/pricing)
