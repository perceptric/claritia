# The team's own calendar on a form

**25 December 2026.** Built. After someone sends a form, the team's own calendar opens on the thank-you with the
person's name and email filled in. Checks: `tests/formCalendar.test.ts`, `scripts/form-calendar-check.ts` (a browser,
stand-in calendars) and the Calendar steps of `scripts/studio-check.ts`.

## How it works

- Form Studio, Thank-you page, **Calendar**: paste a link or an embed code. The calendar shows on the canvas.
- It loads only after the send, never with the form. Calendly and HubSpot say how tall they are and the frame follows.
- "Open the calendar in a new tab" sits under it, for a browser or a site that blocks frames.

| Pasted | What happens |
|---|---|
| Calendly, Cal.com, HubSpot Meetings, SavvyCal, Google Calendar appointments, Microsoft Bookings, Acuity Scheduling, YouCanBookMe, Zoho Bookings, Koalendar | The calendar shows on the thank-you |
| Any other https link (TidyCal, Chili Piper, a booking page) | It becomes the button's link, and a "Book a time" button is added if there was none |
| Anything else | The last good calendar stays, and the box says what to enter |

The name and email are filled in for Calendly, Cal.com, HubSpot, SavvyCal and Acuity. The others take none.

## Rules it keeps

- **No pasted script runs or is kept.** Only the address is read out of an embed code (`readCalendar`,
  `src/lib/studio/calendar.ts`). The page keeps `<div data-cl-calendar="https://…">`, and `cleanPage` drops any address
  that isn't on the list, so a form never frames a page nobody checked.
- **A wrong calendar costs more than a missing one.** Templates come with none, and Tia adds only a link she was given.
- Names and emails are taken out of the kept address, and added only for the person who just sent the form.
- It doesn't show while a payment is due or a result is still loading.
- Another language of the form shows the main page's calendar.
- The booking lives in the team's calendar. Calendly, Cal.com and HubSpot Meetings tell the page a time was booked, and
  the contact's follow-ups end (`docs/b2b-workflows.md`). The others can't, and Claritia never learns the time itself.
  Scheduling inside Claritia stays removed (`docs/remove-scheduling.md`).

## Tried with real calendars (25 December 2026)

- **Cal.com**: a public page opened in the frame, and a day and a time could be picked. The name and email were filled
  in at the last step. Nothing was booked.
- **Calendly**: a public page opened in the frame, but that account had no open times, so its filled-in details and its
  height message are only checked with a stand-in.
- **The other eight**: only their addresses are checked. Before release, paste one real link of each into a form (check).

## What it costs to run

| | Beta (50 teams) | Growth (500 teams) |
|---|---|---|
| Servers: the calendar loads from the vendor | $0 more | $0 more |
| Vendors: each team uses its own account | $0 | $0 |
| Claude: one more line in Tia's form instructions, read from the prompt cache (check) | under $1 | under $5 |
| **Total** | **under $1 a month** | **under $5 a month** |
