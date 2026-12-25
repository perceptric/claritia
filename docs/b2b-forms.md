# Forms for B2B teams

**25 December 2026.** Wave 7 is built: 98 forms for software companies (35), agencies (26), consulting (19) and IT
services (18). The gallery holds 1,542. Checks: `tests/b2bForms.test.ts`, `scripts/b2b-forms-check.ts` (each form in a
browser, on a computer and a phone, sliders at the top too).

## What each one has

- **One job.** "Demo for a buying committee", "Agency or in-house calculator", "SOC 2 preparation inquiry", never
  "Contact us". Most ask about the work first and the name last.
- **A kind that suits it**: calculators, scorecards, sliders, yes-or-no grids, rankings, point splits, order lists,
  tables, times, a letter with blanks. At most 20 of the 98 are plain forms.
- **One of 54 B2B styles**, worn in turn (the list given to `jobs` in each file), so no two in a row look the same. Any
  form can wear any of them: they're a section of their own, B2B styles, in the Studio's themes and on a template's
  page, first in the list when the template is one of these. All sit on white, share one tidy base (`TIDY` in
  `src/lib/studio/b2bBase.ts`; the first 24 looks are in `b2bLooks.ts`, the 30 added after them in `b2bLooksNew.ts`) and add their own type, shapes, way of showing a pick and one small detail:

  | Style | What it looks like |
  |---|---|
  | Signal | Fine lines, cool blue picks, a blue line beside each page's name |
  | Orbit | Compact, soft shadows for lines, indigo pills |
  | Prism | Thin title, answers in one stacked list, a color blend on the progress bar |
  | Vector | Big tight title, a ruled grid of answers, black and white |
  | Nocturne | Tall serif title, picks turn black with an amber mark |
  | Tandem | Answers in a gray tray, the pick lifts out, a chunky button |
  | Dusk | Everything round and centered, periwinkle |
  | Citron | Warm gray fields, capital headings, a lime button |
  | Ember | Gray cards that turn white with an orange line |
  | Lagoon | Deep teal, an aqua to lavender blend on picks and around the button |
  | Folio | Heavy title, answers as soft colored tags |
  | Meadow | Cream fields, deep green, three small stones by each page's name |
  | Atrium | Light sans title over serif text, square corners, small blue marks |
  | Orchid | Lavender pills that fill deep violet, lime marks |
  | Terrace | Friendly serif title, teal, a coral dot |
  | Saffron | Plum type, warm stone answers, a gold button |
  | Workbench | Thin type, pale sage, plain rows |
  | Field notes | Raised buttons and answers, a marker line under headings |
  | Cobalt | Big type, tiles that fill blue, corner handles on a focused field |
  | Ultraviolet | Very large violet title, a soft halo on fields, green ticks |
  | Datasheet | Typewriter type, dark ruled boxes, an orange bar by the title |
  | Aurora | A short band of night to rose, round answers in the same blend |
  | Keystone | Fields and answers in a double gray frame |
  | Halo | Huge tight title, the pick floats up on indigo shadows |
  | Crop mark | Small capital labels, corner squares on the button and picks |
  | Kiln | Warm coral, round answers, a dotted line under headings |
  | Sundown | Book serif, four stripes of sunset |
  | Headliner | Wide black capitals, pink headings, picks on midnight |
  | Canopy | Deep green outlines, a mint ring on the button and picks |
  | Vault | Fine and square, each mark in a mint tile |
  | Sprint | Tall green capitals, one bright green |
  | Blossom | Pale water fields, bubblegum pink |
  | Lichen | Drafted title, stone cards, deep forest picks |
  | Mosaic | Yellow, orange and red squares by the title, diamond marks |
  | Timbre | Very light type, a small glowing orb |
  | Linen | Small type on parchment, answers on one sheet |
  | Burgundy | Bold serif, wine and blush |
  | Grid point | Outlined cards on a dotted board |
  | Voltage | Thick outlines, hard shadows, hot pink and violet: the loud one |
  | Axis | A letter key at the end of each answer, clear blue |
  | Heather | Thin title from pine to violet, mint fields |
  | Amethyst | Wide letters, a violet rim of light |
  | Daylight | Light and centered, outlined pills, soft pink |
  | Paper stack | Sheets with real shadows, picks marked in yellow |
  | Fern | Big light type, a green glow in the pick's corner |
  | Meridian | Hair-thin title, lines in place of boxes |
  | Glacier | Violet to ice blue headings, shapes with one sharp corner |
  | Iris | Pressed-in fields, a lit violet button |
  | Strata | Stepped layers in four colors, one per answer |
  | Compass | Navy and orange, a dotted map by each heading |
  | Corporate, Graphite, Advisory, Slate | The quiet four: hairlines and one dark color |

  Three have a bright button (Citron, Saffron, Field notes): there, marks, sliders and stars take the style's dark color
  so they read on white. Fonts are from Google Fonts, free.

- **A company's own words.** What's asked is a name ("Target decision date"), choices are two or three words, the intro is
  one line, and buttons are standard verbs ("Request quote", "View score"), never the visitor talking. The test holds
  labels to 50 characters and intros to 80.
- **A calendar button**: "Book a demo" where a demo is the point, "Book a time" elsewhere. The team pastes its own
  calendar (`docs/forms-calendar.md`). Three have none because they're answered in writing: Pay by invoice request,
  Procurement questions and Current contract end date.
- **A follow-up email** as a draft, but for the first two of those three.

## Where it lives

`src/lib/forms/gallery/templates/wave7-saas.ts`, `wave7-services.ts` (agencies and consulting) and `wave7-it.ts`, with
`jobKit.ts`. `sum` is a worked-out sum in whole dollars, for totals that run to six figures; `calc` keeps the cents.

Prices and rates in the calculators are ballpark US numbers a team changes to its own (check).

## Not done

Waves 2 to 4 (B2B forms from 208 to 550), the website's copies of these forms, and any check of search demand.

## What it costs to run

| | Beta (50 teams) | Growth (500 teams) |
|---|---|---|
| Servers and paid services: templates are data in the app | $0 more | $0 more |
| Claude: using a template calls no model | $0 | $0 |
| **Total** | **$0** | **$0** |
