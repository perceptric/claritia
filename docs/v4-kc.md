# Newsletters v4, stage K-C: A/B tests on posts, resend, time zones

What was built for K4, K5 and K6 of `docs/transactional-newsletter-v4-plan.md`. Migration: `supabase/migrations/207_post_tests_zones.sql`.

## Running cost

Nothing new to pay for. Two small job kinds (`send_slot`, `post_resend`) run on `claritia-intel`, which is already up, and
no AI calls were added.

| Stage | Added each month |
|---|---|
| Beta (50 teams) | $0 |
| Growth (500 teams) | $0 |

## K4. A/B tests on posts

- **Publish › A/B test** (`src/components/app/emails/newsletter/PostTest.tsx`), closed by default:
  - **Title:** A is the post's title. Add B to E. The plan caps the count: Free 2, Starter 4, Pro and up 5.
  - **Content:** A and B, on Pro and up. **Write version B** makes a copy of the post (`post_ab_copy`, `emails.ab_of`)
    and opens it in the writer. In that writer, the title reads "Version B", and Continue goes back to the post's
    Publish step.
  - **Pick the winner after:** a `Select` from 30 minutes to 4 hours in 30-minute steps. The default is 4 hours.
  - The share line: 15% get each version with 2 versions, 10% each with 3 to 5. Opens pick the winner of a title test
    and clicks pick the winner of a content test.
  - **The audience warning:** under 500, 750, 1,000 or 1,250 readers (for 2 to 5 versions), one line shows the number.
    The test still runs.
  - The switch is off when the post goes out in each reader's time zone, with one line that says why.
- **Sending** (`post_send`): the publish route now calls `post_send` in place of `email_campaign_send`. `post_send`
  calls `email_campaign_send` unchanged. Then, in the same transaction:
  - It splits the messages by a hash of the post and the reader, the same way 176 does.
  - It holds the rest (`ab_hold`, `send_after` infinity).
  - It writes `email_variants` B to E and queues `ab_pick` at the pick time.
  - The worker can't take a message before the split, because the split commits with the send.
  - Version E needed wider checks on `email_variants.key` and `email_messages.variant`.
- **The winner:** `email_ab_pick` (176) is used as it is. `email_ab_rates` now leaves out machine opens, which also
  helps campaigns.
- **Stop test** (`post_ab_stop`, on the report): picks the leading version now and sends it to the readers still
  waiting. It locks the post, and a second Stop, or the `ab_pick` job after it, returns the winner already picked.
- **The report** (`src/components/app/emails/newsletter/PostReport.tsx`): each version with its title, how many it went
  to and its open or click rate, the winner marked, and Stop test while the test runs.

### Hand-off from the writer (for K-B's Make A/B test)

Open Publish with the titles filled in:

```ts
import { abTestLink } from "@/lib/newsletters/postTest";
const { path, query } = abTestLink(topicId, postId, ["Title B", "Title C"]); // B to E, 1 to 4 titles
navigate("emails", path, query); // newsletters/<topic>/publish/<post>?test=subject&titles=["Title B","Title C"]
```

The Test row opens turned on, as a title test with those titles (`titlesFromSearch`). Version A is the post's own
title.

### Machine opens

Claritia counts opens with its own pixel (`src/app/o/[token]/route.ts`). The app doesn't take Resend's open event at
all, so whether that event carries a machine-open flag wasn't checked (check). The pixel route marks an open as a machine's from the user
agent (`looksLikeBotOpen` in `src/lib/email/track.ts`, Apple Mail privacy proxy and mail scanners), and
`email_messages.bot_open` stays true while every open so far was a machine's (183). The winner, the report's version
rates, the resend count and the combined numbers all leave those out.

Unsubscribe links are `/u/<token>` and are not tracked `/c/` links, so an unsubscribe never counts as a click.

## K5. Resend to people who didn't open

- **The report's resend panel** (in place of the old "Send to people who didn't open" button):
  - The subject starts as "Resending: <title>" and can be changed.
  - **When:** Now, or a day and time up to 14 days ahead.
- **`post_resend_schedule`** checks the resend and queues it:
  - The resend is a scheduled email (`emails.resend_of`, off the archive), with the content the readers got: the
    winning version of a test, or the post.
  - It's refused for a web-only post, before the post has gone to everyone, and once a resend went.
  - A draft left by the older button (183) is reused.
- **Job `post_resend`** (`post_resend_go`) counts the people who didn't open again at send time, then queues one
  message each. It runs once.
- **`post_resend_cancel`** takes back a resend that hasn't gone yet. Then a new one can be made.
- **After it's sent,** the panel shows both sends added up by person, with the post's and the resend's numbers under
  them (`post_report_extras`).

## K6. Send in each reader's time zone

- **Publish › When › Later** gains "At this time in each reader's time zone", on Starter and up. It's off while an
  A/B test is on.
- **The 30-hour rule:** the time must be at least 30 hours ahead in the newsletter's zone (`send_settings.timezone`, the
  same as `ws_tz`).
- **Where a reader's zone comes from** (`contacts.timezone`, newest kept):
  - **A booking:** trigger on `meetings`, from `guest_tz`.
  - **A form fill:** the form now sends the browser's zone (`tz` in the body, from `src/lib/forms/element.ts`).
    `submit.ts` keeps it as `hidden.tz`, and a trigger on `submissions` copies it to the contact.
  - **A country with one zone:** `country_one_zone`, read at send time when the reader has no zone.
  - **Otherwise:** the newsletter's zone.
  - Zone names are checked against `pg_timezone_names`, and an unknown name changes nothing.
- **Sending** (`post_send` with `local_time`):
  - Each reader's zone is read once, when the send is made.
  - Each message gets its 9:00-in-their-zone time and its `utc_offset_min`, and waits (`ab_hold`) for its slot.
  - There's one `email_send_slots` row and one `send_slot` job per UTC offset.
  - `post_slot_go` locks the slot, lets its readers go once, and does nothing on a retry or a second run.
  - The send sweeper (`sends_due`) still sends a message whose time came if its slot job never ran.
  - Pausing works too: a slot that comes while paused leaves its readers paused, and Resume sends them.
- **Locked once scheduled:** the readers are the messages made at scheduling. Unschedule, then schedule again, to
  change them. A slot job left from an old schedule finds its post back in draft and marks the slot canceled.
- **The report** lists each slot: the offset, its time, its readers and Waiting, Sent or Canceled.

## Files

| Part | Files |
|---|---|
| Database | `supabase/migrations/207_post_tests_zones.sql` |
| Rules | `src/lib/newsletters/postTest.ts`, `src/lib/plans.ts` (`post_local_time` Starter, `post_content_test` Pro) |
| API | `src/app/api/newsletters/publish/route.ts` (calls `post_send`; reads `test` and `localTime`) |
| Worker | `worker-intel/jobs/postSend.ts` (`send_slot`, `post_resend`), `worker-intel/index.ts` |
| Publish | `src/components/app/emails/newsletter/PostTest.tsx`, `Publish.tsx` (Test row and the When box only) |
| Writer | `src/components/app/emails/newsletter/WriterScreen.tsx` (version B goes back to Publish) |
| Report | `src/components/app/emails/newsletter/PostReport.tsx`, `src/components/app/emails/NewsletterReport.tsx` |
| Forms | `src/lib/forms/element.ts` (sends `tz`), `src/lib/forms/submit.ts` (`zoneName`, keeps `hidden.tz`) |
| Canvas | `GroupCards.tsx`, `EmailCanvasPage.tsx` (Ungrouped leaves out version B copies) |
| Tests | `tests/pg/newslettersV4kc.pg.ts`, `tests/postTest.test.ts` |

## Changed from the plan, and why

- **`contacts.timezone`, not `contacts.time_zone`:** the column has existed since 033, and quiet hours already read it.
  A second column would split the zone in two.
- **There's no `email_sends` table:** posts send as `emails` rows. So `local_time` is on `emails`, and
  `email_send_slots` is keyed by `email_id`. It has a `people` count and a `canceled` status, beyond the plan's
  columns.
- **Machine opens:** they come from the open pixel's user agent check (`bot_open`), because Resend's open event isn't
  used (above).
- **The pg tests** are in `tests/pg/newslettersV4kc.pg.ts`, in place of the plan's shared `newslettersV4.pg.ts`, so
  stages running side by side don't write the same file.
- **A test needs at least 1 reader per version,** and a smaller audience gets the warning. Campaign A/B (176) needs
  25, but Kit runs a post test on any audience and warns.
- **`email_campaigns` is redefined** (as in 176, with `ab_of is null` added), so version B copies stay out of Email ›
  Campaigns. `publication_posts` needed no change, because a copy has no `topic_id`.
- **The resend's earlier 3-day wait (183) is gone:** the plan allows now or up to 14 days ahead. The resend still waits
  until the post has gone to everyone.

## Left out

- **Choosing which version of a content test the resend uses:** it uses the winner. A resend made while a test is still
  running is refused, because the post hasn't gone to everyone.
- **Make A/B test in the writer:** that's K-B's button. The contract is above.

## Merge notes

- `email_campaigns` is redefined here. A later migration that redefines it again must keep `and e.ab_of is null`.
- `email_ab_rates` is redefined here to leave out machine opens.
- Publish edits are limited to the Test row, the When box and the request body, so they sit beside K-A's recipient
  changes.
