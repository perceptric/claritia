# Forms, guided (December 2026)

The Forms section for someone who has never made a form. Every screen says what it's for, every choice says when to
pick it, and each screen has one job. Nothing a form could do before was removed. This replaces the layout in
`docs/forms-tidy.md`.

## The frame

- **One header** (`FormHeader.tsx`): Forms, the form's name and its state on the left with four tabs, Build, Logic,
  Results and Settings; the actions on the right, with ⋯ last. Sync is a part of Settings. A form that reads a site's
  own form keeps Sync as a tab.
- **⋯** holds Rename, Duplicate, Form check, Show explanations and the rest, each with an icon.
- **Publish** opens a short list of what will change for visitors (`changes.ts`), with the button that publishes.
- **Focus ring** shows for the keyboard only (`pointer.ts`, `focus-visible` in `globals.css`). Browsers show it on a
  clicked tab after any key, even Shift, which looked like a black box around the tab.
- **Explanations** (`tips.tsx`, `tipsStore.ts`) are the gray lines under titles and rows. They're on by default, and
  Show explanations in ⋯ turns them off on that device.

## Build

- Two parts: the form in the middle and one panel on the right (Questions or Look). It had four.
- **Get your form ready** lists five steps with a way to each, and can be closed.
- Picking a question opens it in the panel, with a way back to the list. Its tools sit beside it on the form.
- **Add a question** opens on the common types in five groups, each with a line on what it's for (`questionHelp.ts`).
  Show all lists every type, and a search finds them by other words too.
- **Tia** sits under the form, with two ideas that fit it.

## Logic

- The map on the left shows each page and who goes where. Rules on the right read as sentences.
- **Try it** lights the path for one answer.
- Three ready starts: Skip a page, Finish early (straight to the Thank-you page), and Ask only some people a question.

## Results

- One sentence first: "11 of the 42 people who opened your form sent it".
- **Where people leave** lists each page with who went on and who left, names the page that loses the most once people
  have started, and opens that page in Build.
- **Where answers come from**: a press filters the answers to one source.
- Sent, Left partway and Spam share one table. Before the first answer, the screen shows three ways to get one.

## Settings

One page in seven parts, with a row to jump between them: Open and close, After someone sends, Your tools, Keep junk
out, Permission to email, Ads and Your answers (`Setup.tsx`). Tools open in place, with their steps (`Sync.tsx`).

## Share

Picked by where people will see it (`SharePage.tsx`): Send a link, Put it in a page on your website, Open it as a
popup, Print a QR code. Each has numbered steps with the code inside the step that pastes it. More ways holds Email it
from here, Landing page, and HTML and CSS.

## Words

A question's example text (was placeholder), skip rules (was jumps), Thank-you page (was ending), Left partway (was
Left early), answers (was fills, on these screens).

## Fixed on the way

- In Preview, the fix-up of a form's colors redrew the form and emptied what someone was typing. It now changes the
  styles only.
- Undo of an added question that was picked no longer breaks the panel.
- Start over came back hidden after a look at a template.
- In dark mode, a form with no background of its own shows on white, as visitors see it.

## Checks

`tests/formsGuided.test.ts`, `tests/formsOverview.test.ts`; `scripts/studio-check.ts` (Build and Logic),
`scripts/formpage-check.ts` (the frame, Results, Settings, Share), `scripts/share-check.ts` and
`scripts/forms-list-check.ts` (the whole app, light and dark, at 1440 and 1024px).

## Running cost

$0 a month added at Beta (50 teams) and at Growth (500 teams). No new services, tables, jobs or AI calls.
