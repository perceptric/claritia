# Claritia laid out like Conversion

The app's sidebar and its main tabs follow Conversion's (conversion.ai): Chat at the top, then a Marketing group. Claritia keeps its own brand (`docs/brand.md`), its own words and its own pages; only the layout and the set of tabs follow Conversion.

```
Claritia ▾
[ + Create ]
[ Search  ⌘K ]
  Chat
Marketing
  Audiences
  Email ▾        Campaigns, Performance, Newsletters, Transactional, Brand
  Workflows
  Forms
  Scheduling ▾   Meeting types, Upcoming, Availability, Booking page, Links and polls
  Landing pages
  Ads
…
  Apps
  Settings
```

## Part 1. Sidebar (built)

- `src/lib/nav.ts`: routes `chat`, `pages` and `ads` are new; Audiences (`/emails/audiences`) and Workflows (`/emails/automations`) are main items of their own; Email and Scheduling open and fold. Analytics is called Performance. `/audiences`, `/campaigns`, `/performance`, `/contacts` and `/landing-pages` forward to their pages.
- `Sidebar.tsx`: "Marketing" heads the main items on the open sidebar; folded, a line stands in for it.
- Since December 24, 2026 Emails and Social show their pages beside the row on hover and under it on a click, the theme and Sign out are in the account menu at the foot, the collapse button is beside the logo and folds the sidebar at once, and Chats, over the Marketing group, opens a second sidebar with New chat, Skills and every chat (December 25, `docs/tia-everywhere.md`). Folded, the sidebar stays icons until its button opens it; it never opens over the page.
- A workflow's emails on the canvas light Workflows; any other campaign or group lights Campaigns.

## Part 2. Chat (built)

Tia's chat on a page of its own: the same chat as the Ask Tia panel (`useTiaChat`, `TiaThread`, `TiaInput` in `AgentBar.tsx`), with the MCP tools and the Confirm card before anything sends or goes live. The Ask Tia pill hides on Chat.

## Part 3. Audiences: big uploads (built)

A list import takes a CSV of up to 250 MB and 1,000,000 rows. Files up to 20 MB and 5,000 rows still go the old way (read in the browser, sent as rows); a newsletter's Subscribers › Add keeps that limit.

1. `ImportSheet.tsx` reads only the file's first 64 KB to show the columns and match them to fields, then uploads the file in 8 MB parts to the private `imports` bucket (`<workspace>/<import>/part-0000`, `src/lib/emails/fileParts.ts`), each part tried up to 3 times, with "Uploading 3 of 12" on the button.
2. `contact_file_start` (`supabase/migrations/196_contact_files.sql`) checks the list, that one column is the email, and that a member who isn't the owner said the people agreed to get email, then queues `contacts_import` in the bulk lane (8 tries).
3. The job (`src/lib/emails/fileImport.ts`, on `claritia-intel`, one at a time per worker) reads the parts in order through `eachCsvRows` (`src/lib/emails/csvStream.ts`: quoted values, line breaks inside them and characters split between parts stay whole), leaves out the header and the rows already saved, cleans each batch of 1,000 the way pasted imports are cleaned (repeats, throwaway addresses, dead domains, misspelled domains), and saves it with `contact_file_apply`, which moves the saved count on in the same transaction. A crash, a deploy or the next 5-minute round reads the file again from the top and skips what's saved, so no one is added twice.
4. Audiences › Imports shows each running import with a progress bar (bytes read of the file's size) and how many were added so far, every 3 seconds; a failed one shows its reason for two days. `contact_file_finish` writes the history row, and the parts are deleted.

Tests: `tests/csvStream.test.ts` (every cut position gives the same rows as reading whole) and `tests/pg/contactFiles.pg.ts` (a run stopped by a failed download, and a run split into short rounds, end with exactly the people and counts of a run that never stopped; a batch sent twice is saved once; the last failed try marks the import failed and keeps the history).

## Part 4. Email › Campaigns and Performance (built)

- Campaigns: every one-off email as groups or a list, with sends, opens, clicks and status, and New campaign (the page the Emails item had, `Campaigns` in `EmailsView.tsx`).
- Performance: the Analytics page, renamed.

## Part 5. Landing pages (built)

- `landing_pages` (migration 197): name, slug, the page as blocks (`doc`), the published copy, status, visits and sign-ups. RLS like forms.
- Blocks: hero (heading, line, button), text, picture, three points, quote, form (a Claritia form), booking (a meeting type), button, footer.
- Editor like Form Studio: the page in the middle, a click picks a block (green tag, dark bar with Ask Tia, up, down, duplicate, delete), its settings on the right, and "Ask Tia to change anything" under the page.
- New page asks what it's for; Tia writes the first version (step cache, Sonnet).
- Publish puts the page at `/l/<slug>` (and on the workspace's link domain once set). Each visit and each form fill on the page is counted.

## Part 6. Ads (built)

- Connect Google Ads (Google sign-in with the adwords scope and the server's developer token), Meta (Facebook sign-in, `ads_read` and `ads_management`) and LinkedIn (sign-in with `r_ads`, `r_ads_reporting`, `rw_dmp_segments`).
- `ads_sync` job, daily and on connect: each campaign's spend, impressions, clicks and conversions for the last 30 days into `ad_stats` (migration 198).
- Ads page: the connected accounts, totals for 7, 30 and 90 days, and each campaign's numbers, with cost per lead from Claritia's own form fills by UTM.
- Audience sync: link an audience to Google Customer Match, a Meta Custom Audience or a LinkedIn Matched Audience. Members go up hashed (SHA-256 of the trimmed, lower-case email) on link, and new members every hour (`ads_audience_sync`).

What the founder needs: Google Ads developer token with Basic access, a Meta app through App Review for `ads_read` and `ads_management`, and LinkedIn Marketing Developer Platform access. Until each is approved, its card says so.

## Part 7. Running cost

| | Beta (50 teams) | Growth (500 teams) |
|---|---|---|
| Uploads: storage while a file imports, then deleted (OVH disk already paid) | $0 | $0 |
| Import jobs on `claritia-intel` (existing server) | $0 | $0 |
| New landing pages written by Tia: about 6,000 tokens in and 4,000 out each on Sonnet 5.5 ($2 in, $10 out per million, check), 10 pages a team a month | about $26 | about $260 |
| Ask Tia changes to landing pages: about 5,000 in and 2,500 out each, 20 a team a month (a repeat replays from the step cache) | about $35 | about $350 |
| Landing page visits and sign-ups on the existing server and database | $0 | $0 |
| Ads APIs (Google Ads, Google Data Manager, Meta Marketing, LinkedIn Marketing): no charge for API calls (check) | $0 | $0 |
| Ads sync jobs on the existing server; stats take about 1.5 MB a team a year | $0 | $0 |
| **Added to the monthly bill** | **about $61** | **about $610** |

Tia's page calls use credits like the rest of Tia: 2 to write a page, 1 for a change (`src/lib/plans.ts`).

## What the founder needs for Ads

- Google: the Google Ads API and the Data Manager API on the project behind `GOOGLE_CLIENT_ID`, with the adwords and datamanager scopes verified on the consent screen. Explorer access (2,880 operations a day) covers Beta; apply for Basic (15,000 a day) before Growth. Existing Google sign-ins show "Reconnect to send audiences".
- Meta: Continue with Facebook on Claritia's own Meta app (`META_CLIENT_ID`, `META_CLIENT_SECRET`, the redirect `https://app.tryclaritia.com/api/sources/callback`), asking for `ads_read` and `ads_management`. Meta's App Review for both and Business Verification come first; until the two variables are set, the Ads page says Meta isn't set up yet. The code's short token is swapped for a 60-day one (no refresh token: when it runs out, the page shows Reconnect). Tokens pasted before keep working. Back from the sign-in, Select ad accounts picks the accounts Claritia reads (217, `ads_accounts_pick`); the rest lose their numbers and audiences, and the job skips them.
- LinkedIn: a developer app with Advertising API access (`r_ads`, `r_ads_reporting`) and the Audiences program (`rw_dmp_segments`), the redirect `https://app.tryclaritia.com/api/sources/callback`, then `LINKEDIN_CLIENT_ID` and `LINKEDIN_CLIENT_SECRET`. Set them only after both approvals.
- Migration 198 adds an index on `list_members`; on the live database, make it with `create index concurrently` first so the migration skips it.

## Not built yet

- People are never taken out of an ad audience (leaving the list, unsubscribing or unlinking).
- `/l/<slug>` works on the app's own address only, not on a team's link domain.
- The landing page editor shows a stand-in for a form block, not the live form.
