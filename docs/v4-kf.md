# Newsletters v4, stage K-F: RSS to email, reports, deliverability, plans

Sections K18 to K21 of `docs/transactional-newsletter-v4-plan.md`. One migration: `supabase/migrations/205_newsletter_rss_reports.sql`.

## K18. RSS to email (Grow › RSS to email)

- **Feeds** (`rss_feeds`): address, Each post or Digest (days, time, time zone, most items 1 to 20), a template post, which parts each item shows (title, author, date, categories, summary, full text, Read more button), a category filter, Send to readers tagged with the post's category, and Send by itself after 30 minutes. Unique per newsletter and address.
- **Items** (`rss_items`): keyed by guid, else link, with a second unique index on the link, so an item seen by guid and later by link alone is the same item. States `new`, `used`, `skipped`. The first read of a feed (or of a changed address) marks everything already there as skipped.
- **The job**: `rss_check` (worker-intel/jobs/rss.ts). A 15-minute timer queues one job per due feed (`rss_due`). Each check sends If-None-Match and If-Modified-Since, parses RSS 2.0, RDF or Atom, adds items, saves the ETag, then makes posts (`rss_take`, `rss_post_make`). A post is made only if all its items are still `new` (locked), so two checks at once make one post and no item is ever used twice.
- **Failures**: a failed read, a non-feed page or a bad status counts one failure and never throws. The 10th in a row pauses the feed and emails the owners once.
- **Safe fetch** (`src/lib/newsletters/rss.ts`): http or https only, ports 80, 443, 8080, 8443, no sign-in in the address, no private or local host (`hostIsPrivate`), redirects followed by hand (at most 3, each checked), 10 seconds, 3 MB.
- **Sending**: a post is a draft by default. With Send by itself on, the worker builds it like the publish route and calls `email_campaign_send` with `send_at` 30 minutes out, then `post_mark_published`. Any problem keeps it a draft and shows on the feed.
- **Category match**: `rss_match_list` refills a list "RSS match …" with the newsletter's subscribers whose `contacts.fields.tags` match the post's categories. Used by auto-send and by the publish route when the audience is everyone.
- **Template**: a section holding `{{item.title}}`, `{{item.url}}`, `{{item.summary}}`, `{{item.content}}`, `{{item.author}}`, `{{item.date}}` or `{{item.categories}}` repeats once per item. Else a text block holding `{{rss_items}}` becomes the items. Else the items go before the footer. Values are escaped, content is cleaned, links pass `safeHref`.
- **Screen**: `src/components/app/emails/newsletter/RssCard.tsx`, one line in `GrowTab.tsx`.

## K19. Reports and Stats

- **Post report** (`src/components/app/emails/ReportMore.tsx`, `PeoplePanel.tsx`, wired into `NewsletterReport.tsx`):
  - People by group (Opened, Didn't open, Clicked, Bounced, Marked as spam, Unsubscribed) and per link, with search, Tag them, Add to list (or a new list) and Export CSV (`newsletter_issue_people`, `newsletter_issue_people_act`).
  - Each link: unique clicks, clicks, click rate and click-to-open. Edit link after sending (Pro, `newsletter_link_edit`) changes `emails.links` and variant links, so later clicks go to the new address. Every change is logged (`email_link_edits`).
  - On the web: views, signed-in views, likes, comments and readers who joined from the post (`newsletter_issue_more`).
- **Stats** (`src/components/app/emails/newsletter/StatsMore.tsx`, one line in `StatsTab.tsx`, `publication_stats_more`):
  - Net change per day (joined and left) and average stay.
  - How readers engaged (Pro): New, Regular, Back, Gone quiet.
  - Cohorts (Pro): 12 months of signups and the share still subscribed.
  - Where they came from: site and the five UTM tags, stored once per reader at signup (`newsletter_origins`, `newsletter_came_from`, `src/lib/newsletters/cameFrom.ts`, the subscribe route).
  - Every number opens its readers (`publication_people`, `publication_people_act`).
  - Export every post as CSV (`publication_posts_export`).

## K20. Deliverability (Settings › Sending, Pro)

- **Tracking domain** (`tracking_domains`, `src/app/api/tracking-domain/route.ts`, `src/components/app/views/Deliverability.tsx`): add, check, remove. The send job reads `tracking_base` once per job and builds `/c`, `/o`, `/u` links on it only while it is active and the plan allows it. Anything else falls back to Claritia's address. `worker-intel/jobs/trackingDomains.ts` checks pending domains every 30 minutes.
- **Inbox health** (`inbox_health`): the last 30 days of sends, bounces and spam complaints by Gmail, Outlook, Yahoo, Apple and Others. Warns over 0.1%, shows the 0.3% limit.

## K21. Plans

- `FEATURES` in `src/lib/plans.ts` is the plan doc's FEATURE_PLAN (no new constant). New names, for other stages to gate with:

| Feature | Plan | Line |
| --- | --- | --- |
| `rss` | Starter | RSS to email is on Starter and up. |
| `local_time` | Starter | Sending in each reader's time zone is on Starter and up. |
| `newsletter_domain` | Starter | A custom domain for your newsletter is on Starter and up. |
| `ab_content` | Pro | Content A/B tests are on Pro and up. |
| `stats_cohorts` | Pro | Engagement groups and cohorts are on Pro and up. |
| `custom_css` | Pro | Custom CSS is on Pro and up. |
| `link_edit` | Pro | Editing links after sending is on Pro and up. |
| `tracking_domain` | Pro | A custom tracking domain is on Pro and up. |
| `inbox_health` | Pro | Inbox health is on Pro and up. |

- SQL: `plan_allows(ws, '<name>')` and `plan_line('<name>')`. 205 replaces `plan_feature_rank` and `plan_line` with 171's entries plus these.
- Counted limits: `NEWSLETTER_CAPS` / `newsletterCaps(plan)` in plans.ts and `newsletter_caps(plan)` in SQL. Subject versions: Free 2, Starter 4, Pro and Business 5. Welcome emails: Free 1, Starter 5, Pro and Business no limit. `plan_caps` (120) keeps its shape.

## To move at merge

- **RSS block**: no block was added to K-B's registry. Templates use `{{item.*}}` and `{{rss_items}}`. Once K-B's registry lands, add an "RSS items" block whose render calls `itemBlocks` in `src/lib/newsletters/rss.ts`, and teach `placeItems` to find it.
- **Tags**: `rss_match_list` and `people_apply` (Tag them) use `contacts.fields->'tags'`. Switch both to K-A's `contact_tags` at merge.
- **Signup page field**: the subscribe route reads `fields.page`, else the Referer. K-D's signup forms should send `page` (the page address with its UTM tags).
- **plan_feature_rank / plan_line**: any other migration that replaces these must keep 205's entries.
- **TLS for tracking hosts**: the proxy serves any host; the server's TLS allow-list (Caddy on-demand TLS or Fly certs) must accept active `tracking_domains` hostnames like `link_domains`.

## Left out or changed

- The tracking CNAME points at Claritia's own link host (`linkTarget()`), because Claritia counts clicks and opens itself. The plan named Resend's tracking host.
- A digest goes to readers who match any of its items' categories.
- Inbox health uses Claritia's own counts, which cover bounces and complaints reported back to Claritia. Google Postmaster numbers are not pulled.

## Checks

- `tests/pg/newslettersV4Kf.pg.ts` (12): skip-first, guid-then-link dedupe, two checks at once make one post, digest limits, pause after 10 failures with one email, auto-send at 30 minutes to tag matches, plan refusal, link edit, report people with tag and list, Stats more with people and export, tracking domain, Inbox health, plan locks.
- `tests/rssToEmail.test.ts` (20): parser on RSS and Atom, the safe fetch (private hosts, redirects, size, timeout, 304), template filling and escaping, rss_check on a failing feed, a non-feed page, a 304 and a new feed, came-from, the tracking base fallback, plan lines in 205 against plans.ts.

## Running cost

Nothing new to pay for. A feed check is one small HTTP read every 15 minutes per feed and a little worker CPU; Stats and reports are database reads. No Claude tokens.

| | Beta (50 teams) | Growth (500 teams) |
| --- | --- | --- |
| Added servers and services | $0 | $0 |
| Claude tokens | $0 | $0 |
