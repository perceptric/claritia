# Scheduling, simplified (plan)

Status: built (Part A and Part B). Teams moved to Settings › Team. `tests/liveSlots.test.ts`, `scripts/scheduling-check.ts`. Two parts. Part A fixes busy times on the booking page and ships first. Part B cuts
Scheduling down to three pages and one meeting type editor.

## Part A: the booking page checks the calendar before it shows times

### What's wrong now
- The times a guest sees come only from the saved copy of busy times (`busy_blocks`, read by `meeting_inputs` in
  `hostStates`, `src/lib/meetings/server.ts:57`).
- Google is asked live only after the guest picks a time (`liveAt`, `server.ts:168`). That's why the page offered
  9:00 and then said "That time was just taken."
- The saved copy is filled by Google's push and a refresh every 10 minutes (`calendar_refresh`,
  `worker-intel/jobs/calendars.ts`). When that copy is old or empty, every time looks free.

### The fix
1. **Ask Google when the guest opens a day or a week.** The slot request (`/api/book/t/[ws]/[slug]` GET and the
   one-off, poll, reschedule and form booking routes) calls `liveBusyFor` for the hosts over the days shown, at most
   7 days at a time, and adds what it finds to the busy times before picking free slots.
   - Same 1.5-second limit as today. If Google is slow or down, the page falls back to the saved copy.
   - What Google returns is written back into `busy_blocks`, so the saved copy is fixed too.
   - Answers are kept for 60 seconds per host and range, so a guest clicking around doesn't call Google each click.
2. **Keep the check on pick.** It still runs right before booking, for the last few seconds.
3. **Find why Vincent's saved copy was old.** Read-only look on the server at his calendar account: last refresh,
   watch channel, errors, and whether "Check for conflicts" is on. Needs your OK, since it runs on the server.
4. **All-day events marked Free stay free.** That's how Google, Calendly and Cal.com treat them.

### Tests (reliability rule)
- Saved copy empty, Google says busy: the time is not offered.
- Google slow past the limit: times come from the saved copy, and the page still loads.
- Google refuses the sign-in: the account turns to Reconnect, and times come from the saved copy.
- Two quick requests for the same week make one call to Google.

## Part B: three pages, one editor

### Today
Five sidebar pages (Meeting types, Upcoming, Availability, Booking page, Links and polls), two meeting type editors
(the side panel and All settings), hours editable in three places, single-use links made in three places, and teams
edited both in Availability › Team and in Routing.

### After
Scheduling opens to three pages in the sidebar.

**1. Meetings** (today's Upcoming)
- One list. A "Show" dropdown picks Upcoming, Past or Canceled. Host, type and status go under one Filter button.
- List or Week, Export CSV, and the row menu (Open, Mark held, Mark no-show, Join) stay.

**2. Meeting types**
- One table holds meeting types and links (one-time links, suggested times, polls). A "Kind" filter narrows it.
- New opens a short dialog: name, length, and one person or a team. No template gallery.
- **Your booking page** opens from the page header as a sheet: name, headline, photo, welcome line, which meetings
  show, look. The Booking page sidebar item goes away.
- **Share** on a row holds everything about sending it: Copy link, Embed, One-time link, Suggest times by email, and
  Poll. Links and polls made here show in the same table.
- **One editor**, the side panel, with these sections:
  - Basics: name, link, length, where (Google Meet, Zoom, Teams, phone, in person, custom link).
  - When: schedule (picked from Availability), breaks before and after, notice, how far ahead, most a day.
  - Who: one person, or a team. A team takes turns (Any free or Next in line) or meets all together (group, with
    seats). Routing rules stay here.
  - Questions: name and email, plus up to 10 of your own.
  - After booking: message or redirect, payment with Stripe.
  - Emails: the type's meeting workflows, with Open in Workflows.
  - More (shut by default): reschedule rule, who can book, most a week.

**3. Availability**
- One page, no tabs. Sections from top to bottom: Calendars (connected accounts, check for conflicts, add bookings
  to), Weekly hours (schedule dropdown, time zone, copy to other days), Days off and other hours on a date.
- Team caps and members move to the team itself (Who section, and Settings › Team). The Availability › Team tab and
  the second teams editor in Routing go away.

### Taken out
| What | Why |
| --- | --- |
| All settings (the second editor, `meetings/TypeEditor.tsx`) | Everything useful moves into the one panel |
| Owner first | It needs the CRM owner, and the CRM is gone |
| Double round robin (pool A and pool B) | Rare for small teams; a team that takes turns covers it |
| Host weights and tiers | "Some get more" on the team covers it |
| Team copies (locked settings pushed to people) | Made for large orgs |
| Webex, PayPal and Square on meeting types | Stripe covers payment; Meet, Zoom and Teams cover video |
| Time grid (paint the week) | A second way to edit the same hours |
| Template gallery on New | A short dialog is faster |
| Links and polls page, Booking page page | Moved into Meeting types |
| Availability tabs (Hours, Calendars, Team, Away) | One page |

Meeting types already set to a removed kind keep working as they are. The editor shows them as a team that takes
turns, with a line saying the old setting is kept until changed. No data is deleted and no migration is needed.

### Old addresses
`/scheduling/upcoming` opens Meetings, `/scheduling/booking` opens Meeting types with the booking page sheet,
`/scheduling/links` opens Meeting types filtered to links, and `/scheduling/availability/<tab>` opens Availability
scrolled to that section.

## Build order
1. A: busy times on the booking page, with tests. Ships alone.
2. B1: sidebar to three pages, Availability as one page, old addresses.
3. B2: one meeting type editor; All settings removed.
4. B3: Share menu, links and polls in the types table, booking page sheet, New dialog.
5. Checks: tsc, unit tests, pg tests, the booking and scheduling browser checks with screenshots in light and dark,
   then docs and CLAUDE.md.

## Running cost
- Part A: one Google free/busy call per host when a guest opens a day or week, at most one a minute per host and
  range. Google Calendar API calls are free within the project's quota (check the quota on Google's page).
  Beta (50 teams): $0 a month. Growth (500 teams): $0 a month.
- Part B: screens only. $0 a month at Beta and at Growth.
