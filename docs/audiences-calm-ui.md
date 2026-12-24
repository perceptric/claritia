# Audiences, calmer

How Audiences looks since December 2026. Laid out with Emil Kowalski's design skills (github.com/emilkowalski/skills) and `docs/brand.md`. What it does is in `docs/audiences-table-plan.md` and `docs/audiences-clean-plan.md`; where the look differs, this page wins.

## Rules

- **Say a thing once.** A list says "List" in one place, not an icon, a Static tag and a tab. New contacts are counted once. Import is one button, not also a row in New.
- **An empty cell is empty.** No dashes and no "None". A column shows only when someone shown has something in it: Ads on the table, Engagement and Tags on people.
- **Color is for what needs a look.** A status is a dot and a word, not a filled tag, so Bounced and Marked as spam stand out. Engagement is a word (Very active, Active, Sometimes), not stars.
- **Tools wait until they're needed.** A row's icon or avatar turns into its checkbox, and its … shows, when the row is pointed at or reached by keyboard. On touch the … is always there, and a tap on the picture picks the row.
- **Nothing moves by itself.** The bar for picked rows takes the toolbar's place at the same height, a header's sort arrow keeps its space, and the page's name is there while its people load.
- **Times** read "5d ago" for a week, then the date (`whenWords`).

## Layout

- **The table:** Name, Type, Contacts, Updated; headers sort it, and a second click turns the order around. Rows in a folder are set in under it. … in the header has Imports and Blocked addresses. A phone shows the name and the count.
- **Every audience's page has the same three parts:** its header with the count beside the name, one line of facts (`InfoBar`: Everyone's numbers, a list's forms and check, or a segment's rules), and one toolbar over the people.
- **A person's panel** is one list of facts, then their activity. A fact they don't have is left out.
- The Activity column (opens and forms) is off to start with, in the Columns menu: Engagement says the same in a word. Whoever picked their own columns keeps them.

## Motion

Pointing, picking and sorting happen many times a visit, so none of them animates. Only a folder's arrow turns (150ms), and not with reduced motion.

## Files

`AudiencesHome.tsx` (the table), `AudiencesView.tsx` (one audience), `AudienceRow.tsx` (the parts both share), `AudienceStats.tsx` (numbers, status), `PersonPanel.tsx`. `scripts/audiences-check.ts` checks them in a browser. No running cost: nothing new is called or stored.
