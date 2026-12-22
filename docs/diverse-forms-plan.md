# Diverse forms: no pictures, every template in one page and multi-page

**22 December 2026.** Status: approved. Steps 1 (pictures out), 2 (the One page |
Multi-page switch) and 3 (the kinds and the 36 styles) are built. The Studio's Edit and
Preview draw every question with the live form's own code (`ClaritiaForm.still`), so a
table or an order looks and adds up there as it will live. Step 4 (the templates) is
built: 1,000 templates, and the rules in Part 4 are tests. Builds on
`docs/form-templates.md`. Replaces
`docs/template-pictures-plan.md` and the picture parts of `docs/forms-media-plan.md`.

## Where we are

Measured on the catalog before this plan:

| | Before |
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
- **How it holds:** the page cleaner and the form check drop any picture (a photo, an image block, a split screen), and
  picture cards become a plain list with the same answers, so an import, an old copy or Tia can't bring one back.
  Emails keep their own photo files (`assets/email-photos`).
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

## Part 3b. 36 styles (18 today)

**Where the ideas come from:** [chrislemke/website_designs](https://github.com/chrislemke/website_designs), 314 named
aesthetics (Art Deco, Bauhaus, Japandi and the rest), each with a written guide (type, colors, shapes, rules) and an
example page. MIT license, so it can be used commercially with its license text kept. We read the guides and write our
own styles: most examples lean on colored or patterned backgrounds, and only 39 of the 314 have form fields.

- **18 new:** Art Deco, Bauhaus, Swiss, Magazine, Neubrutalist, Japandi, 70s, Risograph, De Stijl, Soft pastel,
  Command line, Hand drawn, Mid-century, Art Nouveau, Memphis, Botanical, Old print and Wes Anderson style color
  (named "Matinee").
- **The 18 of today are redrawn** so no two look alike. They keep their names, and forms already made keep the look
  they were saved with.
- **A style is more than colors.** Today it sets the font, colors, corners and one of three field looks. It will also set:
  the heading (size, case, a highlight or a rule), the field (box, line, rings, cells, a prompt), the choices (chips,
  shapes, boxes to tick, filled blocks), the button's shape, and where labels sit (above, beside, numbered).
- **The rules that stay:** plain white behind the form, no pictures, dark words that pass WCAG AA contrast, a focus
  ring people can see, 44px targets on phones, and every style works with all 12 kinds.
- **Fonts:** each form loads only its own one or two, from Google Fonts as today.

**Looked at and left out:** uiverse-io/galaxy (3,800 small pieces, MIT, uneven, mostly dark sign-in boxes; good for
a switch or a checkbox idea), tweakcn (42 color sets, Apache 2.0, colors and fonts only), daisyUI (35 color themes,
MIT), awesome-design-md (looks copied from known companies' sites, which we don't want on customers' forms) and
claude-design-styles (53 styles, no license file, so nothing is taken from it).

## Part 4. The templates: 840 to 1,000

- **203 near-copies are rewritten** as a different kind of form for the same job. Each keeps its name and web address,
  so links and search results still work. Forms already made from one don't change.
- **160 new ones** fill the thin spots: the 4 categories with no multi-page form, the industries with 10 or fewer, and
  everyday jobs we don't cover (game nights, clubs, school trips, creators, shared houses).
- **Contact details move to the end** where the job allows it, so a form opens on something easy to answer.

**Built.** All 203 near-copies are gone: 161 templates became another kind of form, 38 calculators got their own
wording, sliders and shorter contact details, and the few they had copied stayed as they were. 122 more ask for contact
details last, so 8% of templates open with a name, then an email. The 160 new ones went to orders, agreements, time
grids, tables, checklists, ratings, sliders and sentences, and to architecture, farming, government, coaching,
security, accounting, legal and everyday life. The browse order now spreads each kind evenly, so any 12 cards show at
least 6.

| Kind | Before step 4 | Now |
| --- | --- | --- |
| Classic | 447 | 312 |
| Calculator | 158 | 156 |
| Big tap answers | 57 | 79 |
| Quiz | 46 | 52 |
| Ratings | 21 | 50 |
| Read and sign | 20 | 46 |
| Table | 19 | 49 |
| Fill in the sentence | 18 | 50 |
| Time grid | 15 | 49 |
| Checklist | 15 | 54 |
| Order form | 13 | 48 |
| Sliders and ranking | 11 | 55 |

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
3. The kinds and the 36 styles, in the format, the Studio and the website.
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
