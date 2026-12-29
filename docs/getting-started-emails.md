# Getting-started emails

New workspaces get a short run of emails in their first weeks, sent to the person who made the workspace. Each one
asks for one thing and is skipped once that thing is done. When: `src/lib/tips/plan.ts`. Words and look:
`src/lib/tips/mail.ts`. Sending: `src/lib/tips/send.ts`, from claritia-intel every 15 minutes
(`worker-intel/index.ts`). Log, switch and last seen: `supabase/migrations/170_getting_started.sql`.

| Day | Email | Sends when |
|---|---|---|
| 0 | Your first lead starts here (their form, or an example, and the steps with what's done) | The guided setup is done, or an hour after the workspace is made |
| 1 | Say it once, Tia builds it (a sentence turning into a form) | No form yet |
| 2 | It's live, now let people find it (the form in their brand and its link) | A form, but no responses |
| 3 | Submissions and counting (who sent the latest ones) | A form got responses |
| 6 | Reply in a minute, even at midnight (a night's replies on a line of times) | A form, but no live workflow of the team's own and no campaign sent |
| 8 | Bring in the people you work with | The only member, with no open invite |
| any | Submissions in your trial (the bar and the plans) | On the trial with 80% of its responses used, once a month |
| 14 | Stuck is fine, send us two sentences (a note half written) | On the trial and not seen for 7 days |
| 21+ | New submissions while you were away | Not seen for 14 days and something came in since, at most every 90 days, while the trial is open |
| any | Your Claritia trial ends on (date) | On the trial with 3 days or less left |
| any | Your Claritia trial has ended (you're on Free now, and what that has) | The trial ended in the last 3 days |

The two trial emails go to the first owner of every workspace on the trial, also those the others leave out (made before
`TIPS_START`, or by someone already in another workspace). A workspace that has or had a plan gets neither, and a trial
that ended more than 3 days ago gets nothing, so turning them on never sends old news.

Rules: one a day at most, 9:00 to 18:00 in the workspace's time zone (the workspace's sending time zone, else the
owner's availability schedule, else UTC). The welcome goes at any hour. Paying workspaces only get the welcome and the
setup emails (days 1 to 8). Someone who was already in another workspace doesn't get them. Each person can turn them
off in Settings › Profile, or with the link in each email (`/api/email/tips`, which shows one button; mail apps use
the List-Unsubscribe header).

The guided setup's own welcome (`welcome_email`, 169) stays quiet for workspaces these emails cover, so nobody gets
two welcomes. Before 170 has run, or with `TIPS_OFF=1`, it sends as before.

Sending: each email is claimed in `tips_log` before it goes, so two workers never send it. A busy provider is tried
again with growing waits; a send that still fails gives its claim back for the next run, and one with no clear answer
keeps it, so nobody gets it twice (`tests/tips.test.ts`).

The look and the parts are every Claritia email's: `docs/claritia-emails.md`.

Settings (all optional): `TIPS_START` (default 2026-11-19; older workspaces only get the trial emails), `TIPS_FROM` (default
hello@mail.tryclaritia.com), `TIPS_REPLY_TO` (default hello@tryclaritia.com), `TIPS_SIGN_NAME` and `TIPS_SIGN_ROLE`
(shown on the help email), `TIPS_OFF=1`. The turn-off link is signed with `SECRETS_KEY`. Named `TIPS_` because
`nurture` already means the contact nurtures in Email (042).

Previews: `node scripts/mail-previews.ts` writes `email-previews/` (ignored by git).

## Setup

Run `supabase/migrations/170_getting_started.sql` with `psql` against the VPS database, then redeploy `claritia-web`
(the Settings switch and the turn-off link) and `claritia-intel` (the sender). Safe to run twice.

## Running cost

No new service and no AI. At most 12 emails per new workspace through the Resend account the meeting emails already
use: about 600 emails a month at Beta (50 teams) and 6,000 at Growth (500 teams), inside the current Resend plan
(check the plan's monthly cap). The 15-minute run is a few count queries per new workspace on the VPS database, and
`tips_log` holds one small row per email. **$0 added a month at Beta and $0 at Growth.**
