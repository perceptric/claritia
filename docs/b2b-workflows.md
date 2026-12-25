# Complete B2B workflows

**25 December 2026.** Built: the shared setup and the first three. A team picks a workflow, sets a style, a calendar and
a lead owner, and gets the form and every email as drafts, with a checklist to go live.

| Workflow | For | Form | After it |
|---|---|---|---|
| Demo for a buying committee | Software companies | Demo for a buying committee | 4 emails, 10 days |
| Audit request | Agencies | LinkedIn ads audit request | 3 emails, 5 days |
| Switching IT provider | IT and security providers | Managed IT transition inquiry | 3 emails, 9 days |

## What the person does

1. **Emails › Workflows › New workflow › Complete workflows.** Three steps (`RecipeSetup.tsx`), each with a live picture:
   - **Style**: one of 24, or their own brand. The form and the emails wear the same one.
   - **Booking calendar**: a link or an embed code, or nothing for now. It goes on the form's thank-you and behind every
     calendar button in the emails.
   - **Lead owner**: a team member, or the routing rules when there are any. They get the alert.
2. **Create workflow** makes a draft form and a draft workflow (`/api/workflows/recipe`). Nothing sends.
3. **The checklist** (`Checklist.tsx`, the editor's first tab) lists what's left, each with the control that settles it:
   the words in `[brackets]`, the calendar, the form, the sender, Slack, and a test of every email. It reads the draft
   itself, so it's right after any edit and works for a workflow made from nothing. A calendar added here goes into the
   emails and onto the draft form's thank-you; a form already published says it has none, with a button to open it.
4. **Publish.** It's refused while a `[bracket]` or an empty button link is left.

## When the follow-ups stop

A body with `stopOn: ["booked"]` ends for a contact who booked a time, or whose follow-ups someone stopped (migration 238).

| Signal | From |
|---|---|
| A time booked on the form's thank-you | Calendly, Cal.com and HubSpot Meetings tell the page (`saysBooked`, `src/lib/studio/calendar.ts`) |
| A time booked from an email | The button opens `/m/<token>`, the same calendar on our page, which hears it the same way |
| The team | Slack alert, the contact's panel |
| Another system | `POST /api/v1/workflows/stop` |

- **Google Calendar, Microsoft Bookings, SavvyCal and the rest can't say a time was booked.** The setup says so, and the
  team stops the follow-ups by hand or through the API.
- **A reply to an email doesn't stop them.** Claritia doesn't read inboxes.
- A booking is the event `lead.booked`, not `meeting.booked`: that one is a meeting made in Claritia, and goes to
  customers' webhooks and Salesforce.
- `followup_stop` ends waiting runs in one transaction and takes back emails that haven't gone. A run a worker holds at
  that moment asks `workflow_stopped` right before each email or wait. Races, crashes and repeats: `tests/pg/followupStops.pg.ts`.
- An alert comes before the first email in every recipe. Someone who books at once gets no email, and the lead owner
  still hears (a test holds every recipe to this).

## Lead alerts

By Slack when it's connected; the checklist offers it to owners. Without Slack, by email, through the form's own
notification, so nobody gets two for one answer.

## Adding one

A recipe is a file in `src/lib/workflows/recipes` (`types.ts` says what it holds) and a line in `index.ts`.
`tests/recipes.test.ts` fails until every part is right: the form exists and asks what the steps read, each email passes
the design check in all 24 styles and a plain brand in light and dark, no text is empty or unfinished, the alert comes
first, and it can go live once its blanks are filled.

A style is **written into** the emails (`wear.ts`): editing one later never depends on the style list. "Your brand"
writes nothing, so those emails follow the brand kit.

## Not checked

- **A real booking on Calendly, Cal.com or HubSpot.** Checked with stand-ins that send the same message. Calendly
  documents `calendly.event_scheduled`; HubSpot's `meetingBookSucceeded` is from its community, not its docs. Before
  release, book one real time on each and see the contact's follow-ups end (check).
- Outside the US, the later emails go only to people who agreed to marketing emails.

## Not built

The other nine workflows, newer versions of the older templates, and Tia rewriting the words for the team.

## What it costs to run

At 50 leads a month for each team, 3 emails each, none stopping early.

| | Beta (50 teams) | Growth (500 teams) |
|---|---|---|
| Emails: 7,500 and 75,000 a month at $0.90 per 1,000 (check) | about $7 | about $68 |
| Database: a few rows for each lead | under $1 | under $5 |
| Claude: using one calls no model | $0 | $0 |
| Slack, and each team's own calendar | $0 | $0 |
| **Total** | **under $8 a month** | **under $73 a month** |

The emails count toward each team's plan, like any other.
