# Transactional emails and Domains

Emails an app sends through the API (receipts, sign-in codes, shipping updates), designed in Claritia and sent with one
call. They were built in the v4 plan (`docs/transactional-newsletter-v4-plan.md`), removed in December 2026, and came
back here with the newer look, their own limits and a Domains page every email shares. Newsletters stay removed.

## Where things are

| Part | Where |
|---|---|
| Logs, the editor for an email sent by its ID, sheets. The list is Emails › Workflows (`docs/transactional-workflows.md`) | `src/components/app/emails/tx` |
| Emails › Domains: the list and one domain's page | `src/components/app/emails/domains/Domains.tsx` |
| Words for sends, limits and domains (pure, tested) | `src/lib/emails/txWords.ts`, `src/lib/email/domainWords.ts` |
| Send, batch, read and cancel | `src/lib/emails/{transactional,txInput,txApi}.ts`, `/api/v1/emails/*`, docs at `/docs/api` |
| Send again and Test from the app | `/api/emails/transactional`, `/api/emails/transactional/test` |
| 72 hours of grace for a domain, and the emails to its owner | `231_domain_grace.sql`, `worker-intel/jobs/sendingNote.ts` |
| Limits, pausing, senders per email, hidden data | `232_transactional.sql` |
| Checks | `scripts/transactional-check.ts`, `tests/txWords.test.ts`, `tests/transactional.test.ts`, `tests/apiV4.test.ts`, `tests/pg` |

The editor is the email canvas with one email on it (`EmailCanvasPage`, `groupId` `tx:<email id>`). Typing `{` inserts a
data field, and the canvas shows the email filled with its sample data.

## Domains

- Settings › Sending moved to Emails › Domains. Settings › Sender keeps who emails come from, topics, link tracking and
  inbox health.
- A domain has two answers. **Transactional** is ready once DKIM and the return path check out. **Campaigns** also need
  DMARC.
- A DNS lookup that times out changes nothing. A record that's really gone starts a 72-hour clock: emails keep going, the
  owner is emailed, and the page says "Fix by" with the day. After that, its emails stop until the record is
  back.
- The page names the company that manages the domain's DNS and links to it. Records copy one by one or all at once.
- The test sender (`app_config` `test_sender`, empty means off) lets a new workspace send to its own members before it
  has a domain.

## Limits

| Plan | Emails a month |
|---|---|
| Free trial | 100, and it stops when the trial ends |
| Growth | 10,000 |
| Pro | 50,000 |
| Scale | 250,000 |

- The monthly limit is firm. The owner is emailed at 80% and 100%.
- A new workspace starts at 1,000 a day. That doubles each week, and there's no daily limit after six weeks. Days turn at
  midnight UTC. Our own products start at 10,000 a day (`own_product`, set by `product.ts connect`), and their monthly
  limit is Scale's.
- Campaigns and workflows stop at 80% of the SES account's daily quota and wait, so the rest is always there for
  transactional emails (`BULK_DAY_SHARE` in `src/lib/email/ses.ts`). The quota is read every 10 minutes.
- Transactional emails and campaigns pause apart, at 4% hard bounces or 0.2% spam complaints over 7 days. The owner
  resumes either one in Sending limits.
- Transactional emails go out ahead of campaigns and workflows.
- Tests, and sends that never went out, don't count.

## Finished emails

An app that makes its own emails sends the whole thing: `html` (and `text`), a `subject` and a `from_name`, under any
`email` ID. An ID the workspace doesn't have yet is made the first time, and is only there to group Logs and hold the
From address (`244_finished_emails.sql`).

- It goes out exactly as given. `{{name}}` stays as it is, links aren't tracked, and no design is needed.
- The body waits in `tx_bodies` and is deleted once the email goes. Logs keep the subject, the tags and what happened, so
  Resend isn't offered.
- `from` is one send's own From address, on any of the workspace's ready domains. Without it, the email's address is
  used, then the workspace's (253).
- Headers can start with `X-`, or be one of `List-Unsubscribe`, `List-Unsubscribe-Post`, `List-ID`, `List-Help`,
  `In-Reply-To`, `References`, `Auto-Submitted`, `Precedence`, `Feedback-ID`, `Importance` and `Priority`. An
  unsubscribe link needs angle brackets: `<https://example.com/u/1>`.
- `retry_unclear: true` tries again, up to 3 times, when SES never answers. SES can't tell us whether the first one
  went, so the email may arrive twice. That's the right trade for a sign-in code. Without it, the send ends as Possibly
  sent and is never sent again.
- `optional: true` is for emails people can do without (`255_optional_emails.sql`, below).
- Every email webhook carries the send's `tags`, so the app can find its own record. The events: `email.sent`,
  `email.delivered`, `email.bounced`, `email.complained`, `email.suppressed` (a blocked address, nothing sent) and
  `email.failed`. They're about transactional emails only.

## Optional emails

An app's tips, trial reminders and digests can go through the same API as its sign-in codes, with `optional: true`:

- A spam complaint about one unsubscribes that address: no more optional emails, but codes and receipts still arrive.
- They count and pause with campaigns and workflows, so a bad week of tips never stops a code. Codes go first.
- A hard bounce blocks everything, because the address doesn't exist.
- The app still adds its own unsubscribe link (`List-Unsubscribe`) and decides who gets what.

Amazon keeps a block list of its own for the whole account, across every workspace. In SES (us-east-2), Suppression list ›
Account-level settings, keep only **Bounces** on. With complaints on, one complaint anywhere blocks that person's codes in
every app. Claritia's own list handles complaints.

## SMTP

For tools that only send over SMTP, such as Supabase Auth (GoTrue) or WordPress. `relay/smtp.mjs`, inside
`claritia-relay`, turns each message into the same send the API takes, so limits, blocked addresses and Logs are shared.

| Setting | Value |
|---|---|
| Host | `smtp.tryclaritia.com` |
| Port | 465, with TLS from the start. There's no 587 or STARTTLS |
| Username | The email's ID in Logs, such as `sign-in`. It's made on the first send |
| Password | An API key with `emails:send` |

For GoTrue, that's `GOTRUE_SMTP_HOST`, `GOTRUE_SMTP_PORT`, `GOTRUE_SMTP_USER` and `GOTRUE_SMTP_PASS`, with
`GOTRUE_SMTP_ADMIN_EMAIL` on a domain that's ready in the workspace.

- The From address in the message is the one that's used. If its domain isn't ready, the answer is 554 with the reason.
- Each recipient gets their own send, up to 50 a message, so a reader never sees who else got it.
- 250 means the API has queued it. The relay tries the API three times, then answers 451, which means try again later.
- The same message sent twice (same Message-ID and words) goes out once. `retry_unclear` is always on here.
- Up to 14 MB. Pictures placed inside the message (`cid:`) are refused, so link to them.

**To turn it on**, once, on the server. Until then nothing outside can reach it:

1. Point `smtp.tryclaritia.com` at the server, with no proxy in front (DNS only on Cloudflare).
2. Add `--entrypoints.smtps.address=:465` to Traefik, publish port 465 on its container, and open it in the firewall.
3. Add these labels to `claritia-relay` in its Compose file, then restart both. `letsencrypt` is the certificate
   resolver's name, so change it if yours differs.

       - traefik.enable=true
       - traefik.tcp.routers.claritia-smtp.entrypoints=smtps
       - traefik.tcp.routers.claritia-smtp.rule=HostSNI(`smtp.tryclaritia.com`)
       - traefik.tcp.routers.claritia-smtp.tls.certresolver=letsencrypt
       - traefik.tcp.routers.claritia-smtp.service=claritia-smtp
       - traefik.tcp.services.claritia-smtp.loadbalancer.server.port=2525

4. Check it: `openssl s_client -connect smtp.tryclaritia.com:465 -servername smtp.tryclaritia.com` shows a valid
   certificate and `220`.

Never publish 2525 itself: it's unencrypted, and only Traefik should reach it. `CLARITIA_API_URL` on the relay names the
app if it isn't at `APP_URL` or `https://app.tryclaritia.com`.

## Replies

A send with `replies: true` has the Reply-To `r-<send id>@<REPLY_DOMAIN>`. SES receives that domain's mail, and each reply
goes to the workspace's `email.replied` webhooks with the send, its `tags` and the reply (`src/lib/email/replies.ts`,
`/api/email/replies`, `tx_reply` in 253).

- `verified` says the sender's address passed DMARC. `auto` marks out-of-office notes, and `spam` is SES's own verdict. An
  email with a virus is dropped.
- Attachments are listed by name and size, without their content. SES sends back emails over 150 KB, so a reply with a
  file usually bounces. Taking those needs an S3 bucket, which isn't built.
- Up to 50 replies a send. They're kept in the webhook log for 30 days, like every webhook.

**To turn it on**, once: in SES (us-east-2), verify `reply.tryclaritia.com`, then add an MX record for it to
`10 inbound-smtp.us-east-2.amazonaws.com`. Make an SNS topic, and a receipt rule for that domain with the action Publish to
Amazon SNS topic. Set `REPLY_DOMAIN` and `SES_REPLY_TOPIC_ARN` on `claritia-web`, then subscribe
`https://app.tryclaritia.com/api/email/replies` to the topic. Until then, `replies` is refused with
`replies_not_configured`.

## Keys for one domain

A key can be kept to one sending domain and its subdomains (Settings › API keys, `api_keys.from_domain`). It can only have
`emails:send`, because any other scope could reach the rest of the workspace.

## Our own products

A product of ours that sends through Claritia gets a workspace of its own, so its bounces never pause another one's
emails. Its setup on the server makes everything with `worker-intel/product.ts`, inside the `claritia-intel` container:

    docker exec <claritia-intel> node worker-intel/product.ts connect <name> <owner's email> <from address>
    docker exec <claritia-intel> node worker-intel/product.ts keys <name> <owner's email> <webhook address>
    docker exec <claritia-intel> node worker-intel/product.ts workflows <name> <owner's email> <address for replies> <company address>

`deploy/product-emails.sh` does all of this on the server for Omniscient, Arrowsterr and Punchy Mango, and moves
Claritia's own sign-in emails to Amazon (docs/signup.md). It adds the DNS records when Namecheap runs the domain
(`deploy/claritia-dns.py`), and puts back what a step breaks. The image carries both files; the script's first lines say
how to run it. Another product needs its facts in `facts()` there, the routes for sign-in and events in its app, and
`optional: true` on what people can turn off.

- `connect` makes the workspace, puts it on Scale without billing, sets its sender, adds the domain, and lists the DNS
  records with their state. Run it again to see how the domain is doing. A plan someone pays for stays.
- `keys` works once the domain is ready. It makes an API key that can send emails and events, and a webhook for
  emails that didn't arrive, and ends the ones it made before. It prints secrets, so its output goes into the product's settings only.
- Arrowsterr's emails are 83 workflows of one email each, in eight folders (`products/arrowsterr.ts`, words in
  `arrowsterrMails.ts`). Its sign-in emails hide their details, so a code never shows in Logs. Its app keeps
  deciding who gets which and when, and calls each by its event. While one is a draft the app sends its own copy, once
  it's live ours goes, and while it's paused nobody gets it. A line can be left out when its detail isn't sent
  (`showIf` on `event.<detail>`).
- `workflows` puts the product's workflows (`worker-intel/products/`) in its workspace once, as drafts in a folder, with
  the brand and the contact fields they use. After that they're edited in the app: the folder's name is what says it was
  done, so it never writes over them. It also sets the reply address and the postal address marketing emails need.
- Only someone with Docker on the server can run it. It works as the owner, through the functions the app uses.

## Private data

- **Hide data in Logs** (one email's Settings) masks the values once the email has gone. Send again isn't offered for it.
- Every send's data is deleted after 30 days. Attachments go as soon as the email does.

## Running cost

Assumes 5,000 transactional emails a month for each team. SES Essentials is $0.16 per 1,000 (read for
`docs/ses-plan.md` on 12 November 2026). SMTP runs inside `claritia-relay`, so it adds nothing. Replies assume one for
every 100 emails, at $0.10 per 1,000 (read on Amazon's page on 28 December 2026; check that it covers receipt rules).

| | Beta (50 teams) | Growth (500 teams) |
|---|---|---|
| Emails sent a month | 250,000 | 2,500,000 |
| SES sending | $40 | $400 |
| Delivery notices (SNS) | under $1 (check) | about $2 (check) |
| Replies received | under $1 (check) | $2.50 (check) |
| Extra servers, database, Claude tokens | $0 | $0 (check the disk: about 2.5M rows a month) |
| **Total a month** | **about $41** | **about $405** |

If every Growth team were on Scale and used its whole allowance, the 125 million emails would cost about $20,000 a month
in SES. The limits above are what hold that down, so a change to them should come with a new total here.

## To do before turning it on

1. Merging to `main` runs 231 and 232 and deploys.
2. The test sender: pick a domain we own, verify it in SES, then set `app_config` `test_sender` to its full address.
3. SES sends at the account's rate. Check the quota covers both kinds of email.

## Records by DNS provider

`src/lib/email/dnsTips.ts` shows the records as the domain's DNS provider asks for them. Adds nothing to the monthly bill.

- **Names:** GoDaddy, Namecheap and Cloudflare add the domain themselves, so names come without it. An unknown provider gets the full names.
- **Priority:** an MX record's priority has a line of its own.
- **Namecheap:** MX records go under Mail Settings with Custom MX selected, which turns off the mail service selected there.
- **Cloudflare:** CNAME records are set to DNS only. Custom domains and tracking domains say this too.

## Next

- One-click DNS set-up (Domain Connect): needs a template accepted by each DNS provider and a signing key. Until then,
  people copy the records.
- Webhooks out for delivered, bounced and opened. Cancel and reschedule in Logs.
- Later: an EU region, and dedicated IPs ($24.95 a month each on Amazon's page, and only worth it at a steady high volume).
  An EU region needs its own SES account limits, and the database would still be where it is now.
- Left out on purpose: sending by Tia or MCP, the approval page, and the API requests tab of the older build.
