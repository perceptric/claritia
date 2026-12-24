# Forms, redesigned: the plan

> Share is a page of the form now, and Results, Sync, Settings and the Build bar were tidied: `docs/forms-tidy.md`. The screens today: `docs/forms-guided.md`.

Built from the demo boards on the design canvas (pages "Forms, improved" and "Form editor, improved"). Two parts that
touch different files, built side by side.

## Part A. The list, the first screen, Results and Share

Files: `src/components/app/forms/FormHome.tsx`, `FormsView.tsx`, `Submissions.tsx`, `Share.tsx`, a new migration
`214_forms_overview.sql` with pg tests, and `scripts/forms-list-check.ts`.

1. **Forms list.** A strip of four numbers for the range in view (Views, Fills, Rate, Meetings booked), each against
   the range before ("+12% on the 30 before"). Tabs All, Live, Paused, Drafts with counts; search; a range Select
   (7, 30, 90 days). Columns: Form, Status, Lives on, 30 days (a small line of fills per day, gray when falling),
   Views, Fills, Rate, Books, Changed, and per row Share and ⋯. Templates sits beside New form. "Lives on" is where
   the form was last filled: the page of its latest fills (host and path, full text on hover), "Link" when that is the
   form's own link, the landing page's name when a landing page holds it, "Not live" for drafts.
   Data: `forms_overview(p_ws uuid, p_days int)` returns the strip (this range and the one before) and per form its
   views, starts, fills, booked, fills per day and lives-on, from `form_daily`, fills and bookings. One call.
2. **First screen** (no forms yet): the Forms drawing, "Make your first form", and four ways: Describe it to Tia, Pick
   a template, Bring a form over (paste a link; Typeform, Tally, Google Forms logos), Start blank.
3. **Results tab.** Numbers on top: Views, Started, Fills, Booked, Time to fill (median). Then two cards: "Where people
   stop" (each page of the form with how many reached it as a black bar, the drop from the page before, red when over
   half, and Ask Tia why, which opens Tia's chat with the numbers) and "Where fills come from" (channel, fills, share).
   Then the fills table as today (Leads, Left early, Spam, search, panel). Data: `form_results_summary(p_form, p_days)`
   from `form_daily`, `form_field_sessions` (step reached, time) and fills.
4. **Share dialog.** The link with Copy link on top; tabs Link, Embed, Popup, Landing page; for Embed the code with a
   builder Select (Webflow, Framer, WordPress, Wix, Squarespace, Shopify, HTML), switches for Fit the page width and
   Clear background, a Height Select, and a small preview with desktop and phone; "Live on" lists the pages it was
   filled on lately. Copy code is the one black button. Landing page lists the pages that hold the form and New page.

**As built** (214, `scripts/forms-list-check.ts`). Changes from the plan:
- A third function, `form_share_places(p_form)`, gives the Share dialog its landing pages and its Live on list (the top
  five pages of the last 90 days). All three check membership and read one form or one workspace.
- Every number is about fills, so "Where fills come from" counts fills by channel (Link, Embed, Popup, Email…), not
  views: views aren't stored by channel.
- Results' numbers and cards follow the fills table's range (Any time counts the last 12 months).
- Share opens as a dialog for Studio forms: from the header's Share, or from a row's Share (`?share=1`, over Results);
  captured forms keep their Share tab. Beside the four tabs, the dialog keeps what the Share tab had: Link also holds
  the link in an email, and a fifth tab, Code, holds the form's own HTML and CSS. Wix joins the builders, and Clear
  background is a new `clear` attribute on the form element (`src/lib/forms/element.ts`), in the page or full page
  only.
- A Studio form's pages are named from its page (each step's heading, else its first question), since its saved body
  holds one step; more fills than reached the last page is no drop.
- Start blank makes a one-question form (Email) and opens it; Bring a form over also stays as an icon button beside
  Templates and New form.
- Landing page › New page makes a draft page holding the form (hero and form block) and opens it. "Send the steps to
  a teammate" is an email link with the steps.
- Ask Tia why opens Tia's chat with the question filled in (`ASK_TIA_EVENT` with `detail.text`), not sent.

## Part B. The editor (Form Studio)

Files: `src/components/app/forms/studio/studio.ts`, `Studio.tsx`, `FormHeader.tsx`, `src/lib/studio/*` as needed,
and `scripts/studio-check.ts` kept passing.

1. **One header.** Forms › name, tabs Build, Logic, Results, Sync, Settings, then Saved, Undo, Redo, Preview, Share,
   Publish (the one black button).
2. **Pages column.** Headed Pages with +. Pages carry their names (a new page is named after its first question, and
   can be renamed). The page in view opens to its questions, each with its type's icon and a red star when required,
   and Add question. On submission sits at the bottom with its rule count.
3. **Above the form.** The pages as steps (done ones ticked, the one in view black, Thank you last), then the devices
   (desktop, phone) and Languages as an icon.
4. **On the form.** A + on the line between questions opens Add a question there. The picked question's bar has
   words: its type (a menu to change it), Move, Copy, Delete, Ask Tia.
5. **Add a question.** One menu: search (and "/" on the form), Describe it (Tia writes the question and its choices),
   then groups as tiles with icons (Contact, Choice, Text and numbers, Dates and meetings, More), arrow keys and Enter.
   All 78 types stay reachable by search.
6. **Panel.** Two tabs, Question and Design, and Chat at the right. Question shows the question's words, Type and
   Required, then its choices (grips, Paste a list, Add choice); Saves to, Show only if, Books a meeting and More
   settings are rows that show their value and open in place.
7. **Design tab.** Look as small pictures (Your brand first, five styles, All 18 opens the gallery), Layout as three
   pictures (All at once, One at a time, Picture side), Button and accent as swatches, Font, Corners (Square, Soft,
   Round), Progress bar and Logo switches, Background and Custom CSS folded.
8. **Logic as a map.** Pages as cards with their rules inside ("Team size 11+ → Book a time", "Otherwise → Thank
   you"), wires to the next page and to the meetings the booking page picks, "No path leads here" on a page or meeting
   nothing reaches. The rule panel reads as a sentence (If [question] is [answers] go to [page]; Otherwise go to), and
   Test it shows where a sample answer ends up.
9. **Tia's changes.** After Tia changes the form, the questions it added are marked New (green ring) and the ones it
   changed are marked Changed, with a bar "Tia changed N questions" and Undo and Keep. Keep (or any edit) clears the
   marks; Undo puts the form back as one step. The chat lists the changes.

**As built (Dec 16).** All nine, in `studio.ts`, `FormHeader.tsx` and one button in `FormsView.tsx` (Preview in
words); see `docs/studio-v2-plan.md` Part 17. The editor has 79 question types, not 78, all in the menu's search and
under All 79. Describe it sends the words to Tia's bar rather than writing the question in the menu. The rule panel
saves the same skip lines as the old editor.

## Running cost

$0 a month added at Beta (50 teams) and at Growth (500 teams). No new services. Describe it uses the Tia call the
bar already makes (about one short call per question added; at most a few dollars a month at Growth, Sonnet price
"check"). The two new database functions read tables that exist.
