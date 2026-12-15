# Audiences, cleaned up

The approved demo is the Audiences page of the redesign canvas (Audiences, cleaned up; Audiences, no one yet;
Audiences, one person). Code: `src/components/app/emails/AudiencesView.tsx` and its parts,
`supabase/migrations/212_audience_clean.sql`, `tests/pg/audienceClean.pg.ts`.

## What changes

- **One title.** The header says Audiences; the count lives in the numbers under it.
- **Numbers on top** of the view on screen (`audience_stats`): People (and how many joined in 30 days), Subscribed (and
  the share of people), New in 30 days (against the 30 before), Unsubscribed (and how many in 30 days).
- **An even left column.** Everyone, then Lists and Segments as plain labels with a + each, every row with its icon.
  Four ready-made views come first under Segments: Opened in 30 days, Never opened (got emails, opened none), Booked
  a meeting, Filled a form (`p_ready` on `audience_people`, counts from `audience_ready_counts`). They're built in, so
  they can't be renamed or deleted. Imports and Blocked addresses sit at the bottom of the column.
- **Import and Export** are buttons with their names; Add person stays the one black button.
- **Stars and activity** on each person: Engagement is 1 to 5 stars from how many of the emails of the last 180 days
  they opened (1 plus 4 times the share, rounded; none when they got no email then), and Activity counts emails
  opened, forms filled and meetings booked. A mail scanner's open never counts. Engagement sorts.
- **The start screen shows whenever there's no one**, even with lists: the drawing, "Add your first people" and four
  ways in: Import a file, Connect a form, Connect an app (Shopify, Stripe), Add by hand. The toolbar waits for people.
- **One person's panel** (`audience_person`): name, status, stars, opened of got, clicked, forms, meetings, lists and
  tags, and their last 50 things newest first (added, joined a list, opened, clicked, filled a form, booked, left), with
  Edit for the fields.

## Running cost

No new servers, services or AI calls: the numbers and the panel are database reads on screens people already open.

| | Beta (50 teams) | Growth (500 teams) |
| --- | --- | --- |
| Servers and services | $0 | $0 |
| Claude | $0 | $0 |
| **Total added** | **$0 a month** | **$0 a month** |
