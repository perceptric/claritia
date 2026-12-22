# Diverse forms: no pictures, every template in one page and multi-page

**22 December 2026.** Status: plan, waiting for approval. Builds on `docs/form-templates.md` (840 templates, 18
styles). Replaces `docs/template-pictures-plan.md` and the picture parts of `docs/forms-media-plan.md`.

## Where we are

Measured on the catalog on `main`:

| | Today |
| --- | --- |
| Templates | 840: 481 on one page, 359 multi-page |
| Open with name, then email | 385 (46%) |
| Ask only with text boxes, choices, numbers and dates | 363 |
| Share at least half their questions with another template | 203 |
| Question types templates can use | 28 of the builder's 77 |
| Styles with the same boxed fields | 14 of 18; 8 share one font |
| Open on a photo | 168; 2 questions have picture cards |
| Can switch between one page and multi-page | 752, only after opening one, or from the Layout filter in Forms › Templates |
| One-page templates whose multi-page version has no page names | 393 (all of them) |
| Categories with no multi-page template | 4 (content download, feature request, evaluation, poll) |

Saved forms (5) and live versions (2): none has a photo, a picture card or an image block.

## Part 1. Pictures come out

- **Templates:** the welcome photos and picture cards go. Those templates open on their first question. `photos/`,
  `scripts/template-pictures.ts` and the photo card go with them.
- **Form Studio:** photos on the welcome screen, a page and the thank-you, the Image block and Picture choice go.
- **Tia:** she never adds a picture to a form, and says so in one line when asked.
- **Website:** the template cards and pages lose their photos, then the 1,549 files in `assets/form-photos` (87 MB)
  are deleted, after every page that shows one (the integration pages do too) is rebuilt.
- **Stays:** the brand's logo, visitors sending in a photo or file, the Video block, the picture a shared link shows in
  chats, and the photo library emails use.
- Saved forms are counted again right before this ships. One that has a picture by then is brought to the owner first.

## Part 2. One page or Multi-page while browsing

- A switch over the grid, **One page | Multi-page**, on the Studio's Start from a template, Forms › Templates and the
  website's galleries. It redraws every card: the whole form on one page, or its first page with a progress bar, the
  page's name and the page count. Opening a card keeps the pick, and Use template makes that version.
- **Every template has both versions.** The 393 without page names get real ones ("Your rooms", "Your price") and
  page breaks picked by hand. The 88 with 3 questions or fewer get a multi-page version that asks one question a page.
- The switch replaces the Layout menu in Forms › Templates and the row of Multi-page names there. The pick is kept on
  this computer and in the address (`?pages=multi`).
- All cards are the same height, so the grid lines up.

## Part 3. Twelve kinds of form

A template gets a `kind`, which sets how it's laid out. A Kind menu joins Category on the picker.

| Kind | What it is | Parts |
| --- | --- | --- |
| Classic | Labels and fields, one or two columns, contact details beside | In the builder; the side column is new |
| Order form | Items with amounts and a running total | In the builder (product picker) |
| Calculator | Questions with the price beside them, live | The math is there; the side price is new |
| Fill in the sentence | "Hi, I'm ___ from ___" | New |
| Big tap answers | One large button per answer | In the builder; the large look is new |
| Ratings | Stars, smileys and thumbs in rows | In the builder |
| Table | Rows people add: costs, guests, stock | In the builder (table, repeating group) |
| Time grid | Tap the times you're free | In the builder (availability grid) |
| Checklist | Pass, Fail or Doesn't apply on each line | The grid is there; the look is new |
| Read and sign | The words of an agreement, then a signature | In the builder |
| Quiz | Points and a result | In the builder |
| Sliders and ranking | Sliders, drag to order, points to spread | In the builder |

The template format learns the types it's missing (product picker, table, repeating group, availability grid, smileys,
thumbs, slider, range, points to spread, amount picker). The new looks work in all 18 styles, on phones, with a
keyboard and with a screen reader.

**The styles** get further apart without anything behind the form: more line and filled fields, larger type in some,
and fewer that share a font.

## Part 4. The templates: 840 to 1,000

- **203 near-copies are rewritten** as a different kind of form for the same job. Each keeps its name and web address,
  so links and search results still work. Forms already made from one don't change.
- **160 new ones** fill the thin spots: the 4 categories with no multi-page form, the industries with 10 or fewer, and
  everyday jobs we don't cover (game nights, clubs, school trips, creators, shared houses).
- **Contact details move to the end** where the job allows it, so a form opens on something easy to answer.

**Rules the tests hold** (`tests/formGallery.test.ts`):
- At most 15% of templates open with name, then email (46% today).
- No two templates share more than 40% of their questions.
- Every category has at least 4 kinds, and every kind has at least 40 templates.
- Any 12 cards in a row show at least 6 kinds.
- Both versions of every template pass the form check, ask the same questions and name every page.

## Order of work

Each step ships alone, tested, on its own branch.

1. Pictures come out of the app, then the website.
2. The One page | Multi-page switch, with the page names and breaks.
3. The kinds and their looks, in the format, the Studio and the website.
4. The rewrites and new templates, in batches by category.

## Checks

The unit tests, every template at 390, 768 and 1100 wide in both versions (`scripts/studio-templates-check.ts`), the
Studio, embed, guard and form page checks, and each new kind filled in and sent in a browser with its answers read
back in Results.

## Running cost

Templates are files in the app and on the website, and switching versions is done by code, so no Claude tokens are used.

| | Added a month |
| --- | --- |
| Beta (50 teams) | $0 |
| Growth (500 teams) | $0 |
