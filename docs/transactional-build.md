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
  midnight UTC.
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
- Every email webhook carries the send's `tags`, so the app can find its own record. The events: `email.sent`,
  `email.delivered`, `email.bounced`, `email.complained`, `email.suppressed` (a blocked address, nothing sent) and
  `email.failed`. They're about transactional emails only.

## Our own products

A product of ours that sends through Claritia gets a workspace of its own, so its bounces never pause another one's
emails. Its setup on the server makes everything with `worker-intel/product.ts`, inside the `claritia-intel` container:

    docker exec <claritia-intel> node worker-intel/product.ts connect <name> <owner's email> <from address>
    docker exec <claritia-intel> node worker-intel/product.ts keys <name> <owner's email> <webhook address>
    docker exec <claritia-intel> node worker-intel/product.ts workflows <name> <owner's email> <address for replies> <company address>

- `connect` makes the workspace, puts it on Scale without billing, sets its sender, adds the domain, and lists the DNS
  records with their state. Run it again to see how the domain is doing. A plan someone pays for stays.
- `keys` works once the domain is ready. It makes an API key that can send emails and events, and a webhook for
  emails that didn't arrive, and ends the ones it made before. It prints secrets, so its output goes into the product's settings only.
- `workflows` puts the product's workflows (`worker-intel/products/`) in its workspace once, as drafts in a folder, with
  the brand and the contact fields they use. After that they're edited in the app: the folder's name is what says it was
  done, so it never writes over them. It also sets the reply address and the postal address marketing emails need.
- Only someone with Docker on the server can run it. It works as the owner, through the functions the app uses.

## Private data

- **Hide data in Logs** (one email's Settings) masks the values once the email has gone. Send again isn't offered for it.
- Every send's data is deleted after 30 days. Attachments go as soon as the email does.

## Running cost

Assumes 5,000 transactional emails a month for each team. SES Essentials is $0.16 per 1,000 (read for
`docs/ses-plan.md` on 12 November 2026).

| | Beta (50 teams) | Growth (500 teams) |
|---|---|---|
| Emails sent a month | 250,000 | 2,500,000 |
| SES sending | $40 | $400 |
| Delivery notices (SNS) | under $1 (check) | about $2 (check) |
| Extra servers, database, Claude tokens | $0 | $0 (check the disk: about 2.5M rows a month) |
| **Total a month** | **about $41** | **about $402** |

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
- Webhooks out for delivered, bounced and opened. Cancel and reschedule in Logs. Keys for one domain.
- Later: SMTP, replies coming in, an EU region, dedicated IPs.
- Left out on purpose: sending by Tia or MCP, the approval page, and the API requests tab of the older build.
