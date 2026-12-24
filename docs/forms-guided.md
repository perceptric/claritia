# Forms, guided (December 2026)

The Forms section for someone who has never made a form. Each screen has one job, and names do the explaining: no lines
of help under them. This replaces the layout in `docs/forms-tidy.md`. The first version put a gray line under every
choice and packed Settings and Results (Submissions today) into long pages; the owner asked for separate screens, one funnel, emails in
Workflows, and far fewer words.

## The frame

- **One header** (`FormHeader.tsx`): Forms, the form's name and its state on the left with five tabs in the order the work
  goes, Build, Logic, Share, Submissions and Settings; the actions on the right, with ⋯ last. A form that reads a site's
  own form keeps Sync as a tab.
- **⋯** holds Rename, Make a copy, Check the form and the rest, each an icon and a name.
- **Publish** opens a short list of what will change for visitors (`changes.ts`), with the button that publishes. A live
  form with nothing to publish has no black button: Share is the next tab.
- **Focus ring** shows for the keyboard only (`pointer.ts`, `focus-visible` in `globals.css`). Browsers show it on a
  clicked tab after any key, even Shift, which looked like a black box around the tab.

## The list

Form, Status, Answers, Workflow and Changed (`FormHome.tsx`). Workflow says whether the form's workflow is on and how many
emails it has (`form_flows`, 234), and opens it.

## Build

- Two parts: the form in the middle and one panel on the right (Questions or Look).
- A new form's panel has a small card, This form has its own workflow, which opens it. It can be closed.
- **Get your form ready** lists five steps with a way to each, and can be closed.
- Picking a question opens it in the panel: Question, Field type, Required and its choices. **More options** holds
  the rest: help text, Show only if, the column's name in Submissions, the contact field and limits.
- **Add a question** opens on the common types in five groups, by name. Show all lists every type, and a search finds them
  by other words too (`questionHelp.ts`).
- **Tia** sits under the form, with two ideas that fit it.

## Logic

- The map on the left shows each page and who goes where. Rules on the right read as sentences.
- **Try it** lights the path for one answer, and follows a rule moved to another question.
- **Add a rule**: Skip a page, End the form early (straight to the Thank-you page) and Hide a question. What one still
  needs is said under it.

## Share

Picked by where people will see it (`SharePage.tsx`): Share link, Website embed, Popup, QR code. Each has short numbered
steps with the code inside the step that pastes it. More options holds Send by email, Landing page, and HTML and CSS.

## Submissions

- One funnel (`Funnel` in `Chart.tsx`, `ResultsTop.tsx`): Viewed, each page by its name, Submitted. No other numbers.
- Under it, Submissions and Spam in one table with a search. Before the first answer, the screen shows three ways to get one.

## Settings

Six screens, one open at a time, each with its own address (`Setup.tsx`): Availability, Integrations, Spam protection,
Consent, Ads and Data. **Emails** beside them opens the form's workflow. Tools open in place, with their steps (`Sync.tsx`).

## Every form has its own workflow

Made with the form and named after it (`supabase/migrations/234_form_workflows.sql`). It holds every email the form
sends: a thank-you to the person and an alert to the team, ready to edit, and more steps can follow. See
`docs/workflows.md`, A form's own workflow. Publishing the form turns it on. The builder has no email settings of its own;
the Thank-you page's panel links to the workflow.

## Words

Standard product terms, as in `docs/brand.md`, Product language. A name says what a thing is; a line is added only where a
wrong guess would cost something.

## Fixed on the way

- In Preview, the fix-up of a form's colors redrew the form and emptied what someone was typing. It now changes the
  styles only.
- Undo of an added question that was picked no longer breaks the panel.
- Start over came back hidden after a look at a template.
- In dark mode, a form with no background of its own shows on white, as visitors see it.

## Checks

`tests/formsGuided.test.ts`, `tests/formsOverview.test.ts`, `tests/formNotify.test.ts`, `tests/pg/formWorkflows.pg.ts`;
`scripts/studio-check.ts` (Build and Logic), `scripts/formpage-check.ts` (the frame, Share, Submissions, Settings),
`scripts/share-check.ts` and `scripts/forms-list-check.ts` (the whole app, light and dark, at 1440 and 1024px).

## Running cost

No new services or AI calls. New forms start with both emails on, so the added cost is at most those emails, at about
$0.10 per 1,000 on SES (check) and a guess of 300 answers a team a month with two emails each.

| Stage | Added per month |
|---|---|
| Beta (50 teams) | up to $3 (30,000 emails) |
| Growth (500 teams) | up to $30 (300,000 emails) |

## The ways to make a form (December 24, 2026)

The first screen's four cards and New form's menu offer the same four, always in this order (`WAYS` in
`src/components/app/forms/FormHome.tsx`):

1. **Design from your own AI**: a pop-up (`OwnAi.tsx`) with the MCP address to copy and each assistant's steps
   (`views/Assistants.tsx`, shared with Apps). The address is `/api/mcp/workspace`, which always asks for sign-in, so the
   form lands in the person's own workspace (`docs/mcp.md`).
2. **Create with Tia**, with Tia's face.
3. **Import your existing forms**: Typeform, Tally, Google Forms, or pasted questions.
4. **Choose a template**.

**Design from your own AI is on every Forms page:** Templates (beside Create with Tia), a template's page, a starter
kit, Form Studio's templates and the ideas over Tia's box, and first in a form's more menu, which is there on Build,
Logic, Share, Submissions and Settings.

**A form open in the Studio stays in step with the assistant** (`src/lib/forms/studioCopy.ts`). The Studio keeps its own
copy of a form (`form_chats`), so the MCP server reads that copy and writes both. An open Studio takes the change when its
window comes back into view, Undo brings back what was there, and a save from a Studio that's behind is refused (409) and
shows the newer page instead of writing over it. Tests: `tests/ownAiForm.test.ts`, `scripts/studio-check.ts`.

Start blank left this screen; it's still in Form Studio, beside the templates. The list's header has New form alone:
Import and Templates are in its menu. Tests: `scripts/forms-home-check.ts`, `tests/mcpSignIn.test.ts`.

Running cost: $0 at Beta (50 teams) and $0 at Growth (500 teams). Designing from someone's own AI runs on their account
and uses no Claude tokens of ours.
