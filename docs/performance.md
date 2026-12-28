# Emails › Performance

One report that answers "is my email working?", from a first email to millions. Built in 249
(`supabase/migrations/249_performance_any_size.sql`), in place of 189's `workspace_analytics`.

## What counts

- **Emails sent**: every kind, transactional ones included. Tests are left out.
- **Contacts**: everyone with an email address, as Audiences counts them, on a list or not.
- **Opened** is a share of the sends whose opens can be seen. Only marketing emails carry the open pixel, so a
  transactional email shows "–" (Not tracked), never 0%. When no send in the period could show an open, its number and
  column are left out. **Clicked** is the same: an email an app sends finished (244)
  keeps its own links. Opens from bots and scanners don't count.
- **Low delivery**: over 1 in 20 bounced, were rejected or failed, from 50 sends. Emails still on their way don't count
  against it.

## What shows at each size

The rules are in `src/lib/emails/performance.ts`, tested in `tests/performance.test.ts`.

| Sends in the period | The emails part | Numbers |
|---|---|---|
| None, ever, and no contacts or submissions | First screen: Add domain, then Open Workflows | None, and no period to pick |
| None in this period | When the last one went, and the shortest period that has it | Contacts and Emails sent only |
| 1 to 9 | Every send, one by one | Counts: "3 of 4" |
| 10 to 49 | A row an email, and the latest five sends | Counts |
| 50 or more | A row an email | Rates, and changes once both periods have 50 |

- More than 10 emails: tabs, a search and pages of 10. The Contacts chart shows from 50 sends or 50 contacts.
- A workflow is one row with its emails inside, across every version that sent them.
- Ordering by a rate puts emails with fewer than 50 sends last, so one lucky send never tops the list.
- 1.24M from a million, with the full number on hover. "<0.1%" for a rate that would round to 0.
- Contact sources shows once the period has new contacts, as Workflows and Forms do.
- On a phone, a row's numbers sit under its name.
- The emails part loads and fails on its own, with Try again. Export has every email, not the page on screen.

## Speed and cost

The database counts, orders and pages (`performance_emails`). With 1,000,000 sends, 1,000,000 contacts and 2,000 emails on
a test machine: the report took 0.5 s for 30 days and 1.0 s for 12 months, a page of emails 0.06 s and 0.23 s.

It adds $0 a month at Beta (50 teams) and at Growth (500 teams): no paid service, no AI and no new server.

## Checks

`tests/pg/analytics.pg.ts` for the numbers and `scripts/performance-check.ts` for every size in a real browser.

## Next, not built

A chart of sends, opens and clicks over time, results from email (submissions after a click), delivery by inbox, and
Tia's read of the period.
