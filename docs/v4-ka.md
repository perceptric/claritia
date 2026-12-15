# Newsletters v4, stage K-A (K7 to K10)

Readers' statuses, cold readers and Win them back, stars, Fields, Tags, Segments, posts sent to some readers,
import extras and exports. Plan: `docs/transactional-newsletter-v4-plan.md` K7 to K10.

## Migrations

- `supabase/migrations/201_newsletter_statuses.sql`
  - Statuses: subscribed, unsubscribed, bounced, complained, blocked. Suppressions set the last three: bounced or
    cleaned is bounced, complained is complained, manual is blocked.
  - Cold is a flag (`subscriptions.cold_at`) on a subscribed reader, shown as status "cold".
  - `last_engaged_at` is kept by a trigger on a new click or a non-bot open, with a backfill.
  - Newsletter settings: `cold_days` (30 to 365, default 90) and `skip_cold`.
  - Win back: `winback_list`, `winback_workflow` and `winback_at`.
  - Stars: `reader_stars`, the `reader_star_rows` view and `publication_star_counts` (now and 30 days ago).
  - Readers: `publication_readers` (status, stars, sort) and `publication_reader`.
  - Cold readers: `publication_cold`, `publication_cold_save`, `newsletter_cold_unsubscribe`.
  - Win-back RPCs: `newsletter_winback_list`, `_save` and `_start`.
  - The daily check: `newsletter_cold_mark` and `newsletter_cold_due`, queued hourly by pg_cron where it runs and by the
    worker's timer.
  - `newsletter_resend_some` sends the confirm email again to picked readers, at most once a day each.
- `supabase/migrations/202_fields_tags_segments.sql`
  - Fields: `audience_fields`, `audience_field_save`, `audience_field_delete`. Deleting a field people have needs
    their count.
  - Tags: the `tags` and `contact_tags` tables, filled from the old `fields.tags` and kept in step by a trigger. RPCs:
    `audience_tags`, `_save`, `_merge`, `_delete`, `contacts_tag` and `contact_tag_list`.
  - Segments: `segments.rule`, the whitelist compiler (`audience_rule_cond` and `audience_rule_where`, with every
    value read from the rule passed as `$2`), `audience_rule_preview`, `audience_segments`, `_save`, `_delete` and
    `segment_contacts`.
  - Posts to some readers: `reader_filter_keep`, `newsletter_post_send` and `newsletter_post_count`.
  - Imports: `contact_files` gains `tags`, `topic_id` and `clear`. Adds `contacts_blank_clear` and a 12-argument
    `contact_file_start`, and changes `contact_file_apply`.
  - Exports: the `reader_exports` table, the private `exports` bucket, `reader_export_rows` (up to 5,000 at once),
    `reader_export_start`, and the job's RPCs.

## Code

- Libraries:
  - `src/lib/emails/segmentSql.ts`: the rule whitelist the builder checks against.
  - `src/lib/newsletters/readers.ts`: status words, stars and a post's filter.
  - `src/lib/newsletters/winback.ts`: the win-back emails and workflow.
  - `src/lib/emails/importExtras.ts`: import extras.
  - `src/lib/emails/exportCsv.ts`: the export file.
  - `src/lib/emails/readerExport.ts`: the `reader_export` job.
- Worker:
  - `worker-intel/jobs/newsletterReaders.ts`: the `newsletter_cold` job.
  - `worker-intel/index.ts`: adds `newsletter_cold`, `reader_export` (one at a time) and an hourly `newsletter cold`
    timer.
- Routes:
  - New: `/api/newsletters/winback` makes the list and the workflow. Tia (Sonnet) writes the 2 emails through the step
    cache, with plain emails as the fallback.
  - `/api/newsletters/publish` takes `filter` and sends through `newsletter_post_send`.
  - `/api/newsletters/resend` takes `contactIds`.
  - `/api/emails/import` takes `tags`, `newsletter` and `blankClears`.
- Screens:
  - Subscribers (`SubscribersTab.tsx`):
    - Status and stars filters, search, and sort by stars.
    - The Cold readers card: Win them back, Unsubscribe them, Leave them.
    - Pick rows for Add tag, Resend confirm or Unsubscribe.
    - The drawer shows status, stars and tags you can add or take off, and has Resend confirm.
    - Export makes the file at once up to 5,000 rows. Bigger exports run as a job, and the link comes by email.
  - Stats has the Engagement card (`Stars.tsx`).
  - Settings has the Cold readers card.
  - Publish has Only some readers (`Narrow.tsx`): tags, segments and stars, with a live count.
  - The import sheet has Tags, Add to newsletter and Blank cells clear fields.
  - Audiences has Fields, Tags and Segments (`AudienceSetup.tsx`), with the rule builder, live count and export.
- Tests:
  - `tests/newslettersV4Readers.test.ts`: 8 unit tests.
  - `tests/pg/newslettersV4Readers.pg.ts`: 8 database tests covering:
    - cold marking skips new readers;
    - a click ends a win-back, and 21 days with no click unsubscribes;
    - bounced, complained and blocked readers get no post;
    - a segment count matches the count from hand-written SQL, and quotes are safe;
    - narrowing, including when nobody is left;
    - deleting a field needs the confirm, and tags merge;
    - an import with tags, a newsletter and blank cells clearing;
    - an export that emails its link once.

## Changed from the plan, and why

- **Cold is a flag, not a status.** A "cold" status would take readers off the list, so they would stop getting posts.
  The screens still show "Cold" as a status.
- **Bounced, complained and blocked come from suppressions.** They are never undone on their own, so Welcome never runs
  twice.
  - The send guard still checks only "unsubscribed".
  - The suppression itself blocks the send.
  - T-A's block list may use its own table. If it does, its trigger should also set "blocked" here.
- **Pending is worked out** from `newsletter_pending` and not stored as a status.
- **The daily check is a job kind (`newsletter_cold`)**, queued once a day for each newsletter.
- **Stars:** a reader who joined under 60 days ago with no opens gets 3, so new readers don't look gone.
- **Segments are compiled in plpgsql** because the app reads through PostgREST. `segmentSql.ts` is the app's copy of
  the whitelist. The function is named `segment_contacts` because `segment_members` is already a table.
- **Scheduled posts are narrowed when they are scheduled**, not checked again at send time. That would need changes to
  the send guard, which is T-A's area.
- **Win them back:**
  - Clicking it makes the workflow, makes it live through `/api/workflows/publish` and starts it.
  - The emails can be edited from the card.
  - Readers still in a win-back after 21 days are unsubscribed.
- **Exports:**
  - Up to 5,000 rows download at once. Bigger exports go to the job.
  - The job marks the export mailed before it sends the email, so a retry never sends a second email. If the send
    fails after that mark, the link isn't sent. The pg test covers this case.
- **Imports that wait for an owner** keep only their people. Tags, newsletter and blank cells apply only to imports
  that are added at once.
- **Left out:**
  - Tagging from forms, link clicks, polls and workflow steps. Those belong to other parts.
  - `contacts.time_zone` belongs to K-C (migration 207).

## Running cost

- Win-back emails: one Sonnet call per newsletter, cached, about $0.02 each (check).
  - Beta (50 teams): under $1 a month.
  - Growth (500 teams): about $10 a month.
- Exports use storage for 5 days. This is a few cents at both stages.
- The cold check is one small query per newsletter per day. It costs nothing extra.
