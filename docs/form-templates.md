# Form templates and styles

A gallery of 1,542 ready forms for 38 industries, each one of twelve kinds of form in one of 108 styles, with menus to find them, starter kits, and
templates that come wired with their meeting and follow-up. It lives on the website (tryclaritia.com/templates,
`perceptric/claritia-site`) and in the app (Templates › Forms). The plan behind it is
`docs/form-templates-plan.md`.

## The catalog

- Templates are data in `src/lib/forms/gallery/templates`, written with the short builders in `build.ts`. The first
  150 are in the industry files (`general.ts`, `saas.ts` and the rest); wave 1 (274 more) is in the `wave1-*.ts` files
  by kind: booking, events, feedback, home services, leads, consent and legal, money, operations, quizzes and
  applications.
- Wave 4 (100 more) is calculators, in `wave4-calc-home.ts` (45 for the home: remodels, home systems, upkeep) and
  `wave4-calc-more.ts` (55 for auto, events, business services, people and care, real estate, money and retail), built
  with `calcForm` in `calcKit.ts`. Each is two pages: the questions that set the price, with the price worked out live,
  then where to send it; most end on a booking to confirm the exact price. Prices are ballpark US numbers a business
  tunes to its own. No pictures. Loans and refinancing use `pow` in the formula. `tests/formCalculators.test.ts` runs
  every one with real answers and checks the loan math against a bank's.
- Wave 5 (160 more) fills the kinds and industries that had the fewest, in `wave5-everyday.ts` (homes, friends, clubs,
  schools, faith groups), `wave5-trades.ts` (farms, architects, solar, makers, movers, shops, security) and
  `wave5-office.ts` (money, law, insurance, city halls, coaches, creators, software teams), built with `fresh`. The
  same step rewrote 161 older templates as other kinds of form, gave 38 calculators their own wording and sliders, and
  moved contact details to the end of 122 more. Each kept its name and web address.
- Wave 6 (444 more) is one form for each very specific job, twelve for each industry besides Any business
  (`docs/specific-forms.md`), in `wave6-*.ts` by group of industries. `jobKit.ts` keeps them short: `*` at the end of a
  label means required and `~` half width, `pick` gives each choice its points, `order` is a list of items with its
  total, and three or more parts come in pages. Each is marked `job`, which picks its style.
- Wave 7 (98 more) is for B2B teams: software, agencies, consulting and IT (`docs/b2b-forms.md`), in `wave7-*.ts`, with
  a style named on each (`theme`) and a button for the team's own calendar.
- `parts` names a template's pages beside their questions: `parts: [["Your order", products(…)], ["Your details",
  fullName()]]`. It comes on one page unless `comes: "multi"`, and its other version uses the same names.
- **What the catalog holds to** (`tests/formGallery.test.ts`): every kind has at least 40 templates and every category
  at least 4 kinds; no two templates share more than 40% of their questions; at most 15% open with a name, then an
  email (8% do); any 12 cards in a row show at least 6 kinds. So ask what the form is about first and contact details
  last, unless the person is the point of the form (a patient, an applicant, a camper).
- A form offers news by email only when it asks for an email, and never when it's for friends and family (`asksNews` in
  `convert.ts`). An order's total adds up from the first item, before the delivery is picked.
- **A patient's form** (`phi`) needs the last name, never offers news by email, and comes in a calm style (`CLINIC` in
  `themes.ts`). Build one from `medications()`, `allergies()`, `insurance()`, `signing()` and `photo()` in
  `templates/build.ts` (`docs/healthcare-forms-plan.md`). `when("Date of birth", "under", 18)` shows a question by age,
  every "Date of birth" is typed, and a "None of these" answer clears the others. `tests/healthFields.test.ts` holds
  them to it.
- **The browse order** (`mixTemplates` in `filter.ts`) spreads each kind evenly from the first card to the last, and
  keeps the same group, industry and style apart. "Newest" does the same among templates added on the same day.
- Every template has 1 to 3 categories and teams, set by hand: in `tpl()` (`cats`, `teams`, `subs`) or, for the first
  150, in `tags.ts`.
- New templates are checked before they join: `node scripts/check-templates.ts <file> <EXPORT>` runs the form check in
  several styles, the menus, the lead email rule, quiz bands, payments and repeated question lists.
- Question kinds include calculations and payments: a `calc` field works out a price from the answers (choices carry
  prices as points) and a `payment` field charges a calc or a fixed amount through the form's Stripe step. Newer ones are
  `products` (items with a price and how many), `amount` (amounts to pick, or one's own), `table`, `rows` (rows people
  add), `times` (a grid of days and times), `smileys`, `thumbs`, `slider`, `range`, `points` (100 to spread) and `terms`
  (an agreement's numbered clauses).

## Twelve kinds of form

A template is one of twelve kinds, which sets how it's laid out. The list and the rule are in
`src/lib/forms/gallery/kinds.ts`: a template says its `kind`, or `kindOf` reads it from what it asks.

| Kind | How it's laid out |
| --- | --- |
| Classic | Labels and fields. On one page with enough to ask, who's asking sits beside the questions |
| Order form | Items with a minus and a plus, and the total beside them |
| Calculator | The price beside the questions, worked out as they're answered |
| Fill in the sentence | Questions typed into a sentence: the schema's `say` lines name each one, "I'm {name} from {company}" |
| Big tap answers | One large button per answer |
| Ratings | Stars, smileys, thumbs and short scales, each on its question's line |
| Table | Rows and columns to type in, or rows people add |
| Time grid | Days down the side and times across, tapped |
| Checklist | Pass, Fail or Doesn't apply on each line |
| Read and sign | The agreement's clauses in a box, then the signature |
| Quiz | Numbered questions with lettered answers, then a score |
| Sliders and ranking | Sliders, a range, an order to drag and points to spread |

- **The layouts** are in `src/lib/studio/kinds.ts`, drawn with the style's own variables, so each works in all 78. They go
  into the page a template becomes (`formToPage(form, shape)` in `src/lib/studio/fromForm.ts`), with the kind as a class
  on the form's card (`k-quiz`). They stay when the form gets another style, and Tia and the Studio edit them like any page.
- **The price** follows people through every page of an order or a calculator. On a phone, and where the form has less
  than 760px, it's a bar over the questions that stays in view.
- **The cards** draw the kind too: items, a price worked out from the answers on the card, a sentence with its gaps.
- **On the website** the same rules come with the export (`siteLook.ts`), and `assets/forms.js` runs the new questions.

## Styles

108 styles (18 of them drawn from trades' own paper, `docs/trade-styles.md`, and 54 made for B2B forms, `docs/b2b-forms.md`, listed together as B2B styles in the menus), each a design of its own: Art Deco rules and centered capitals, Bauhaus shapes for marks, a De Stijl grid,
a terminal, a 70s stripe, a cinema ticket. What makes one is in three places:

- `src/lib/forms/gallery/themes.ts`: its name, colors, fonts (all from Google Fonts), corners and line width, and
  `BY_INDUSTRY`, which styles an industry's templates wear.
- `src/lib/studio/styleCss.ts`: the rules every style shares (`SHARED`).
- `src/lib/studio/looks.ts`: its look, the rules only it has: how its title, fields, choices and button are drawn.

A style is written once. The template cards and the Studio's style picker wear the same rules through a translator
(`wear.ts`, with the card's class names in `cardLook.ts`). So do the live forms on the website's template pages
(`siteLook.ts`): they draw the same parts under `cf-` names, and get the rules from the export
(`scripts/export-templates.ts`). The website's own check is `node tools/check-styles.js` there. To add one: a line in `themes.ts`, a look in `looks.ts`, then
`node scripts/styles-check.ts`, which loads every style with every kind of question on a phone and on a wide page and
checks that words read, nothing sticks out, what's tapped is 44px or more, focus shows and no two look alike.

**A form keeps the look it was made with.** Its stylesheet is saved whole with it, so redrawing a style changes new forms
only. `stylesBefore.ts` holds the 18 styles from before these, for the few forms and Studio chats that name a style and
hold no stylesheet. A test keeps those bytes the same.

Ideas for some named styles came from an MIT-licensed set, credited in `docs/licenses/website_designs.txt`. The CSS is
our own. Running cost: $0 at Beta and at Growth (static CSS, fonts from Google Fonts, no AI call).

## No pictures

Templates show no pictures besides the brand's logo (`docs/diverse-forms-plan.md`, Part 1): every template opens on its
first question, or on a welcome screen with its own words (22 of them). Style drawings don't show on forms anywhere.

## Pages: one page or multi-page

Every one of the 1,542 templates can be used on one page or in pages (`src/lib/forms/gallery/pages.ts`). A **One page |
Multi-page** switch over the cards picks for the whole gallery, in the Studio's Start from a template, in Forms ›
Templates and on the website:

- **One page:** every question on one screen. Page titles become headings over their questions. A page skip or a
  path by answer becomes a hide rule on the questions it jumped past, so the same people see the same questions; the
  email never hides. One question at a time is turned off.
- **Multi-page:** a one-page form is cut where its pages were written to break (`pageNames.ts`, or the template's own
  `parts`: each page's name and the question it starts at), in the same order. Every page has a name. A heading or a hidden value stays with the
  question after it. The 21 forms that ask one question at a time stay as they are, one question a screen.
- **What a multi-page form shows:** a bar in parts at the top, one part a page, then the page's name with "1 / 4" beside
  it. The form script sets `--cl-page` and `--cl-pages` from the pages this person sees (`pageCounts` in
  `src/lib/studio/runtime.ts`), and the form's own CSS draws them, so there are no words to translate.
- **When an answer hides every page after this one**, Next says what the send button says and sends (`endsHere`).
  Consent and the bot check sit on the last screen everyone sees (`sendSpot`).
- The keys, order and show-if rules never change, so routing, workflows and results work either way.
- The pick is kept on the computer (`pagesPick.ts`) and in the address (`?pages=multi`). Opening a card, using it and
  making a starter kit follow it. A template opened straight from a link comes the way it was written.
- On the website, each template page has the same switch beside Style: it shows the form the other way (both are on the
  page, exported as `alt`) and adds `&pages=` to the Use link, which the app's sheet opens with.

## The cards

One drawing for every gallery (`src/lib/forms/gallery/card.ts`): the form as it opens, in its own style, built from the
same rules the style gives a real form (`styleRules` in `src/lib/studio/styleCss.ts`), so a new style shows on the cards
with no more work. Both versions are in each card: the parts marked `fc-o` show on one page, those marked `fc-m` inside
`[data-pages="multi"]`, so the switch redraws the whole grid at once with no request. Every card is the same height.

## The menus

`src/lib/forms/gallery/taxonomy.ts` and `filter.ts`, the same on the app and the website.

| Menu | Values | Set |
| --- | --- | --- |
| Category | 85 categories in 10 groups (Leads and sales, Booking, Orders and payments, Apply and join, Events, Feedback and surveys, Quizzes and assessments, Intake and onboarding, Operations, Consent and legal) | By hand |
| Kind | The twelve kinds of form, above | By hand, or from what the form asks |
| Industry | 38 industries, 45 sub-industries | By hand |
| Team | 16 | By hand |
| What it does next | Books a meeting, Takes payment, Shows a price, Shows a score, Sends a follow-up, Anonymous | From the form |
| Features | Logic, Calculator, Payment, Booking, Score, File upload, Signature, Grid, Ranking, Address, Hidden fields | From the form |
| Length | Under 1 minute, 1 to 3 minutes, Over 3 minutes | From the form |

A value shows once 4 templates have it (`MIN_SHOWN`).

**The mix.** Browsing with no words typed, the grid is mixed (`mixTemplates` in `filter.ts`): neighbors come from
different groups and industries, kinds of form and styles vary, and a form with a feature not shown just before (a calculator, a payment, a score, a
signature) comes up sooner. Templates with real use keep their place first, and earlier templates still win when
they fit. The first 30 cards cover most groups, kinds and styles. The website's galleries take the same order from the
export. A search keeps its best match first. Two values in one menu widen the results; two menus narrow
them. Each count is what that pick would show.

## In the app

- **Templates › Forms** (`src/components/app/templates/FormTemplates.tsx`, `/templates/forms`; the page and what it shares
  with Emails are in `docs/templates-page.md`): on the left All templates, Starter kits, In season, then each Category
  and Industry with its count; a picked one opens into its smaller groups. Kind, Team, What it does next, Features and
  Length are behind Filters. Picks stay in the address (`?family=booking&team=hr`), and the website's links to
  `/forms/templates` open here with theirs.
- A card opens the Form Studio page it becomes (the `<claritia-form>` preview, on a computer or a phone) on a page of its own
  (`FormTemplatePage.tsx`) with what it comes with and its Look: the template's own style as its card shows it (a menu
  changes it), the workspace's brands, or Plain. A template opened from the website
  (`/templates/forms/<template>?theme=<style>`) starts in the style picked there. **Use template** makes that page and
  opens it in the Studio.
- **Customize with Tia** sits over Use template: Tia says every part of the form can be adjusted by asking her, with a box
  and three suggestions that fit the template. Sending makes the form with the look and pages picked and opens it in the
  Studio with the request already sent to her (`src/lib/studio/firstAsk.ts`, kept in the tab until it's sent, once). With
  no style to build with, the words wait in her box.
- **Styles are Studio stylesheets** (`src/lib/studio/styleCss.ts`): each of the 108 styles is written by code as the
  same `--brand-*` variables and classes a brand's stylesheet has. Its first line names the style, so the Studio shows
  "Poster style" as the form's look and keeps it until a brand is picked. Half-width questions share a row, as on the
  website. More under Styles, below.
- **A form is only the form.** Every style sits on plain white: no page color, pattern, drawing, card or shadow behind
  it, and dark words in all 54. A team that wants a color picks one in the Studio (Design › Background), and Tia adds
  one only when asked. A form saved when its style still had something behind it shows plain as it's served and when it
  opens in the Studio (`freshStyle`), with nothing stored changed; a color a team chose stays. A form in a workspace's
  own brand keeps that brand's page color.
- **Use template** (`/api/forms/templates`, `src/lib/forms/gallery/make.ts`): the form is checked before it's made and
  wears the style asked for (`theme`), a workspace brand (`kitId`), Claritia's plain look (`plain`), or else the
  template's own style. A booking template
  books the workspace's meeting when it has exactly one, never a guess. Its follow-up is a Workflows template
  (`kit.ts`) made as a draft on the new form with every email unapproved.
- **Starter kits** (`kits.ts`, `/api/forms/templates/kit`): 3 to 5 forms of one industry from different groups, made
  in one click, each in its own style (`KitPage.tsx`). A form that fails is tried once more and never stops the rest.
  The website's kit pages link to `/forms/templates?kit=<id>`, which opens the kit here.
- **When nothing fits the search**, its words become a form description: they're matched to the catalog first
  (`/api/forms/templates/match`, `match.ts`). Words that hit a template match for free; the rest go to Claude Haiku
  through the step cache, and only ids in the catalog come back. **Create with Tia** opens Form Studio with the words in
  its message box (`/forms/new?ask=`), unsent.

## The website

`node scripts/export-templates.ts > ../claritia-site/tools/templates.json`, then `python3 tools/templates.py` in the
site repo. Every page is static:

- `/templates`: the gallery, the categories by group, the teams and the starter kits.
- A page per group (`/templates/group/<id>`), category (`/templates/category/<id>`), team (`/templates/team/<id>`),
  industry (`/templates/<industry>`), sub-industry (`/templates/<industry>/<sub>`), category in an industry when 3 or
  more fit (`/templates/category/<id>/<industry>`) and kit (`/templates/kits/<id>`).
- A page per template: the live form with its logic, calculations, payment amount and a sample booking step, a style
  menu, what it asks, what happens to answers, question types, steps, questions and related templates.
- **Describe the form you need** at the end of every gallery: the closest templates on the page first, then Build
  with AI into the app.

## Not done yet

Languages, real "Most used" counts (sorting uses featured first until Use template is counted), a brand picked on the
website carried into the new workspace.

## Tests

- `tests/formVoice.test.ts`: every template's words are professional: whole questions, no slang or exclamation marks,
  standard buttons, and pages named with nouns. `tests/firstAsk.test.ts` and `scripts/studio-check.ts`: a request made on
  a template's page reaches Tia once.

- `tests/templateKinds.test.ts`: every kind has a real set of templates and reads in every style; an order adds up; a
  sentence holds each of its questions once; a quiz shows its score; the cards and the Kind menu show the kinds.
  `scripts/kinds-check.ts` (browser): one form of each kind filled in, sent, and its answers read as the server and
  Results read them.
- `tests/formGallery.test.ts`: the mix (every template once, the same order each time, groups
  side by side, a search's order kept); every template passes `checkForm` in its own style and the demo request in all 78,
  show-if logic runs in `visibility`, question kinds map to the app's types, styles pass `cleanTokens` whole, menus use
  real ids, menus worked out from the form match its fields, filters widen and narrow with counts that match the
  results, no repeated question lists in a category, and wired templates (the meeting only when there's one, follow-ups
  as drafts on the form, every email unapproved).
- `tests/formGalleryMore.test.ts`: the brand peek (the button color, never white or gray; text that reads; a Google
  font only; nothing it can't see), the catalog match (only catalog ids), starter kits and seasons.
- `tests/studioStyle.test.ts`: every style passes the page cleaner whole, sits on plain white with no picture, and forms
  saved in the styles before these keep them. `scripts/styles-check.ts`: every style on a real form in a browser, with
  every question and with one form of each kind.
- `tests/formPages.test.ts`: every template both ways (same keys and order, the form check passes), a skip on one
  page hides what the pages skipped, every page of every multi-page version has its own name and asks something, the
  written breaks match the questions, and every card holds both versions.
- `tests/studioShowIf.test.ts`: a rule on an answer with "and" or "or" in it reads the answer whole, and every rule a
  template writes waits for its answer.
- `scripts/studio-templates-check.ts` (browser): every template, on one page and in pages, at three widths,
  as its kind lays it out.
  `scripts/one-question-check.ts` (browser): every one-question form opens with the screens its card says, is answered
  to the end, and the button that sends says so.
- `tests/formPictures.test.ts`: no template, page, saved form or import shows a picture besides the logo, and the rest
  of each stays as it was.
- `tests/formPay.test.ts`: a payment a rule hides is never charged.
- `tests/studioStyle.test.ts`: every style survives the page's CSS cleaner whole and is known again by its first
  line, with nothing behind the form; a form saved with an old backdrop comes out plain and a team's own color stays;
  Use template makes the style asked for, the template's own, a brand or plain.
- `scripts/studio-blocks-check.ts` (browser): Poster's fields and buttons, half-width questions on one row. `scripts/templates-check.ts` (browser): the whole Templates page, and the website's
  style carried in, the style menu, a brand, Plain, a card's own style, and what Use template asks for.
  `scripts/formpage-check.ts`: a styled form opens in the Studio with its style and its chat keeps it.

## Running cost

| Item | Beta (50 teams) | Growth (500 teams) |
| --- | --- | --- |
| Templates, menus, kits and pages: data in the app, static pages on the website | $0 | $0 |
| The mix and the look menu: code in the browser; learning a website reuses the brand reads that were already there, no new AI call | $0 | $0 |
| Style fonts: Google Fonts | $0 | $0 |
| The Pages switch: data and code | $0 | $0 |
| Use template and kits: no AI call; styles are stylesheets written by code | $0 | $0 |
| Claude Haiku: catalog match when the words hit nothing (about 20,000 and 200,000 a month, about 9,000 tokens in with the catalog cached, 60 out, repeats free) | about $5 | about $50 |
| Claude Opus: forms built from the Describe box, counted in Form Studio's bill (`docs/studio-v2-plan.md`), about 3 more a team a month at about $0.90 | about $135 | about $1,350 |
| Claude Opus: a first request from a template's page, about 1 more change a team a month at about $0.05 ("check") | about $3 | about $25 |
| **Total** | **about $143** | **about $1,425** |

Haiku 5.5 at $0.10 in and $0.50 out and Opus 5.5 at $4 in and $20 out per million tokens (check: from this repo's
price table in `src/lib/ai/cache.ts`, not confirmed on Anthropic's page from here).
