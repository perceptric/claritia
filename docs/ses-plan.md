# Moving Claritia's email from Resend to Amazon SES

Status: Steps 1 to 4 on by default from 22 November 2026 wherever the server has SES keys (`EMAIL_SES_DOMAINS=off` and `EMAIL_SES_MOVE=off` turn them off). SES keys, the configuration set and the SNS subscription are live. Production access approved (seen in the SES console on 22 November 2026: 50,000 a day, 14 a second, account health Healthy). Claritia's own mail and customer domains both go through SES; no customer had a sending domain when this was turned on, so no move emails went out that day.

Done so far: AWS account, SES in us-east-2 on the Essentials plan, `tryclaritia.com` verified (three DKIM records and
MAIL FROM `mail.tryclaritia.com`, added through the Hostinger DNS API), `vincent@perceptric.com` verified, production
access requested as Marketing.

## 1. Why, in numbers

| Sends a month | Resend Scale | SES Essentials ($0.16 per 1,000) | Saved |
|---|---|---|---|
| 500K (Beta, 50 teams at about 10K each) | $350 | $80 | $270 a month |
| 5M (Growth, 500 teams) | $2,300 | $800 | $1,500 a month |
| 25M (Growth, every team at a 50K allowance) | about $11,500 | about $3,800 | about $7,700 a month |

Prices read on resend.com/pricing and the SES pricing page and console on 12 November 2026. SES à la carte at $0.10
per 1,000 isn't offered in the console wizard; Essentials is the plan in use.

## 2. Everything that uses Resend today

| # | What | Where | SES replacement |
|---|---|---|---|
| 1 | Workflow and campaign sends, one batch call a second per workspace, keyed so a repeat can't send twice | `worker-intel/jobs/email.ts`, `src/lib/email/resend.ts` | SES v2 `SendEmail`, one call per email under a rate bucket |
| 2 | Customer sending domains: make, verify, check records, delete | `domain_check` and `domain_remove` jobs, `src/lib/email/domains.ts` | `CreateEmailIdentity`, `PutEmailIdentityMailFromAttributes`, `GetEmailIdentity`, `DeleteEmailIdentity` |
| 3 | Delivery, bounce and complaint events, signed webhook | `src/app/api/email/events/route.ts`, `src/lib/email/webhook.ts` | Configuration set → SNS → `/api/email/ses`, checked by `src/lib/email/sns.ts` |
| 4 | Meeting and routing email with calendar invites, over SMTP | `src/lib/email/smtp.ts`, `worker-intel/jobs/meetings.ts` | SES SMTP, `email-smtp.us-east-2.amazonaws.com:465` |
| 5 | Alerts (failures, digests) straight to Resend's API | `src/lib/alertSender.ts` | The shared sender |
| 6 | Email codes on forms | `src/lib/forms/codes.ts` | The shared sender |
| 7 | Teammate alerts on forms and routing, one batch call | `worker-intel/jobs/forms.ts`, `worker-intel/jobs/router.ts` | The shared sender, one call each under the bucket |
| 8 | Test inboxes receive mail (`inbox.tryclaritia.com`), fetched from Resend's receiving API | `src/lib/inbound.ts` | SES receiving rules → S3 → the app reads the message (region check, below) |

Claritia ran on SES before Resend. Commit `ef0a641` removed `src/lib/email/sigv4.ts` (AWS signing, tested against
AWS's own examples), `src/lib/email/ses.ts` (identities and sending) and `src/lib/email/sns.ts` (SNS checks). They come
back, fitted to today's `provider.ts`. `sending_domains` still has `mail_from` and `dkim_tokens`.

## 3. How it fits together

- **One sender shape**, `Sender` in `src/lib/email/provider.ts`: `send(out, key)`, `sendMany(items)`, and the domain
  calls. `resendClient` and `sesClient` both fit it.
- **Each domain names its provider**: `sending_domains.provider` (`resend` or `ses`, migration 144), plus
  `EMAIL_SES_DOMAINS` on the server for Claritia's own domains (`tryclaritia.com`, then `all`). `senderFor(domain)`
  picks the sender; places 5 to 7 above use it too, so nothing calls a provider's address directly anymore.
- **No double sends.** SES has no idempotency key. The send row is claimed before the call (as today); an answer that
  never came back (timeout, cut connection, 5xx) is `unknown` and never sent again; a throttle is `later` and uses no
  try; a refused address fails that one email only.
- **Speed.** A token bucket at the account's `MaxSendRate` (read from `GetAccount` every hour), shared across the
  worker, plus each workspace's own rate as today.
- **Events.** `/api/email/ses` confirms the SNS subscription once, for our topic only, checks each message's signature
  and certificate host, and passes it to the same `email_event_apply` Resend uses. The SNS `MessageId` is the event
  id, so a repeat counts once. A hard bounce or a complaint suppresses the address for every provider.
- **Customer MAIL FROM** is `bounce.<domain>`, since `mail.<domain>` is often a customer's own mail server. Claritia's
  own stays `mail.tryclaritia.com`. Records live on a subdomain, so a customer never edits their root SPF.
- **Both sets of records can live side by side.** Resend's (`resend._domainkey`, `send.`) and SES's (three
  `._domainkey` tokens, `bounce.`) don't clash, so a domain can switch back in one update until Resend is turned off.

## 4. The steps

### Step 0. AWS ready (you, in the console, about an hour)

1. Production access approved (done, 22 November 2026). If AWS asks questions, answer with the use case in `docs/sending-setup.md`.
2. Raise limits when approved: ask for 200,000 a day and 50 a second (Service Quotas › SES). Granted so far: 50,000 a day, 14 a second.
3. SNS topic `claritia-ses-events`, with a delivery policy that retries for 24 hours.
4. Configuration set `claritia`: event destination SNS for Bounce, Complaint, Delivery, Reject, DeliveryDelay and
   RenderingFailure. Engagement tracking off (Claritia tracks clicks itself).
5. Account settings: account-level suppression list on for bounces only (complaints are kept per workspace, `docs/transactional-build.md`, "Optional emails"); Auto Validation off.
6. IAM user `claritia-ses` with the policy in section 7, one access key.
7. SES › SMTP settings: SMTP credentials (for Step 5).
8. CloudWatch alarms: `Reputation.BounceRate` at 4% and `Reputation.ComplaintRate` at 0.08%, to SNS and the team's
   email. AWS reviews an account at 5% and 0.1% and can pause it at 10% and 0.5% (check).
9. Budgets: a monthly alert at $50.
10. Keys on the OVH server yourself, in the `.env` of the `claritia-web` and `claritia-intel` Compose projects (README, Deploy), never in chat:
    `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `SES_REGION=us-east-2`, `SES_CONFIGURATION_SET=claritia`,
    `SES_SNS_TOPIC_ARN`, later `SES_SMTP_USER`, `SES_SMTP_PASS`.

### Step 1. The code, switched off (built)

- `src/lib/email/sigv4.ts` and `src/lib/email/sns.ts` restored; `src/lib/email/ses.ts` rebuilt on today's
  `SendError` (simple and raw sends, the send rate from `GetAccount`, identities for Step 3).
- `src/lib/email/senders.ts`: `sesDomains` (reads `EMAIL_SES_DOMAINS`), `routedSender` for the send job,
  `routedBatcher` for teammate alerts (a batch with any SES email is refused before anything goes, so each goes over
  the mailer), `routedMailer` for raw mail (SES's raw send, so meeting invites on SES domains need no SMTP), and
  `systemSend` for alerts and form codes.
- `worker-intel/jobs/email.ts`: a round sends Resend's first tries in one batch and SES's one by one; an unclear SES
  answer stays `unknown` (never sent again), while Resend's keyed one is tried again.
- `/api/email/ses` takes SNS: subscription confirmed for our topic only, every message checked, events into
  `email_event_apply` and `meeting_mail_event` like Resend's.
- Tests: `tests/ses.test.ts` (13), and the sending database tests (`tests/pg/email.pg.ts`, `mailboxes.pg.ts`) still pass.
- With `EMAIL_SES_DOMAINS` empty, or no AWS keys, every email goes exactly as before.

Migration 144 (`sending_domains.provider`) moves to Step 3, where it's first used.

### Step 2. Claritia's own mail on SES (one week of watching)

On by default (22 November 2026): with `EMAIL_SES_DOMAINS` unset or empty, the server treats it as `tryclaritia.com`: alerts, form codes, teammate alerts, meeting emails from `mail.tryclaritia.com`
and Claritia's own workflows go through SES (the subdomain follows its parent).
Done when: a week with bounces under 2%, complaints under 0.05%, no `unknown` sends, events arriving for every
delivery.
Back out: set `EMAIL_SES_DOMAINS=off` on `claritia-web` and `claritia-intel` and restart them. `GET /api/version` shows `ses.keys` and `ses.own` (yes or no) so the switch can be checked from outside.

### Steps 3 and 4. Customer domains on SES (built)

On by default wherever the server has SES keys; `EMAIL_SES_MOVE=off` turns both off (`sesMoveOn` in `src/lib/email/senders.ts`, `supabase/migrations/145_ses_domains.sql`):

- **New domains** added in Settings › Sending are made on SES: the identity with Easy DKIM, MAIL FROM
  `bounce.<domain>`, and five records plus DMARC (`sesRecords`, `checkSesRecords` in `src/lib/email/domains.ts`). The
  domain opens for sending once SES confirms DKIM and MAIL FROM and DMARC is there.
- **Existing domains** get "Move to new sending" (owner only). Its five records show beside the Resend ones, checked
  every 10 minutes; the domain keeps sending on Resend until SES verifies them, then `provider` flips to `ses` in one
  update (`sending_domain_ses_update`), logged as `sending.domain_on_ses`.
- **Each message's provider** comes from its domain in `send_claim`: SES only while the domain's SES records check
  out; if they stop, messages go back to Resend, where the domain is still verified. A domain can be put back on
  Resend in one update until Step 7.
- **Safety:** SES identities belong to the whole AWS account, so Claritia's own domains (`CLARITIA_OWN_DOMAINS`,
  default tryclaritia.com and perceptric.com, plus `EMAIL_SES_DOMAINS`) can't be added, and an identity already in the
  account is made again on a workspace's first check, so fresh DKIM records prove that workspace holds the DNS.
  Removing a domain deletes its identity.
- Tests: `tests/pg/sesDomains.pg.ts` (5), `tests/ses.test.ts` (15).

- **Nobody has to find the button** (`supabase/migrations/146_domain_move_emails.sql`,
  `worker-intel/jobs/domainMoves.ts`): once an hour while customer domains are on SES, the worker starts the move for every
  verified Resend domain, emails each workspace owner the records once they're ready (`src/lib/email/moveEmail.ts`),
  and sends reminders at 7 and 14 days with only the records still missing, never both at once. A step is claimed
  before it goes, so two workers never send it twice, and given back only when nothing went out. A domain on SES gets
  nothing more; one still on Resend after the reminders keeps working. Tests: `tests/pg/domainMoves.pg.ts` (5),
  `tests/moveEmail.test.ts` (3).

### Step 5. Meeting invites over SES SMTP (small)

`smtpFromEnv` picks the relay by the sending domain's provider. Invites keep their calendar part; meeting bounces keep
matching by address when the SMTP answer has no id (067).

### Step 6. Test inboxes (only if Funnel QA still uses them)

SES receiving rule on `inbox.tryclaritia.com` that stores each message in S3; `src/lib/inbound.ts` reads it from S3
instead of Resend. SES receives mail only in some regions; us-east-2 support is "check". If it isn't there, the rule
runs in us-east-1 and only the MX record changes.

### Step 7. Resend off

When every domain is on SES and a week has passed with Resend unused: remove `RESEND_API_KEY`, the webhook and
Resend's DNS records (`resend._domainkey`, `send`, `rsend`), then cancel the plan.

## 5. Watching it

- Settings › Sending shows each domain's provider and status.
- An internal page lists each workspace's bounce and complaint rate over 7 days; a workspace over 5% bounces or 0.1%
  complaints is paused and its owner told, so one bad list never puts the account at risk.
- Virtual Deliverability Manager (on, included in Essentials) for inbox placement by mailbox provider.
- The CloudWatch alarms from Step 0.

## 6. Reliability tests (CLAUDE.md: the send pipeline)

- AWS signing matches AWS's test examples (restored).
- A timeout or 5xx after the request left is `unknown` and never sent again; a throttle is `later` with no try used; a
  burst stays under the send rate.
- SNS: a forged signature, a certificate from another host, another topic, an old message and a repeated one are each
  refused or counted once; the subscription confirms only for our topic.
- A hard bounce or complaint from SES suppresses the address on Resend too, and the other way round.
- `senderFor` follows the row; a domain flips only after SES verifies all five records; a domain halfway through a move
  keeps sending on Resend; switching back is one update.
- Places 5 to 7 send through the shared sender on both providers.
- Meeting invites keep their calendar part over SES SMTP.

## 7. IAM policy for `claritia-ses`

```json
{
  "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow", "Action": ["ses:SendEmail", "ses:SendRawEmail"], "Resource": "arn:aws:ses:us-east-2:<account-id>:*" },
    { "Effect": "Allow", "Action": ["ses:CreateEmailIdentity", "ses:GetEmailIdentity", "ses:DeleteEmailIdentity", "ses:PutEmailIdentityMailFromAttributes", "ses:ListEmailIdentities", "ses:GetAccount"], "Resource": "*" }
  ]
}
```

Step 6 adds `s3:GetObject` on the inbox bucket only.

## 8. Risks

| Risk | What we do |
|---|---|
| AWS turns down production access | Stay on Resend; nothing in Steps 1 to 7 is switched on |
| One customer's list hurts the whole account | The pause in section 5; later, customer sending in its own AWS account under AWS Organizations |
| SNS can't reach us for a while | The 24-hour retry policy; the app is behind Traefik with automatic restarts |
| A customer never adds the records | Their domain keeps working on Resend until Step 7, and Step 7 waits for them |
| SES's limits are lower than Resend's at first | The bucket keeps us under them; ask AWS to raise them as volume grows |

## 9. Running cost

| Item | Beta (50 teams) | Growth (500 teams) |
|---|---|---|
| SES Essentials sends, $0.16 per 1,000 | about $80 | about $800 |
| SNS to HTTPS, about one notice per email | under $1 (check) | about $3 (check) |
| S3 for test inboxes (Step 6) | under $1 (check) | about $1 (check) |
| CloudWatch alarms | about $0.20 (check) | about $0.20 (check) |
| Resend while domains move | $90 to $350, then $0 | $0 once moved |
| Claude tokens | none | none |
| **Total after the move** | **about $82** | **about $805** |

## 10. Order and timing

| Step | Who | Time |
|---|---|---|
| 0. AWS ready | You (console) | About an hour, plus AWS's answer (usually a day) |
| 1. The code, switched off | Claude | One release |
| 2. Claritia's own mail on SES | Switch | One week of watching |
| 3. New domains on SES | Claude | One release |
| 4. Moving existing domains | Customers | Two to four weeks |
| 5. Invites over SES SMTP | Claude | Small |
| 6. Test inboxes | Claude | Small, only if still used |
| 7. Resend off | You and Claude | One day |
