# Newsletters v3: the whole loop, writer to reader

The design is the "Substack level" page of the newsletter canvas (https://claude.ai/artifact/JJ2peX1fykLt1vrjyHEVQG).
It replaces `docs/newsletter-writer-plan.md` (R1 to R4 are all in here). A newsletter becomes one place with its own
menu, a writer made for words, a publish step that also covers the website, post pages people can like and comment
on, and pages to know and grow the readers. Brand: `docs/brand.md` in the app; the public pages keep the newsletter's
own look (serif titles, its logo).

## The app: one newsletter, one menu

Address `/emails/newsletters/<topic>/<tab>`; the sidebar keeps Newsletters lit. Left of the page, the newsletter's menu:
logo, name, web address, then Home, Posts, Subscribers (with the count), Stats, Grow, Website, Settings. On a phone the
menu sits above the page.

| Screen | Address | What's on it |
|---|---|---|
| Home | `<topic>` | "Good morning, <name>", a Start writing box, three post ideas from Tia (made from what readers opened, once a day), four numbers (subscribers, post views 30 days, open rate, paid per month), the posts card (Published, Drafts, Scheduled), latest comments with Reply, and a Grow checklist (domain, signup form, welcome email, a recommendation, paid plans) that folds away when done |
| Posts | `<topic>/posts` | Every post with Published, Drafts and Scheduled, views, opens, likes, comments, new subscribers |
| Writer | `<topic>/write/<email>` | Title, subtitle, author, the body as a document, a small toolbar (bold, italic, link, heading, quote, list, picture, divider, button, subscribe box) and Tia on a selected paragraph (Use this / Keep mine). Saves as you type. Preview, Continue |
| Publish | `<topic>/publish/<email>` | Who gets it (Everyone, Paid only, Only on the website), on the website (who can read it, comments: everyone, paid, off), when (now or a time), checks (domain, title, links, footer), an email preview, then Send / Schedule / Publish |
| Live | `<topic>/live/<email>` | "Sent to N and live on the web", the link with Copy, share to LinkedIn, X and Threads, a LinkedIn post Tia wrote, and the first numbers as they come in |
| Report | `<topic>/issues/<email>` | Kept from v2, plus likes, comments and views |
| Subscribers | `<topic>/subscribers` | Four numbers, search, All / Paid / Most engaged / Not opening, a table (engagement from the last 5 posts, came from, joined, plan); a row opens the reader: opens, clicks, referred, their answer, and what they did, newest first. Add people, Import, Export |
| Stats | `<topic>/stats` | 7, 30, 90 days: new subscribers, post views, open rate, paid per month, each with the change; new subscribers by day (free and paid); posts (views, opens, likes, new subscribers); where new readers come from; one note from Tia |
| Grow | `<topic>/grow` | Recommendations (the ones you recommend, with how many readers each sent you, and the ones recommending you), reader referrals (on/off, three reward steps, who shared), paid subscriptions (connect Stripe, monthly, yearly and founding prices), the signup form code, Move from another tool |
| Website | `<topic>/website` | The site's address, archive on/off, hide from search, RSS, about text, the question after signup |
| Settings | `<topic>/settings` | Name, address, logo, description, double opt-in, after signup, confirm email words, preference page, sender, delete |

Welcome email: Settings and the Home checklist open the welcome email in the same writer with one switch, On / Off.
The workflow is made and published behind it, and still shows under Workflows.

## The writer and the email document

Posts stay `emails` rows (kind `broadcast`, on the newsletter's topic), so sending, reports, A/B tests and the canvas
all keep working. The writer reads and writes the same `doc`: each block of the document maps to one email block
(paragraphs to `text`, headings, `quote`, `list`, `image`, `divider`, `button`, and a new `subscribe` box on the web
that is a button in email). A block the writer can't edit (one made on the canvas) shows as a locked card with "Open
in designer". The title is the subject and the subtitle is the preview text, as on Substack. Open in designer stays in
the ⋯ menu.

## The website (public pages, no scripts)

Pages stay server-made HTML with `script-src 'none'`. Every action is a plain form post.

- Readers sign in by email: "Sign in to like and comment" sends a one-time link (15 minutes) to a subscriber. The link
  sets a reader cookie (`SameSite=None; Secure; HttpOnly`, signed, 90 days, one per newsletter). A new subscriber is
  signed in at once.
- Post page: masthead with Subscribe, title, subtitle, byline with Like (count) and comment count, the post, a
  subscribe box after the third paragraph and at the end, comments (newest first, the author's replies marked), and
  three more posts.
- Paid-only posts show the first part and a Subscribe card to everyone who isn't paid.
- Views: one count per page load from a person (bots and the team skipped), kept by post and day.
- After subscribing: `/n/<slug>/joined`. Check your inbox (double opt-in) or You're in, the newsletter's
  recommendations to join in one click, its question (if it has one), and three posts to start with.
- Referral links `/n/<slug>/r/<code>`: every subscriber has one; signups through it count for them.
- Paid: `/n/<slug>/upgrade` opens Stripe Checkout on the team's own Stripe account (Connect, as paid meetings).

## Data (migrations 191 to 195)

- 191 posts: `posts` (email_id, subtitle, audience everyone/paid/web, read everyone/paid, comments everyone/paid/off,
  published_at, author), `post_views` (email_id, day, n), `post_likes`, `post_comments` (with replies, hidden),
  `newsletter_readers` (sign-in links and sessions), `newsletter_answers`. `subscription_events` gains `email_id` and
  `referrer` so a join from a post or a referral counts for them.
- 192 recommendations: `publication_recommendations` (from, to, on), `publications.recommendable` (on by default with
  the archive), and joins with source `recommendation`.
- 193 referrals: `referral_codes` (one per subscriber), `publications.referrals` (on, three steps), `referral_rewards`
  (earned, given).
- 194 paid: `publication_plans` (monthly, yearly, founding, Stripe price ids), `paid_subscriptions` (contact, status,
  plan, Stripe ids, period end), a "<name> paid" list kept in step for paid-only sends, `paid_events` for revenue.

Every change goes through a `security definer` function that checks `is_member` or `is_owner`; public pages use the
service key through functions that never return another reader's email.

## Order of work

1. S1 Data and pg tests. 2. S2 The newsletter shell, Home and Posts. 3. S3 Writer, Tia rewrite, welcome writer.
4. S4 Publish and Live. 5. S5 Public pages. 6. S6 Subscribers and Stats. 7. S7 Grow, Website, Settings.
8. S8 Checks, docs, migrate, ship.

## Tests

- pg (`tests/pg/posts.pg.ts`): a web-only post never sends; a paid-only post goes only to paid readers; one like per
  reader; a hidden comment never shows; a sign-in link works once and only for 15 minutes; a recommendation join
  subscribes once and counts its source; a referral counts once and earns each step once; a Stripe event moves a
  reader to paid and back; views skip the team.
- Unit: the writer's doc mapping both ways keeps every block; addresses round-trip in `nav.ts`; public pages escape
  everything; reader cookies can't be forged.
- Browser (`scripts/newsletters-v3-check.ts`): a new newsletter opens on its own menu; every tab loads from its own
  address at 375, 768 and 1440px in light and dark with nothing spilling; New post opens the writer; Website saves the
  question after signup; Settings saves the name; the public site and the upgrade page answer. The older
  `scripts/newsletters-check.ts` covers v2's single page, which the menu replaced.

## What was built (S1 to S8)

- 191 to 194: posts, readers, likes, comments, views, recommendations, referrals, paid. 195: `publication_more_save`
  (byline, the question after signup, recommendable), Home, Subscribers, Stats, `publication_join_many` (import and
  Add people straight into a newsletter, consent required) and `publication_remove`.
- Paid: `/n/<slug>/upgrade` lists the plans. A signed-in reader pays as themselves; anyone else types their email,
  which subscribes them (with the confirm email when double opt-in is on) and opens Stripe Checkout as a subscription
  on the team's own account (`src/lib/newsletters/paidServer.ts`). A paying reader gets Manage your plan (the billing
  portal). `customer.subscription.created/updated/deleted` and `invoice.paid` come back through the Connect webhook
  (`src/lib/meetings/payServer.ts` sends them to `handlePaidEvent` in `src/lib/newsletters/paid.ts` first) and call
  `paid_apply` or `paid_event_add`. Events without the newsletter's metadata stay with meetings and forms.
- App: Home, Posts, Subscribers, Stats, Grow, Website, Settings, each at `/emails/newsletters/<topic>/<tab>`. The
  old Settings sheet is the Settings tab; the archive switches, About, byline and the signup question are Website.
- Fixed on the way: the app read only three parts of an address, so a tab or post opened from its own address (or on
  reload) fell back to Home. `readLoc` in `src/components/app/ClientApp.tsx` now keeps every part.
- Checks: 1,603 unit tests and 531 pg tests pass on a fresh database; the 8 pg failures left (CRM lead move, a wrong
  password, a meeting's booked emails, two routing cases, send order, two workflow defaults) fail the same on main
  and aren't part of this work. `npm run build` passes.

## Running cost

AI calls go through the step cache. Ideas: once a day per newsletter that's opened (Haiku). Rewrite: one call per
click (Sonnet). LinkedIn post: one per publish (Haiku). Stats note: once a day per range opened (Haiku). A busy team:
30 idea runs, 40 rewrites, 4 LinkedIn posts and 30 notes a month, about $1.20 a month (check).

| Item | Beta (50 teams) | Growth (500 teams) |
|---|---|---|
| Servers (same OVH server, post pages are plain HTML) | $0 | $0 |
| Claude tokens | about $60 (check) | about $600 (check) |
| Email (sign-in links, one per reader sign-in, on the existing sender) | under $1 | about $5 (check) |
| Stripe (paid on each team's own account, fees taken by Stripe from their payments) | $0 | $0 |
| **Total added** | **about $61 (check)** | **about $605 (check)** |
