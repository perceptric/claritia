# Forms for B2B teams

**25 December 2026.** Wave 7 is built: 98 forms for software companies (35), agencies (26), consulting (19) and IT
services (18). The gallery holds 1,542. Checks: `tests/b2bForms.test.ts`, `scripts/b2b-forms-check.ts` (each form in a
browser, on a computer and a phone, sliders at the top too).

## What each one has

- **One job.** "Demo for a buying committee", "Agency or in-house calculator", "SOC 2 preparation inquiry", never
  "Contact us". Most ask about the work first and the name last.
- **A kind that suits it**: calculators, scorecards, sliders, yes-or-no grids, rankings, point splits, order lists,
  tables, times, a letter with blanks. At most 20 of the 98 are plain forms.
- **One of four quiet styles**, worn in turn (the list of styles given to `jobs` in each file): white, hairlines, small
  even type and one dark color each. They share their rules (`QUIET` in `src/lib/studio/looks.ts`) and differ in layout:

  | Style | What it looks like | Worn by |
  |---|---|---|
  | Corporate | Navy, answers in two even columns of boxes | software, consulting, IT |
  | Graphite | Near black, questions left and answers right | software, agencies, consulting, IT |
  | Advisory | Serif title, answers in one ruled box | agencies, consulting |
  | Slate | Slate blue, soft gray fields, answers side by side | software, agencies, IT |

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
