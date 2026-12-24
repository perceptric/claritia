# Audiences as one table (215)

Audiences opens on one table of every audience, laid out like Conversion's, in place of the column of views on the
left (`docs/audiences-clean-plan.md`). Each audience opens on its own page. How it looks now is in `docs/audiences-calm-ui.md`.

## The table (`src/components/app/emails/AudiencesHome.tsx`)

- Header: Audiences, Import, and one black New with a menu: List, Segment, Segment with Tia, Import CSV, Folder.
- A bar with tabs (All, Lists, Segments, each with its count), a search and a sort (Recently updated, Name, Most people).
- Rows: Everyone first (All people), then lists and segments in no folder, then each folder's line (a click opens or
  closes it; its menu renames, moves up or down, deletes) with its rows, then Ready-made with the four ready-made views.
- Columns: Name (an icon for a list or a segment), Type (Static for a list, Live for a segment or ready-made view),
  People, Ads (the logo of each platform a list goes to, or None), Updated (a list's newest member or when it was made;
  a segment's last save), and a menu (Rename, Move to a folder, Take out of the folder, Delete).
- Picked rows move to a folder. Imports and Blocked addresses are links at the bottom.
- With no one yet, the start screen with four ways to add people.
- Grouping, tabs, search and sort are pure: `src/lib/emails/audienceTable.ts`, `tests/audienceTable.test.ts`.

## One audience (`src/components/app/emails/AudiencesView.tsx`)

- Header: the path (Audiences, then its folder), its name (click to rename a list or segment), Static or Live, how many
  people, and its actions.
  - A list: one black Add people (Add a person, Import CSV) and a menu (Rename, Move to a folder, Delete list).
  - A segment: the menu. A ready-made view: the count. Everyone: Import and one black Add person.
- A list has two tabs: Overview and Ads audiences (`AudienceAds.tsx`): a card for Google Ads, Meta and LinkedIn, with each
  ad account the list goes to (sent, state, last sync, Unlink for owners), Send this list on a connected platform, or
  Connect (opens Ads). Linking uses the Ads page's dialog and `ad_audiences` (198).
- Overview: a segment's rules in words with Change with Tia (a sentence becomes rules through `/api/emails/rule`, then
  the segment editor opens to check and save) and Edit rules; a list's forms and Check list; Everyone's numbers.
- A bar: search, Tag is filters, Save as segment, Columns, and Export CSV (a list's own people since 215).
- Engagement and Tags hide while no one shown has any.
- Addresses: `audiences` (the table), `audiences/everyone`, `audiences/list/<id>`, `audiences/segment/<id>`,
  `audiences/ready/<key>`, `audiences/imports`, `audiences/blocked`.

## Fixes

- The numbers strip says nothing in place of "+0 in 30 days", "0 in 30 days" and "-100% on the 30 before".
- Export CSV drops its focus ring after a click.

## Database (`supabase/migrations/215_audience_folders.sql`)

- `audience_folders` (name unique in a workspace, up to 100), `lists.folder_id`, `segments.folder_id` (deleting a folder
  leaves what was in it outside any folder).
- `audience_folder_save`, `audience_folder_delete`, `audience_folder_move`, `audience_set_folder`: members.
- `audiences_overview(p_ws)`: Everyone's count, the folders, every list (people, ad platforms, updated) and saved
  segment (people, updated) in one call. Members only.
- `reader_export_rows`, `reader_export_start`, `reader_export_query` take `p_list`; `reader_exports.list_id` cascades
  on delete, so a list's export never widens to everyone.
- Tests: `tests/pg/audienceFolders.pg.ts`. Browser: `scripts/audiences-check.ts`.

## Running cost

Nothing new to run: the same server and database, no new jobs, no new paid service. Change with Tia and Segment with
Tia use the existing rule call (one short Claude call per sentence, already counted under the campaign filter).

| Stage | Servers | Paid services | Claude tokens | Total added |
| --- | --- | --- | --- | --- |
| Beta (50 teams) | $0 | $0 | $0 | $0 a month |
| Growth (500 teams) | $0 | $0 | $0 | $0 a month |
