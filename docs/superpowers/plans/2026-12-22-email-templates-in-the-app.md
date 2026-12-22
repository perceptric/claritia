# Email Templates in the App: build plan, part 2 of 3

**Goal:** Start an email from the 112 templates, in the business's own brand and words.

**Spec:** `docs/email-templates-plan.md`, "In the app". New one-time emails start in Workflows, so the picker lives there.

## Where it shows

- **New workflow, Send once:** three templates for the business's industry, See all, and Start blank. The old Templates button is now Workflow templates.
- **An email step in a workflow:** a Templates button beside Rewrite with Tia.
- **New email on the canvas:** the same three and See all, under the prompt.
- **`/emails/templates` and `/emails/templates/<template>`** open the gallery over Workflows, for the website's links.

## How it works

| File | What it does |
|---|---|
| `src/lib/design/email/gallery/filter.ts` | Search, the two menus with counts, and the three to suggest |
| `src/lib/design/email/gallery/words.ts` | The slots Tia fills, and the checks on her words |
| `src/lib/design/email/gallery/rewrite.ts` | One call to Tia, and one more when something doesn't fit |
| `src/app/api/email/template/route.ts` | Use template: answers with the email, saves nothing |
| `src/components/app/emails/templates/` | The cards, the gallery and the preview |

- **Nothing made up goes out.** A number, day or sample name the person or their brand didn't give becomes a blank like `[date]`. Quotes and signatures are always blanks unless the person gave them.
- **A blank stops the email.** One-time sends already checked for this. Publishing a workflow now does too, and it also stops on a text link with no address.
- **If Tia can't write it,** no draft is made. The person can try again or use the sample words, with the people in them blanked.
- **The industry** is now read as one of the gallery's 38 (`sector` in the brand's profile). Brands read earlier use their broad group until they're read again.

## Checks

- `tests/emailGalleryUse.test.ts` and `tests/nav.test.ts`
- `node --conditions=react-server scripts/email-templates-check.ts` in a real browser (`SHOTS=<dir>` saves pictures)

## Running cost

| Added each month | Beta (50 teams) | Growth (500 teams) |
|---|---|---|
| Tia rewriting a template, about $0.10 each (check), 5 per team | $25 | $250 |

A person pays 1 AI credit each time. The same ask again is free.

## Still to do

- Try Tia's real writing on a handful of templates, and check the cost above against it.
- Tia suggesting a template in chat when one fits.
- The website's photo branch goes live before this does, or the template photos won't load.
