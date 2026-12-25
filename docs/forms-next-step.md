# Forms that finish the job

**24 December 2026.** Built. The forms people use to ask for something now say what happens next, ask easy questions
first, and can be finished later. Checks: `tests/formNextStep.test.ts`, `scripts/form-next-step-check.ts` (a browser).

## What changed

| Part | What it does | Where |
|---|---|---|
| Book a time | A button on the thank-you of demo, quote, estimate, consultation and appointment templates. It says "Book a demo" on wave 6 and 7 templates that are demo requests first. The team adds its own booking page in the Studio (Ending, Button and Button link), or its calendar right on the page (`docs/forms-calendar.md`) | `src/lib/forms/gallery/nextStep.ts`, `data-cl-cta`, `renderAfter` in `studio.ts` |
| Save and finish later | Works on Studio pages: a link by email opens the same page with every answer back in place. A switch in Settings, on for 44 long templates | `pageLater` and `comeBack` in `src/lib/forms/element.ts`, `open` in `src/lib/studio/runtime.ts` |
| Send buttons | 343 templates said Submit, Send, Continue or Request. Each says what the person gets now ("Get my quote") | the templates; a test stops the old words |
| A time in the thank-you | Lead forms that have the team call back say "within one business day". The team can change it | the templates |
| Easy questions first | 18 lead forms that opened on name and email ask what the person wants first. The phone is optional on 37 where nobody has to call | the templates |
| Fewer questions | Six long forms ask only what applies | `show` on their questions |
| Publish checks | Health records, ID numbers, logins, card and bank numbers stop `/api/forms/publish` and MCP's `publish_form`, as they stop the Studio | `src/lib/studio/publishCheck.ts` |
| Left partway | On Pro and up, from Scale. No database change: the lock is `FEATURES.partial` in `src/lib/plans.ts` | `docs/pricing.md` |

## Rules it keeps

- **A button with no link never shows on a live form.** The form check warns the owner. A wrong link costs more than a
  missing one, so a template never comes with one, and Tia never makes one up.
- **A save that fails loses nothing.** The page stays as it is and the button tries again. A link that has run out opens
  the form from the start. A page the form no longer has, or that the answers skip, opens the nearest one before it.
- **A patient's form can't be saved for later** (`phi`), even where the template asks for it: the answers would open
  from a link in an email. It waits for the Health data setting (`docs/healthcare-forms-plan.md` Part 2).
- **An anonymous form can't either.** The engagement survey and the incident form ask for no email, so they don't offer it.
- Contact details stay first where the person is the point of the form (a patient, an applicant, a camper).

## The form check, narrower

22 templates outside healthcare couldn't be saved in the Studio, because everyday words read as something a form never
asks for: a dinner's allergies, a credit card balance, a quiz about phishing, a hidden job number. The check knows these
now. An allergy is a warning on its own, and still an error on a clinic's form or beside other health questions. Six
templates did ask for too much, and changed: supplier and vendor onboarding (bank and tax numbers), the grant
application, gym membership, summer camp and the offboarding handover.

Nine templates still can't be published, on purpose, until Health data is built: the new patient, pediatric, physical
therapy, dental, nutrition and therapy intakes, treatment consent, the home care assessment and childcare enrollment.

## What it costs to run

| | Beta (50 teams) | Growth (500 teams) |
|---|---|---|
| Servers | $0 more (one row a save, kept 30 days) | $0 more |
| Emails with the link to finish, about 40 a team a month at $0.10 per 1,000 (check) | $0.20 | $2 |
| Claude: one more line in Tia's form instructions, read from the prompt cache (check) | under $1 | under $5 |
| **Total** | **about $1 a month** | **about $7 a month** |

Moving Left partway to Pro costs nothing to run. It gives one less reason to pick Scale, so watch upgrades from Pro.
