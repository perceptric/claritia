# Identity (called Visitors before): see who's on your site, and who filled your form (plan)

**Renamed December 23, 2026 (Part 10):** the page is **Identity** in the sidebar, at `/identity`, with two tabs: Visitors
and Accounts. Below, "Visitors" is the page's old name. The code's folders, the tag and the WordPress plugin keep it.

Status: built, December 21, 2026 (227). The tag sends each page view to `/api/visits/<key>`, the server keeps one row
per visitor per site per day in `site_visits` with the company from MoltSets, a form fill on the site names that day's
visit, and `/visitors` shows Accounts and Visits from those rows. The sample demo is gone. What differs from the plan
below is listed in Part 8.

## Part 1. What this is

A **Visitors** page where a team watches their website live, like RB2B: each visit as it happens, the company behind
it, the pages it read and where it came from. When the visitor fills in one of the team's Claritia forms, the visit
gets their name and the contact opens from it. That's the part that makes it useful: "Jane from Acme read pricing
three times, then filled in the demo form" is a follow-up a small team can act on today.

It's built on what `main` already has, so it stays small:

| Already on `main` | Used for |
|---|---|
| `/f/embed.js`, the form embed teams already put on their site | The visit beacon rides on it, so most teams add no new tag |
| `src/lib/pages/visit.ts` (`visitorHash`, `isPrefetch`, `ipOf`) and `looksLikeScanner` | Counting a visitor once a day with no cookie, and skipping scanners and prefetches |
| Form fills and contacts (`submissions`, `contacts`, `first_touch`) | Putting a name on a visit |
| Audiences, Workflows, Tia's MCP tools | Acting on a visit: a ready-made audience, a workflow trigger, questions to Tia |

### 1.1 What it won't do

- **No naming of people who didn't tell us who they are.** RB2B names anonymous US visitors from a bought identity
  graph. That's the part 135 removed, and a wrong name costs more than a missing one (CLAUDE.md, Reliability first).
  A person's name comes only from their own form fill.
- **No cookies, devices, persons or identity stitching.** 135 dropped those tables and they stay dropped. The only
  link is the same visitor on the same day on the same site.
- **No IP addresses kept.** Only a salted hash, as landing pages already do.

## Part 2. How it works

### 2.1 The tag

- Settings › Sites lists the team's domains. Adding one gives a site key.
- **Teams with a Claritia form on their site:** turn on Visits for the site, and `/f/embed.js` sends one beacon per page
  view. No new tag.
- **Teams without one:** paste `<script defer src="https://app.tryclaritia.com/f/embed.js" data-site="KEY"></script>`
  in `<head>`. It's the same file, so adding a form later needs nothing more.
- The beacon carries the path (no query string or hash, which can hold emails and tokens), the referrer's host, UTM
  tags and a tab id in `sessionStorage` (cleared when the tab closes, no cookie). It honors Global Privacy Control and
  the team's own consent call, `Claritia.consent(false)`.

### 2.2 Counting and the company

- `POST /api/visits/<key>` on `claritia-web`. It drops bots, scanners and prefetches with the existing helpers, and
  caps each key and each address per minute.
- The visitor's hash is `visitorHash(ip, ua, site, day)`: one row per visitor per site per day in `site_visits`, with
  pages in order (up to 50), views, active time, source, country, and first and last seen.
- **Company:** one IP-to-company lookup for a network not seen in 30 days (Part 6 has the vendor). The answer is kept
  in `ip_company_cache` under a salted hash of the address, never the address. A network that names several companies
  counts only when one holds at least half of it, so a café or a phone network reads as Unknown. There's a monthly cap
  per plan (Part 5) through `site_lookup_take`, like Omniscient's 228.

### 2.3 Putting a name on a visit

When a form fill arrives (`/f/...`, which already has the address and browser), we look for that visitor's visits:

1. **Same tab:** the fill carries the tab id from the embed. That's an exact match, shown as **Form** in green, "In this
   visit".
2. **Same day:** otherwise, the fill's own `visitorHash` for that site and day. It links only when one contact fills
   in forms from that hash that day. A shared office address with two people filling in forms links neither (a wrong
   link costs more than a missing one).
3. A contact's later visits on other days link only through step 1 (a new form fill). There's no device memory.

`site_visits.contact_id` and `match` (`tab` or `day`) record it. Deleting a contact clears its links.

## Part 3. Screens

All screens follow `docs/brand.md` version 5 and the Claritia design system: Inter 13px, black as the one accent, ring
shadows in place of borders, 6px buttons and tags, tables with `Th` and `Td`, light and dark.

- **Sidebar:** Visitors under Marketing, after Landing pages, in **rose** (free since Scheduling left, 224). `/visitors`.
- **First screen, before the first event:** `ToolIntro` with the drawing, one title ("See who visits your site") and
  one line, then three steps that tick off as they're done:
  1. Add your site (an input and Add, right there).
  2. Add the tag: Tia adds it through the site's own tool, or Send to developer, or Copy (Part 3b).
  3. See your first visitor: a green live dot that checks every 4 seconds, and "Open acme.com". The page moves on to
     the feed by itself when the first visit lands.

  Beside the steps, a preview of the feed: sample visits arriving one by one, so the team sees what's coming.
- **The feed:** one header with the count, one filter bar (Company, Filled a form, Source, Page, Country), presets
  (All visits, Filled a form, With a company, From AI, Unknown), then the table: Visitor (name and title from the
  contact with a **Form** tag, else the company's logo and name, else "Unknown, Germany"), Pages, Active, Source, When.
  It refreshes every 10 seconds. New rows slide in at the top.
- **A visit's sheet:** company, the contact with how they were matched, every page with its time, and Open contact
  (Audiences), Add to workflow and Delete visits.
- **Empty and no-match states:** no visits in 24 hours shows a listening scanner over an empty feed with the green
  live dot and the site's domain. A filter that finds nothing shows `Empty drawing="nomatch"` with Clear filters.
- **Motion:** arrivals at `calm` (280ms, `ease-out`), the row's brief highlight fading over 2.4s, hover at `quick`.
  The live dot and scanner use opacity and transform only. All of it stops under reduced motion, and every state
  reads the same without it.
- **Copy:** labels, buttons and real errors only. The first screen is the one place that explains.

## Part 3b. Tia adds the tag (setup wizard)

Step 2 of the first screen ("Add the tag to your site") is a wizard with one question per screen under a progress bar,
with the back arrow at the top: Your site, Built with (a grid of builders, Tia's guess picked), How, Connect, Review,
Working and Done, then a full-width screen when the tag is in. Tia does the install for real through the site's own tool. The tag only starts counting
once the beacon in `/f/embed.js` is built (V1); until then it loads and does nothing.

Files:
- `src/lib/visitors/install.ts`: pure parts (`detect`, `routesFor`, `tagFor`, `hasTag`, `patchLayout`, `pickRepo`,
  `pickWebflowSite`, `loaderJs`, `developerMail`). Tested in `tests/visitorsInstall.test.ts`.
- `src/lib/visitors/installRoutes.ts`: one plan and one run per route, with the fetch passed in. Tested with a fake
  fetch in `tests/visitorsInstallRoutes.test.ts` (never writes the default branch, adds the tag once, keeps the site's
  other scripts, gives a clear error for a missing scope or a non-admin).
- `src/lib/visitors/installServer.ts`: sign-ins (Composio, or `site_connections` for Shopify and WordPress), reading
  the site through `fetchText` (refuses private addresses at every redirect), and `plan`/`run`. The plan is worked
  out again on the server before every change.
- `POST /api/visitors/install` (look, connect, plan, run, check, developer), rate limited per person (20 looks,
  4 runs, 3 emails a minute) with every install and email in `audit_log`. `/api/visitors/install/back` is where
  Composio returns.
- `integrations/wordpress/claritia-visitors`: the WordPress plugin.

How it goes:
1. **Read the site** and name the builder and any Google Tag Manager container. If the site can't be read, the wizard
   guesses and says so.
2. **How:** *Tia adds it* (the builder's own way first, Tag Manager as the spare), *Send to your developer* (an email
   with the tag and where it goes), or *Add it yourself* (copy the tag).
3. **Connect** through Composio's sign-in, or Apps for Shopify and WordPress. If it fails, the error shows under Connect, which can be tried again.
4. **Review:** what Tia will change (the file and the diff for GitHub). Nothing changes before **Add it**.
5. **Done,** then **Check now** reads the live page with `hasTag()`.

| Route | Sign-in | What Tia does |
|---|---|---|
| GitHub | Composio (managed) | Finds the repo for the domain (or asks), finds the root layout from a fixed list (`app/layout`, `pages/_document`, Astro layouts, `index.html`), puts the tag in `<head>`, and opens a pull request from a new branch. It never touches the default branch and never guesses: no layout found means the developer email |
| Webflow | Composio (managed, `custom_code:write`, check) | Registers an inline script once, adds it to the site's head scripts while keeping the others (the API replaces the whole list), and publishes |
| Google Tag Manager | Composio (`googletagmanager`, our own Google app, check) | Finds the container from the page, adds one Custom HTML tag on All Pages, and publishes a new version |
| Shopify | Apps (213) | One `scriptTag` on the online store. Needs `write_script_tags` added to the scopes Claritia asks for |
| WordPress | Apps (213, an admin's Application Password) | Installs and turns on the `claritia-visitors` plugin and sets its site key. The plugin must be on wordpress.org first (review takes days to weeks, check) |

The site key is the site's domain until Settings › Sites exists (V1). Every tag carries the mark
`claritia-visitors:<key>`, so a second install finds it and does nothing. Framer, Wix and Squarespace have no API for
site code: Tag Manager when the page loads it, otherwise the developer email or Copy. Teams that already have a
Claritia form on their site skip all of this (Part 2.1).

Still to do before it's on for everyone: the founder's yes on V1 (the beacon), the plugin on wordpress.org, the
Shopify scope, and the Google app for Tag Manager.

Running cost: no AI in the install. The GitHub change is worked out by code, not by Claude, so it costs no tokens.
Each install is a few calls through Composio (Pro is already paid, $29 a month plus calls, check), and the Webflow,
Shopify, WordPress, GitHub and Tag Manager APIs are free. **Added each month: about $0 at Beta (50 teams) and about $0
at Growth (500 teams) (check Composio's per-call price).**

## Part 4. Acting on a visit

- **Audiences:** a ready-made view, "Visited this week", and a segment rule, "Visited a page" (path and days).
- **Workflows:** a trigger, "A contact visits a page" (a path, at most once a day per contact), for example a follow-up
  when someone who filled in a form comes back to pricing.
- **Tia:** read-only MCP tools `visitors_recent` and `visitor_companies`, so "who from Acme came by this week?" works
  in chat and Campaigns can aim at visitors.
- **Slack:** an optional alert when a company on the team's watch list visits.

## Part 5. Build order and tests

| Week | Build | Done when |
|---|---|---|
| V1 | Sites, site keys, the beacon in `/f/embed.js`, `/api/visits`, `site_visits`, lookups with cache and caps, the first screen, the feed and the sheet | A new site goes from Add to its first visit in under 5 minutes; lists load in 300ms on 1M fixture rows |
| V2 | Matching form fills (tab, then day), the contact in the feed and sheet, Open contact, the Audiences view | Each case in the tests below passes |
| V3 | The workflow trigger, Tia's tools, the segment rule, the Slack alert | A return visit to /pricing runs one workflow once |

Tests (CLAUDE.md, Reliability first; each runs on a flaky case):
- Bots, scanners, link checkers (HEAD) and prefetches count nothing. A beacon sent twice counts once.
- A network naming two companies at 40% and 35% stays Unknown. The cache answers a repeat network with no lookup. The
  cap stops lookups and the visit still counts, as Unknown.
- Matching: same tab links; same day with one contact links; two contacts on one hash link neither; a deleted contact
  unlinks; a fill on another site doesn't link.
- No address, query string or hash is ever written (`tests/db/leaks.sql` checks the columns).
- GPC and `consent(false)` send nothing.

Plan caps (proposal, set in `src/lib/plans.ts`): Free trial and Growth 1,000 lookups a month, Pro 5,000, Scale 20,000.
Visits themselves aren't capped. Visits are kept 90 days.

## Part 6. Monthly cost

Per team: about 20,000 page views a month and about 3,000 new networks after the 30-day cache (Omniscient sees about
1,500 for a team of 5, so this is cautious). That's about 150,000 lookups a month at Beta (about 35,000 a week) and
1.5 million at Growth (about 350,000 a week).

| Line | Beta (50 teams) | Growth (500 teams) |
|---|---:|---:|
| IP to company, MoltSets on its own account: Pro, then Team (prices from Omniscient's cost model, check) | $97 | $397 |
| Beacons on `claritia-web` (OVH, already paid) | $0 | $0 |
| Postgres rows (one per visitor per day, 90 days; about 50M rows at Growth, check disk on the OVH server) | $0 | $0 (check) |
| Claude (no AI in the pipeline; Tia's answers come out of the chat she already has) | $0 | $0 |
| **Added each month** | **$97 (check)** | **$397 (check)** |

If Claritia shares the suite's MoltSets account with Omniscient instead (its Team plan uses 18,270 of 750,000 lookups a
week at Beta), Beta adds $0, and Growth likely moves that account from Team to Max, about $600 (check). IPinfo is the
other choice: about $249 at Beta and $1,000 at Growth from the old M1 plan (check).

## Part 6b. Accounts, score and journey

Learned from Dreamdata: a B2B buyer is a company, not one person, so Visitors opens on **Accounts** (Visits is the
switch beside it). Built in `src/lib/visitors/accounts.ts`, tested in
`tests/visitorsAccounts.test.ts`.

- **Account**: every visit and form fill from one company, plus the follow-up emails its people opened or clicked, in
  one line. People are only those who filled a form; everyone else counts as an unnamed visit.
- **Score (0 to 100)** with its reasons on show ("Why 84"): Asked for a demo 30, Filled a form 20, Saw the demo page
  15, Saw pricing 12, Another person from the team 10, Compared you with another tool 8, Came back on another day 6,
  Clicked an email 4, Found you through AI 3, Read other pages 1 each (at most 10). A touch counts in full on its day
  and half as much every 14 days after, so a cold account falls. The reasons always add up to the score (capped at
  100), and the arrow shows the change over 7 days.
- **Stage**: Ready to buy at 60, Engaged at 30, Aware below. The journey marks where the account first visited, became
  known, became engaged and became ready to buy.
- **Journey**: every touch a day at a time, oldest first, with its source (network logos), who (or "Someone
  unnamed"), the pages with buying pages marked, and the stage marks between touches.
- **First touch** and **Lead from** (the last visit before the first form fill), and the channels used.

For real, this needs the beacon in Part 2 plus email opens and clicks per contact (already in the send pipeline). The
score runs in the web app when an account is read (no job, no AI). An alert or a workflow start on "Ready to buy" is
the next step (Part 4). Added cost: $0 at Beta and $0 at Growth beyond Part 6; CLAUDE.md still says Scoring was removed
(116), so bringing a score back is a decision for the founder (Part 7, item 5).

## Part 7. Decisions for the founder

1. Bring back a smaller Visitors at all, after 135 (this plan's whole premise).
2. MoltSets on its own account, shared with Omniscient, or IPinfo.
3. Which plans get it, and the lookup caps above.
4. Whether the tab id in `sessionStorage` needs consent in the EU and UK (check with counsel). Without it, matching
   falls back to same day only.
5. Bring back an account score and stages (removed in 116), as built (Part 6b).

## Part 8. What was built (227)

- **Keys:** `visitor_sites` gives each site 32 random hex characters, made the first time the wizard reaches Continue
  (`visitor_site_key`). The tag carries it in `data-site` (or `?site=` on Shopify). There's no Settings › Sites page
  yet; the wizard is where a site is added, and the visits page has Add a site.
- **The tag:** `/f/embed.js` (src/lib/forms/render.ts). It sends `{ k: "view" }` on each page and single-page move,
  `{ k: "time" }` when the page is hidden or left, and `{ k: "fill", s: <submission id> }` after a fill (a form in the
  page, or in a frame through its `claritia-form-done` message). Text/plain through `sendBeacon`, so no preflight; no
  cookies, no tab id. Nothing under Global Privacy Control, Do Not Track or after `Claritia.consent(false)`.
- **The server:** `src/app/api/visits/[key]/route.ts` and `src/lib/visitors/trackServer.ts`. Bots, prefetches, DNT
  and GPC are dropped; 600 a minute per key and 60 per address. A page counts only when its Origin is the site's
  domain or a subdomain (checked again in `site_visit_add`). The answer is always an empty 204, and the work runs after.
- **Company:** MoltSets' `ip_to_company` on Omniscient's account (`MOLTSETS_API_KEY`), cached 30 days in
  `site_ip_cache` under a salted hash, 3,000 lookups a workspace a month (`site_lookup_take`), kept only when one company
  holds half the network and it isn't a cloud, internet provider or the site itself. Without the key, past the cap or
  when the lookup fails, the visit is kept with no company.
- **Country:** a CDN's own header where there is one (`cf-ipcountry`, `x-vercel-ip-country`), else DB-IP's free IP to
  Country Lite database on the server (`src/lib/visitors/geo.ts`, the `@ip-location-db/dbip-country-mmdb` package, CC
  BY 4.0, 8 MB, read once into memory). The app sits behind Traefik on OVH, which sends no country, so before this every
  visit read "Not known". The address never leaves the server. The visit's panel shows "DB-IP" beside the place, a link
  to db-ip.com, as the license asks. Visits kept before it have no country: their addresses were never stored, so they
  can't be looked up again. The package is pinned; a newer copy of the data comes with a version bump.
- **Names:** only a fill's submission id names a visit (`site_visit_link`: the site's own workspace, made in the last
  30 minutes, not spam or a test). The "same day, one contact" match in 2.3 wasn't built, so a name never comes from a
  shared address.
- **Kept:** 90 days of visits; the cache is cleared after 30.
- **Tests:** `tests/visitorsTrack.test.ts` (filters, sources, MoltSets with a fake fetch, the server with a fake
  database, the tag), `tests/visitorsAccounts.test.ts`, and the database checks in `tests/db/leaks.sql`.
- **Before it's live:** run `227_site_visits.sql` on the server's database and set `MOLTSETS_API_KEY` on
  `claritia-web` (the same key as Omniscient's). Without the key, visits come in as Unknown.
- **Cost:** sharing Omniscient's MoltSets account, $0 a month at Beta and about $600 at Growth, when that account moves
  from Team to Max (check). The beacons, the rows and the page add $0 on the OVH server. No Claude tokens. The country database adds $0 (about 8 MB in the image and in memory).

## Part 9. More to see at a glance (December 23, 2026)

- **Countries are flags** (`CountryFlag.tsx`), with the name on hover and for screen readers, on Visits, Accounts and a
  visit's panel (which spells the name out too). The flags are SVG files in `public/flags` from country-flag-icons
  1.6.20 (MIT, its notice beside them), 178 KB in all and one small file per country shown. Flag emoji weren't used:
  Windows doesn't draw them.
- **Filters are dropdowns, with one chart under them** (`VisitsSummary.tsx`, counted in `src/lib/visitors/summary.ts`):
  All visitors, All countries and All sources on Visits, All accounts (by stage) on Accounts, each with how many every
  choice keeps, and Clear filters once one is on. They took the place of the tabs and the country and source chips.
  Under them, visits on each of the last 14 days as bars.
- **Rows:** a company's and a source site's own logo (Google's favicon service, as the panel already did; a letter or
  the plain icon when there's none), an icon for each kind of page, repeats folded to "×3", long visits cut to four
  pages and "+3" (a pricing page is never the one hidden).
- **Tests:** `tests/visitorsSummary.test.ts`.
- **Cost:** $0 a month at Beta and at Growth. No paid service, no Claude tokens, and nothing new in the database.

## Part 10. Identity, with two tabs (December 23, 2026)

- **Name:** Identity in the sidebar, the page title and the setup. `/visitors` still opens it.
- **Tabs:** Visitors (`/identity`, where it opens) and Accounts (`/identity/accounts`), under the title with their counts
  (`identityPage` in `src/lib/nav.ts`). They took the place of the list on the left, so the table has the full width.
  The site and its live dot sit at the end of that row. The tab is in the address, so Back and a shared link work.
- **What keeps the old name:** the tag in teams' sites, the WordPress plugin, the pull request it opens, and the tables. A
  new name there would make a second install miss the first.
- **Tests:** `tests/visitorsTrack.test.ts`, `tests/nav.test.ts`.
- **Cost:** $0 a month at Beta (50 teams) and at Growth (500 teams).
