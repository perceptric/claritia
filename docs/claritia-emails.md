# The emails Claritia sends

Every email Claritia itself sends, and how to change one. Emails a customer writes in Emails or Workflows aren't these.

## What they share

- One picture on a colored panel, drawn from what really happened: the person's own words, the form as it looks, the count, the file. Never a stock scene where real data exists, never a number we made up.
- A title that says why it matters, one or two warm sentences, then one button. Words follow `.claude/skills/warm-writing`: clear first, no exclamation points, no questions, submissions counted as submissions.
- Mint for good news, sky for something to do, butter for something to look after, paper for the rest.
- Everything is plain tables and inline styles, with a text copy. Pictures are drawn in HTML, so an email still reads with images off.

## Where each one is

| Email | Written in |
|---|---|
| New submission, contact alert, auto-reply, results, save and finish later, email code | `src/lib/forms/mails.ts` |
| Share a form by email | `src/lib/share/shareMail.ts` |
| Getting started (nine) and the free trial (two) | `src/lib/tips/mail.ts` (`docs/getting-started-emails.md`) |
| Welcome after setup, invite | `src/lib/team/welcome.ts`, `src/lib/team/invite.ts` (`docs/signup.md`) |
| New lead, response time | `src/lib/router/emails.ts` |
| Campaign alerts | `src/lib/campaigns/alertMail.ts` |
| Domain, limit and pause notes, move to a new provider, test email | `src/lib/email/sendingNote.ts`, `moveEmail.ts`, `testMail.ts` |
| Webhook disabled, mailbox signed out, export ready, test alerts | `src/lib/webhooks/offEmail.ts`, `src/lib/mailbox/server.ts`, `src/lib/emails/exportMail.ts`, `src/lib/alerts.ts` |
| For a developer: the site tag, a domain, a page | `src/lib/visitors/developerMail.ts`, `src/lib/pages/developerEmail.ts` |
| Sign-in (six) | `tools/auth_emails.py` in the website's repo; `supabase/templates` holds copies |

The parts are in `src/lib/mail/kit.ts`: `systemMail` for the whole email, then `card`, `row`, `steps`, `stats`, `bigNumber`, `connection`, `codeWindow` and the rest.

## Emails that go to a customer's own people

The auto-reply, results, save and finish later, code and shared form wear the customer's brand, not ours (`src/lib/mail/brand.ts`): their logo or name, colors and the form itself, from `mail_look` (migration 246). The look only dresses the email: when it can't be read, the email goes out plain (`tests/claritiaEmails.test.ts`). SVG logos show as the name, because mail apps don't draw SVG.

## Sign-in emails

The sign-in service loads them from `https://tryclaritia.com/email/auth/<name>.html`, so a push to the website's `main` changes them. Their subjects are settings on the server (`GOTRUE_MAILER_SUBJECTS_*`). Pictures: `tools/auth-pictures.js` there.

## A look before a change ships

- `node scripts/mail-previews.ts` writes every email but the campaign alerts to `email-previews/` (ignored by git); `node scripts/alert-previews.ts` writes those.
- `tests/claritiaEmails.test.ts` reads the same samples: a subject, a text copy, one main button, full addresses, no questions, nothing half filled in. A new email goes in the samples.

## Running cost

$0 a month at Beta (50 teams) and at Growth (500 teams): the same number of emails, no AI calls, one more small database read for the emails in a customer's brand.
