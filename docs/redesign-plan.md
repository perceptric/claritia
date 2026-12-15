# Redesign: Omniscient's look on every screen (December 2026)

The approved demo is the design canvas "Claritia redesign, every screen" (https://claude.ai/artifact/H8i3RtwFAWj6tz6jyyQGS6):
17 screens and 12 empty states. This plan turns it into the app. It comes after the removal of Newsletters,
Transactional and Email › Brand (`claude/remove-nl-tx`).

## Running cost

UI only: no new service, job, table or AI call. It adds **$0 a month** at Beta (50 teams) and at Growth (500 teams).

## R1. The look (done first, shared by every screen)

- **Tokens** (`src/app/globals.css`): a white shell (`shell`) under the sidebar and the page, the page as one white
  raised panel (`bg-card`, `shadow-rest`). `brand` is black (#0a0a0a): the one primary button, the open sidebar link,
  picked tabs and segments, switches and checkboxes that are on, and focus. Claritia green stays for the mark and live
  states only. Status colors keep their pairs.
- **Sidebar**: the open link is a solid black row with a white label and icon. Email and Scheduling still stay shut
  until clicked; their pages sit indented under them with no guide line.
- **Page** (`ui.tsx`): a 48px header, the title in 15px semibold, actions on the right. The body is white for lists,
  records and editors; reports and dashboards pass `well` for the light gray ground that cards sit on.
- **Tabs and Segmented**: the picked one is black with white text; the rest are plain gray text.
- **Tables** (`Th`, `Td`): a gray 12px header with a stronger line under it, rows on light hairlines, no column lines.
- **Buttons**: 32px, 6px corners (the earlier 6px rule stays). One black primary per view.
- **Empty states**: Omniscient's tile drawing (`Drawing.tsx`). A tool's first screen is `ToolIntro` with `drawing`
  (220px): the drawing, a short title, one line and the button that makes the first one. "No matches" under a filter
  is `Empty` with `drawing="nomatch"` (160px) and Clear filters.

## R2. The screens

Each screen follows its artboard. Demo sources: `Main` (Audiences), `Campaigns`, `Performance`, `Workflows`, `Forms`,
`FormEditor`, `MeetingTypes`, `Upcoming`, `Availability`, `BookingPage`, `BookingPublic`, `Links`, `Chat`,
`LandingPages`, `Ads`, `Apps`, `Settings`, and the `*Empty` boards.

- **Audiences**: lists and segments become a column of views on the left (Everyone, then Lists and Segments, each with
  its count and a + to make one). Tags are a filter ("Tag is customer") and a column. After filtering, Save as segment.
  Fields leave the header: they live in Settings › Fields, and the Columns menu ends with Manage fields. The header has
  one black Add person, with Import and Export as icon buttons. Settings gains Fields and Tags pages.
- **Campaigns**: one-off emails only. Workflow emails and the Automations and All tabs leave this page; tabs are All,
  Drafts, Scheduled and Sent with counts. A table: campaign and subject, status, sent to, date, people, opened, clicked.
- **Performance**: a June-style dashboard on the well. One strip of five numbers with what changed, the trend of people
  on your lists against the last period, Best emails, Where people came from. A period segment in the header.
- **Workflows**: the list is a table with tabs All, Live, Paused, Drafts (folders stay reachable).
- **Forms**: a table of forms with views, fills, rate and the meeting it books. The form editor has three columns: the
  sections and their fields on the left, the form in the middle on the well, the picked field's settings on the right.
- **Scheduling**: Meeting types as a table (hosts, who takes it, where, booked). Upcoming grouped by day. Availability as
  a Weekly hours card and a Days off card. Booking page: settings on the left, a live preview on the right. The page
  guests see is one card: host and meeting, a month calendar, then open times.
- **Links and polls, Landing pages**: tables with tabs and one primary button.
- **Chat**: the thread in a 720px column, Tia's confirm cards, the box at the bottom; a new chat shows the drawing, one
  big title and the box.
- **Ads**: five numbers in one strip, then the campaigns table with each platform's logo. With no account: Connect
  buttons with logos.
- **Apps**: groups of app cards, a logo, the name and Connect or Connected.
- **Settings**: a left list of sections (Workspace, Team, Fields, Tags, Sending, Brand, Billing, Developers and the rest
  that exist), each page a title, one short line and its content.

## R3. Checks

tsc, `npm test`, eslint on changed files, `npm run build`, `test:db` with only the 8 known failures, and a browser check
(`scripts/redesign-check.ts`) that opens every screen, full and empty, and saves screenshots.
