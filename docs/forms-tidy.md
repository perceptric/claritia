# Forms, tidied (December 2026)

Status: the layout is replaced by `docs/forms-guided.md`; the sidebar order here stands.

Every Forms screen, shorter and laid out the same way. Nothing a form could do before was removed.

## What changed

- **Sidebar.** Campaigns, Forms, Emails, Identity, Social, Blog, then Audiences and Templates (`src/lib/nav.ts`).
- **Share** is a page of the form (`?tab=share`, `SharePage.tsx`; it was a dialog over it). The form's header stays, so
  Build and Results are one click away. One line holds the ways to share (Embed, Popup, Link, Landing page, HTML) and
  the link with Copy link. Below it, settings are on the left and the preview fills the right, in the same place on
  every way. Old `?share=1` links open it. A form that reads a site's own form keeps the older Share tab
  (`Share.tsx`).
- **Results.** The numbers are one line with their date range at its end. A number with nothing to say has no note, and
  Time to fill shows once there is one. Where people stop and Where fills come from show once they have data. The
  channel filter sits with the search. A form with no fills shows one line and Copy link.
- **Build.** The pages, the devices and Languages stay on one line; with many pages the page row scrolls and keeps the
  open page in view.
- **Sync.** Connected tools and Webhook on top with their state. Under a search, every other tool is one short line in
  its group.
- **Settings.** Two groups: The form (Access, Consent, Spam and security) and After a fill (Team alerts, Auto-reply,
  Tracking, Data).
- **Empty cells** show a faint dash (`NONE` in `Numbers.tsx`) in place of "None yet".

## Checks

`tests/nav.test.ts`, `tests/formsOverview.test.ts`, `scripts/forms-list-check.ts` (list, Results and Share in light and
dark) and `scripts/share-check.ts` (the older Share tab).

## Running cost

$0 a month added at Beta (50 teams) and at Growth (500 teams). No new services, queries or AI calls.
