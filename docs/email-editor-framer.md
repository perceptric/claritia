# The email editor, as detailed as Framer

Built in December 2026 on the email canvas (`docs/email-canvas-b1.md` to `b5.md`), which it keeps: the frames, picking,
typing in place, drag between emails, one undo history, Tia, versions, comments and live editing work as those docs
say. This one covers what changed around them.

## 1. The workspace

- **The whole window.** The app's sidebar steps aside while an editor is open (`src/components/app/fullWindow.ts`).
- **One top bar** (`canvas/TopBar.tsx`): Back, the name (a click renames it), undo and redo, Select, Hand and zoom
  (put there by `canvas/Surface.tsx` through `bar`; the workflow canvas has no `bar`, so its tools still float),
  Desktop, Both or Phone, light or dark, See as (a mail app), who's here, search, then the picked email's Check,
  Comment, More and Test, and one black button: Send, Done, Send test or Back to workflow. The bar over the email is
  gone; only several picked emails have one.
- **Left:** Layers (the emails when there are several, then every part of the picked one), Insert and Tia. **Right:**
  settings. Under 1,024 px both are sheets from the bottom.
- **Desktop beside phone** (`canvas/boards.ts`). Each email has two boards with the same HTML at 600 and 390 px, so the
  phone styles are the real ones. A click on a board makes it the side being edited: picks, drags, typing and styles go
  there, and styles set on the phone board are kept for phones. The other board follows as you type. One email opens
  this way, at a size you can read; a group opens on Desktop, all in view. The choice is remembered on this computer.
- **The foot** shows where the part sits (Email, Section, Column, block); each step picks it.

## 2. Settings

`canvas/Inspector.tsx`, `email/StyleControls.tsx`, `email/StyleSections.tsx`.

- Values show what's really there, faded when they come from the brand. Drag a number's label to change it (Shift
  tens, Alt tenths).
- Spacing is a box to click and drag, one side, both or all. Colors have shades, hue, see-through, hex, the brand's
  colors and the ones in this email. Fills can be gradients of up to four colors, with the plain color Outlook gets.
  Shadows have presets and up to two layers.
- Text styles are named looks saved on the brand (`src/lib/design/email/styleClip.ts`).
- A dot marks what some mail apps ignore, and says which and what people see instead. See as shows the whole email as
  one of them.

## 3. On the canvas

- Bars drag padding and margin; Alt does both sides, Shift + Alt all four, Shift steps of 8.
- The lines between columns trade width between the two beside them, in steps of 5% (Alt 1%).
- Holding Alt shows the distance to the part under the pointer (`src/lib/canvas/measure.ts`).
- Shift + click picks several parts of an email (Shift or ⌘ in Layers); settings, move, duplicate, delete and the
  layer drag then work on all of them (`src/lib/design/email/many.ts`). With no part picked, Shift + click picks emails.
- A whole drag is one step to undo.

## 4. Speed

- ⌘K (`canvas/editorCommands.tsx`) finds blocks, ready-made sections, parts, emails, views and actions.
- ⌥⌘C and ⌥⌘V copy and paste styles between parts, in any email.
- Insert shows every block and 29 ready-made sections as they'd look in this brand (`src/lib/design/email/sections.ts`).

## 5. Where it opens

A group, Ungrouped, a workflow's emails (`wf:<id>`), a transactional email (`tx:<id>`) and a campaign's Design tab
(`em:<id>`: one email, with Done back to the campaign). The campaign page and the editor save as they close and wait for
each other before they read (`src/lib/emails/leaving.ts`), so neither opens on an older copy.

## 6. Running cost

It all runs in the browser on what's already stored. No migration, no new service, and no new Claude calls.

| | Beta (50 teams) | Growth (500 teams) |
| --- | --- | --- |
| **Added a month** | **$0** | **$0** |

## 7. Checks

`tests/emailEditorTools.test.ts` (colors, gradients, shadows, distances, copied styles, several parts, sections),
`scripts/email-canvas-check.ts` (the whole editor in a browser; names after it run just those parts, such as `editor`)
and `scripts/campaign-page-check.ts` (Design and Overview over one draft).
