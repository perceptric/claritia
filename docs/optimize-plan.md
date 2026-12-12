# Optimize: A/B tests, link tracking, list checks and live editing together

Plan, 12 December 2026. Four parts that close the gaps against Audienceful's "Optimize" column
(audienceful.com/features, read 12 December 2026): A/B Testing, Link Tracking, List Verification and Real-time
Collaboration. Deliverability, Personalization and Analytics already exist (`docs/email-studio-plan.md` Parts 7 and 10).

| Part | What ships | Migration | New services |
| --- | --- | --- | --- |
| O1 | Link tracking: UTM tags on every tracked link, clicks and people per link | 174 | None |
| O2 | List checks: typo fixes, mail server checks, a check on every address, Check list in Audiences | 175 | None |
| O3 | A/B tests for campaigns: up to 4 versions, a test share, a wait, the winner picked on its own | 176 | None |
| O4 | Live editing together on the email canvas: who's here, their cursors, their edits as they type, live comments | 177 | A `/collab` path on `claritia-relay` |

Each part ships on its own, in this order: O1 and O2 are small and touch nothing the others need; O3 changes the send
pipeline; O4 adds a live connection.

---

## O1. Link tracking

**What people see**

- Settings › Sending gets a **Link tracking** card: Add UTM tags (on by default), Source (default `claritia`), Medium
  (default `email`), and Which links: All links or Only my domains.
- Every tracked link a reader clicks arrives with `utm_source`, `utm_medium`, `utm_campaign` (the campaign's name, or
  the workflow's name for workflow emails, as a slug) and, in an A/B test, `utm_content` (the version: `a`, `b`...).
  A link that already has a `utm_*` tag keeps its own tags: Claritia never overwrites them.
- A campaign's results show each link with its **clicks** and **people**, bot clicks left out.

**How it fits**

- Tags are added when the reader clicks, in `/c/<token>` (`src/app/c/[token]/route.ts`), before the form link is made
  personal. Nothing in the stored email changes, so turning tags off works on emails already sent, and the click map's
  addresses stay clean.
- `withUtm(url, tags)` in `src/lib/email/utm.ts` is a pure function: http and https only, keeps the fragment, never
  replaces an existing `utm_*`, leaves links with merge tags alone (they're never tracked anyway).
- `email_link_tags(p_message)` reads the settings, the email's name, its workflow and the message's A/B version in one
  call; null when tags are off or the link's host isn't the workspace's (Only my domains: the sending domains, with their
  subdomains, and the link domain).

**Data (174)**: `send_settings.utm_on`, `utm_source`, `utm_medium`, `utm_scope` (`all` or `own`);
`send_settings_save` takes them; `email_link_tags(uuid)`; `email_campaign_results` links gain `clicks`.

**Tests**: `tests/utm.test.ts` (existing tags kept, fragments, odd addresses, non-http links untouched);
`tests/pg/linkTracking.pg.ts` (tags off, Only my domains, workflow names, clicks and people with bot clicks left out).

**Running cost**: $0 at Beta and Growth.

## O2. List checks

**What people see**

- Every address gets a check: **Valid**, **Risky** (a shared inbox like info@) or **Invalid** (a domain
  with no mail server, a domain that says it takes no mail, a domain that doesn't exist, a known misspelling). The Audiences
  table has an Email check column with a tag, and the person sheet says why.
- **Check list** on a list in Audiences checks everyone in it in the background, then shows how many are valid, risky
  and invalid, with **Leave out invalid** (they're suppressed as `cleaned`, the reason Mailchimp uses).
- Imports check as they go: typos in common domains are fixed (`gmial.com` → `gmail.com`, `hotmial.com` →
  `hotmail.com`), and addresses on domains with no mail server are left out and counted, like throwaway domains today.
- Marketing sends skip addresses checked Invalid, with the reason `invalid_address`, and the send preview counts them.
  Meeting and workflow emails still go to them, in case the domain was fixed since.

**How it fits**

- Checks Claritia can make for free and without risk: syntax, throwaway domains (exists), shared inboxes (exists),
  typo fixes, and DNS: MX records, a null MX (RFC 7505: `0 .`), and an A record when there's no MX (RFC 5321 falls back
  to it).
- Domain answers are shared across workspaces (a domain's mail servers aren't personal data) in
  `email_domain_checks`, kept 7 days, so a list of 10,000 Gmail addresses costs one lookup.
- A DNS timeout or a server failure never marks an address Invalid: the answer is "unknown", the address keeps
  the check it had, the run counts it as unknown, and it's asked again next time. A wrong Invalid costs more than a missed one (Rule: reliability first).
- Not built: knocking on the mail server to ask about one inbox (an SMTP `RCPT` probe). From our sending IPs it hurts
  their name with Gmail and Microsoft, and most big providers answer yes to everything. Spam traps can't be found by
  anyone without a paid list. Hard bounces already suppress the address on the first try (`suppressions`), which is
  how dead inboxes leave a list here. If customers ask for inbox-level checks, a provider (ZeroBounce, Kickbox) can be
  added behind the same statuses at about $0.004 to $0.008 a check (check).

**Data (175)**: `email_domain_checks (domain pk, status, checked_at)`; `contact_import_log.fixed` and `dead`;
`contacts.email_check` (`valid`, `risky`, `invalid`), `email_check_reason`, `email_checked_at`; `list_checks` (one
row per Check list run, with its counts); `email_check_save`, `list_check_start`, `list_check_clean`;
`email_guard` (marketing only) and `campaign_block_reason` skip `invalid`; `email_audience_counts` counts them. Job `list_check` in `claritia-intel`.

**Tests**: `tests/emailCheck.test.ts` (typos, the DNS answers, timeouts are unknown, imports drop dead domains and keep
everyone when DNS or the database is slow or down); `tests/pg/listCheck.pg.ts` (two clicks start one run, paging and
the bulk lane, unknown counts, Leave out invalid, marketing skips invalid addresses while other emails go).

**Running cost**: DNS lookups are free. $0 at Beta and Growth.

## O3. A/B tests

**What people see**

- In the send panel, **A/B test** under the subject. On, it shows:
  - Versions A to D (A is the email as it is). Each version has its own subject and preview text, and can use another
    email from the same group on the canvas as its content, so a team designs version B beside A.
  - **Test with**: the share of the audience that gets the test (10% to 50%, default 20%), split evenly.
  - **Pick the winner by**: Clicks (default) or Opens.
  - **Wait**: 1, 2, 4, 8, 12, 24 or 48 hours (default 4).
- The test goes out now or at the set time. After the wait, Claritia picks the version with the best rate and sends it
  to everyone else. A tie, or no clicks at all, sends A.
- Campaigns shows "Testing" with the time the winner is picked; results show each version's sent, opens, clicks and
  rate, with the winner tagged.
- The MCP tool `schedule_campaign` takes the same test (`ab: { subjects, share, wait_hours, by }`).

**How it fits**

- `email_variants (email_id, key, subject, preheader, html, text, links, source_email)` holds B to D; A stays on
  `emails`. `email_messages.variant` says which a message gets; `ab_hold` marks the rest, waiting for the winner with
  `send_after = infinity` (the trick Pause already uses).
- `send_claim` takes the subject, preview text, HTML, text and links from the message's version; `email_click` reads
  links from the version too, so click indexes always match the HTML that was sent.
- Picking the winner is one job (`ab_pick`), queued for the end of the wait. `email_ab_pick` locks the email: a winner
  already picked returns it (two jobs at once pick once). Rates count messages that went out (sent or delivered).
  If fewer than half the test messages have gone (warm-up held them), the pick waits an hour, up to 24 hours, then
  picks from what went.
- Pause during the test holds the test; Resume never lets the held rest go before a winner. Pause after the pick works
  as today. Cancel works only while nothing has gone, as today.
- Smart send and Gradual send aren't offered with a test: the test needs everyone in it to get it at the same time.
- Too small: each version needs at least 25 people in the test, or the send stops with one line saying so.

**Data (176)**: `emails.ab` (jsonb: share, wait_hours, by, winner, picked_at, reason), `email_variants`,
`email_messages.variant`, `email_messages.ab_hold`; new `email_campaign_send` (takes `p_values.ab`), `send_claim`,
`email_click`, `email_campaign_pause`, `email_ab_rates`, `email_ab_pick`, `email_campaigns` (testing state and `ab`),
`email_campaign_results` (versions, and links counted across versions). Job `ab_pick` in `claritia-intel`
(`worker-intel/jobs/abPick.ts`); the send panel's test is `src/components/app/emails/AbTest.tsx`.

**Tests**: `tests/pg/abTest.pg.ts` through the real send worker: the split is even and frozen; each version's
messages carry its subject and links; clicks map to the right version's links; the rest never go before the pick;
two picks at once pick once; a tie and no signal pick A; Pause and Resume during the test hold the rest; a test held
by warm-up waits; too few people refuses and leaves the draft as it was.

**Running cost**: no new services and no AI calls. $0 at Beta and Growth.

## O4. Live editing together

**What people see**

- On the email canvas, the avatars of everyone else in the group sit in the top bar, each in their color.
- Their cursors move on the canvas with their names, at canvas scale, so panning and zooming still line up.
- An email someone is changing has their color around it and their name on it. Their changes show as they make them.
  While they're changing it, it's read-only for others ("Lena is editing"), and it frees 8 seconds after they stop.
  This keeps two people from writing over each other.
- Comments and versions show up for everyone as they're added, without a reload.
- If the live connection drops, the canvas works as it does today, saving as it goes, and reconnects on its own.

**How it fits**

- `next start` can't hold sockets. `claritia-relay` already runs a WebSocket server on OVH; it gets a third path,
  `/collab`, with its own module (`relay/collab.mjs`). No new image, server or DNS name.
- Sign-in: the browser sends its Supabase access token in its first message; the relay asks `/auth/v1/user` with it
  once per connection and checks membership with `is_member` as that user. The name comes from the user's
  `user_metadata`. The socket closes when the token runs out, and the browser reconnects with a fresh one.
- Rooms are `<workspace>:<group>`. The relay keeps who's in each room in memory and forwards: presence, cursors
  (sent at most 20 times a second), edit claims, live docs (at most 5 times a second) and "comments changed".
- Live docs go out only for an email the sender holds a claim on. A claim is first come; the relay refuses a second
  person's claim and tells them who has it.
- Saves still go through `email_draft_save`, which now takes the revision the editor last saw (`p_rev`); a stale save
  from another person is refused ("Changed elsewhere") and the editor takes the newer copy. The same person's saves
  never conflict, so Tia, paste and a second tab keep working. The live layer is a speed-up; the database stays the
  judge.
- `COLLAB_URL` on `claritia-web` (for example `wss://relay.tryclaritia.com/collab`) turns it on. It's read when the
  page loads, so no rebuild. Without it the canvas works alone, as today. The canvas reads `draft_rev` on its own,
  so it keeps working before 177 runs.
- At Growth, more than one relay needs the rooms shared through Postgres `LISTEN` (as `claritia-intel` does for
  jobs). One relay holds Beta and early Growth.

**Data (177)**: `emails.draft_rev` and `email_draft_save(..., p_rev)` with the check.

**Tests**: `tests/collab.test.ts` against a real relay on a random port: a bad token is refused, a non-member is
refused, two members see each other, cursors and docs reach only the room, an edit claim blocks the other person and
frees after the timeout or on leave, a dropped socket frees its claims. `tests/pg/draftRev.pg.ts`: a stale save is
refused and leaves the newer copy.

**Running cost**: the relay already runs on the OVH server. Each open canvas is one socket (a few KB of memory) and
about 1 to 5 KB a second while someone moves. $0 at Beta; at Growth, plan for the relay's container to need 512 MB,
on the same server, $0 added (check if the server fills up).

---

## Running cost, all four parts

| | Beta (50 teams) | Growth (500 teams) |
| --- | --- | --- |
| New servers | $0 | $0 (check the OVH server's room for the relay at 512 MB) |
| Paid services | $0 | $0 |
| Claude tokens | $0 | $0 |
| **Added each month** | **$0** | **$0** |

Optional later: inbox-level checks through a provider, about $0.004 to $0.008 a check (check), charged to the
workspace as checks.

## Setup on the server

1. Run migrations 174 to 177 in order.
2. `claritia-relay` needs nothing new: it uses `SUPABASE_URL` and its key. `SUPABASE_PUBLISHABLE_KEY` is used first if
   it's set.
3. Set `COLLAB_URL` on `claritia-web` to the relay's public `wss://` address with `/collab` and restart it.
