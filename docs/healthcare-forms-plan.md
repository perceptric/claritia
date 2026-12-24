# Healthcare forms: plan

**23 December 2026.** Status: steps 0, 2 and 3 are built (below). Not built: Health data (Part 2), the calendar, the 60
new forms, the body map, practice setup and Spanish. Covers the Healthcare (21) and Dental, wellness and therapy (16)
templates: 37 of the 1,000. Builds on `docs/form-templates.md` and `docs/diverse-forms-plan.md`. If it works here, the
same steps go to the next industry.

## Built so far

- **The checkbox bug is fixed.** 31 of the 1,000 templates can't be published as they come, down from 258. The 31 ask
  for health answers, ID numbers, bank details, cards or passwords, which the check stops on purpose, or miss a label.
- **None of these** (`data-cl-none` on a check box) clears the others and any other clears it, on the page, in Preview and
  on the server. The gallery's "None", "Nothing" and "No preference" answers have it. The Studio's switch is
  Allow None of these, in More settings.
- **Date of birth** (`data-cl-field="birth"`) is typed in three boxes in the visitor's own order, with autofill. It must be
  a real day, not ahead and not over 120 years back. A show-if reads the age: `born age < 18`, `born age >= 65`. Every
  date of birth in the gallery uses it.
- **Rows with a pick**: `How bad::choice::Mild;Moderate;Severe` in a repeating group.
- **`medications()`, `allergies()`, `insurance()`, `signing()` and `photo()`** in `templates/build.ts` are the parts care
  templates share.
- **Patient forms (`phi`)** need the last name, carry no marketing opt-in and come in calm styles. Three more templates
  (Appointment request, Consent and waiver, Short patient referral) are marked. A signed one gives a copy to download.
- **The care templates corrected**: 20 of the 37 changed their questions. The other 17 (surveys, sign-ups, calculators,
  quick checks) keep theirs.
- **8 of the 37 still can't be published**: New patient intake, Pediatric, Physical therapy, Home care, Dental, Nutrition
  and Therapy intakes, and Treatment consent. They ask about medications, allergies or health conditions, and the check
  asks for a Health data setting that isn't built (Part 2). That is on purpose: the check wasn't loosened.
- No form here has been read by a clinician or a lawyer. Medical records release follows HHS's list of what an
  authorization holds (Sources), read as summaries.
- Checked by `tests/healthFields.test.ts`, `scripts/health-forms-check.ts` (browser) and step 9a of
  `scripts/studio-check.ts`.
- Added to the monthly bill: $0 at Beta and $0 at Growth. No new service and no Claude tokens.
- Still to do by hand: the website's template pages (`scripts/export-templates.ts`), whose previews don't know the
  typed date of birth yet.

## Part 1. Where we were

Measured on `main` at 9cead8b, the commit live on app.tryclaritia.com.

| | Now |
| --- | --- |
| Templates | 37: 24 ask 7 questions or fewer |
| Can't be published from the Studio as they come | 12 of 37 |
| Change with the answers (show-if, skips) | 7 |
| Ask for a file (insurance card, records) | 3 |
| Let people add rows (medicines, allergies) | 0 |
| Save and finish later | 2 |
| Kinds of practice covered | 7: clinics, dental, therapy, physical therapy, home care, chiropractic, nutrition |
| Collect health details and also carry the marketing email opt-in | 18 of the 20 marked `phi` |

### Broken

1. **Checkboxes with 3 or more choices stop Publish, in every industry.** `question()` in `src/lib/studio/page.ts` turns
   the second box into a `multi`, then reads the third as a second question with the same name. 241 of the 1,000
   templates hit it, 11 of them here. The tests only use two boxes.
2. **Health questions stop Publish and there's no way past it.** `src/lib/studio/check.ts` says "Turn on health data for
   this workspace first". That setting doesn't exist. 6 of the 37 hit it, New patient intake among them.
3. **The `phi` mark does nothing.** `types.ts` says these forms stay drafts until the workspace confirms a BAA. No code
   in the app reads it. 14 of the 20 pass the health check, so once 1 is fixed they publish with no protection.
4. **Health answers go everywhere other answers go:** in full in the team alert email (on by default once the alert is
   on), the first 8 in Slack, and to Tia and MCP through `get_answers`. Ad and analytics tags can run on the form.
5. **The health check is only in the Studio.** `/api/forms/publish` and MCP's `publish_form` run `checkForm` alone, so a form
   published there skips it. **Fixed 24 December 2026**: both run `publishRefusals` (`src/lib/studio/publishCheck.ts`).

### Not accurate enough

- **Medical records release** leaves out things a HIPAA authorization needs: the purpose, a warning that the receiver may
  share the records again, whether care depends on signing, a signing date, and the signer's authority when it isn't the
  patient.
- **New patient intake** lists 7 conditions, puts all medicines in one box, and has no sex, preferred language,
  interpreter or pharmacy address.
- **Telehealth check-in** never asks where the patient is, or for a number to call if the video drops.
- **"None of these"** can be ticked together with Diabetes.
- **Last name is optional** on patient forms, and date of birth is a calendar people page back through for decades.
- **Looks:** New patient basics comes in Pastel, with a different color on each box.

## Part 2. Health data (before any new clinical form)

A workspace setting, Settings › Health data, set up on a wizard page by the owner. It asks one thing first:

| The practice | What happens |
| --- | --- |
| Is covered by HIPAA | Publishing waits until a BAA with Claritia is signed and recorded |
| Isn't covered (outside the US, a gym, cash-only wellness) | The owner confirms it, and the protections below turn on |

With it on, a form marked `phi`, or one the check finds asking about health:

- **Alerts say that a form came in, with a link.** No answers in email or Slack. Names stay out of the subject.
- **No ad or analytics tags,** whatever Settings › Tracking says.
- **No marketing opt-in and no sales follow-up.**
- **Tia and MCP can't read its answers.** Tia still builds and edits the form.
- **Sync sends contact details only.** Health answers go to a tool only when the owner picks that field.
- **Opening, exporting and deleting answers is logged,** with who and when.
- **How long answers are kept** is asked at setup, never left at forever by default.

With it off, a `phi` template can be made and edited, and Publish opens the setup page. The rule is held on the server, in
one place that the Studio, `/api/forms/publish` and MCP all go through.

**What only the owner can do.** To sign BAAs with clinics, Claritia needs its own with every company that holds the
answers: OVH (hosting), AWS (SES is on AWS's HIPAA list) and Anthropic (offers one for the API, on a HIPAA-ready setup).
Resend reportedly doesn't sign one (from competitors' pages: check), so nothing with health answers can go through it.
Whether OVH signs one for this server isn't confirmed (check). Until these are signed, the website must not say HIPAA.

## Part 3. New parts for the builder

They join the Add list, so every form can use them. Each is keyboard and screen reader friendly and works in all 36
styles.

| Part | What it does | Today |
| --- | --- | --- |
| None of these | Clears the other ticks, and they clear it | New |
| Medicine list | A row each: name (suggested as they type), dose, how often. "I take none" | Repeating rows exist, unused here |
| Allergy list | A row each: what, reaction, how bad | Same |
| Date of birth | Typed, checked, and gives an age rules can read: under 18 opens the guardian's questions | A Date of birth field exists, templates don't use it, and rules can't read an age |
| Insurance | Insurer, member ID, group, policy holder, and the card's front and back from the phone's camera | Pieces exist |
| Who's signing | Patient, parent or guardian, or representative with their authority, then the signature and its date | New |
| Body map | Tap where it hurts on a line figure, front and back. The answer is words: "Lower back, left" | New |
| Scored questionnaire | A grid scored on the server; staff see the score and its band. The patient sees it only if the practice says so | Scores exist, shown to the patient |
| Urgent answer | An answer such as chest pain or self-harm shows what to do now, and marks the fill Urgent for the team | Only a line of text, in one form |

**Set up for your practice.** Use template opens a short setup: kind of practice, new patients or returning, adults or
children, insurance or self-pay, in person or online. It adds and removes whole sections, and fills in the practice's
name, phone and insurers. The answers are kept, so the next template is already set up. This is what turns one intake
into a dental, pediatric or cash-only one.

**Spanish** for the 20 forms patients use most, read by a fluent reviewer before release.

## Part 4. The 37 we have, corrected

- Every one is checked against a written source, noted beside the template (`source`), with the date it was checked.
- Long intakes use the parts above, save and finish later, and a PDF copy.
- Last name and date of birth are required where the form is about a patient.
- Clinical forms come in calm styles. Pastel and the playful ones stay one click away in Look.
- Agreements are starting points. Each says a lawyer should read it first, since rules differ by state and country.

## Part 5. 60 new forms

| Group | Forms |
| --- | --- |
| Front desk (10) | Insurance check, Reschedule or cancel, Earlier opening waitlist, Prescription refill, Request my own records, Update my details, Cost estimate request, Billing question, Payment plan request, Interpreter and access needs |
| Family medicine (5) | Yearly checkup prep, Vaccine screening and consent, Sick visit check-in, Travel health, Sports physical |
| Mental health (6) | PHQ-9, GAD-7, Short mood screen (PHQ-4), Couples intake, Child and teen intake, Between-session check-in |
| Dental (6) | Dental emergency, Orthodontic consult, Extraction consent, Smile makeover consult, Child's first visit, After-treatment check |
| Women's health (4) | Prenatal intake, After-birth check-in, Cycle log, Fertility consult |
| Skin and med spa (5) | Skin consult, Injectables consent, Laser consent, Acne follow-up, Treatment price builder |
| Eye care (4) | Eye exam intake, Contact lens order, Dry eye check, Glasses reorder |
| Movement and pain (4) | Pain map, Progress check, Home exercise log, Car accident intake |
| Surgery and imaging (4) | Before surgery checklist, After surgery check-in, Anesthesia history, MRI safety screen |
| Home and senior care (5) | Caregiver application, Daily care log, Home fall-risk check, Family update preferences, Respite care request |
| Pharmacy (3) | Vaccine booking, Prescription transfer, Medicine review |
| Staff (4) | Incident report, Needle-stick report, Shift handoff, Privacy complaint |

- That makes 97 care templates and 1,060 in all. New sub-industries: family medicine, women's health, skin and med spa,
  eye care, surgery and imaging.
- All twelve kinds of form are used, and today's rules hold: no two templates share more than 40% of their questions.
- **Questionnaires:** only PHQ and GAD, which are free to copy. Word for word, with the published bands (PHQ-9 at 5, 10,
  15 and 20; GAD-7 at 5, 10 and 15). A score is never called a diagnosis, and any answer above "Not at all" to PHQ-9's
  question 9 is an Urgent answer. Others are added only once their license is read.
- **Starter kits** for a clinic, a dental practice, a therapist, a med spa and a home care agency.

## Order of work

| Step | What | Ships |
| --- | --- | --- |
| 0 (done) | The checkbox bug, with a test that every template passes the publish check | On its own, first |
| 1 | Health data (Part 2) | Before anything clinical |
| 2 (done) | None of these, Date of birth, Who's signing, Medicine and Allergy lists, Insurance | Together |
| 3 (done) | The 37 corrected | In two batches |
| 4 | Front desk, dental, mental health and family medicine forms (27), with Scored questionnaire and Urgent answer | |
| 5 | The other 33, with Body map; practice setup; Spanish; kits; the website's pages | |

## Checks

- Every care template, both ways, through the publish check, filled and sent in a browser, at 390, 768 and 1100px.
- Every score at each band's edge, worked out by the server.
- Flaky cases: an Urgent mark when the email provider says not now (tried again, sent once); a medicine lookup that
  never answers (they type it); a camera upload that fails once.
- With Health data on, a test that no answer shows up in an alert, Slack, a tag, a sync or an MCP reply.

## Running cost

| Item | Beta (50 teams) | Growth (500 teams) |
| --- | --- | --- |
| Templates, new parts, scores, practice setup: code only, no Claude tokens | $0 | $0 |
| Medicine names: the US National Library of Medicine's RxNorm lookup, free (check) | $0 | $0 |
| Card photos: about 1 MB a fill on the server's disk (check) | $0 | about $5 (check) |
| Alerts: the same number as today | $0 | $0 |
| BAAs with OVH, AWS and Anthropic: any fee or plan change | check | check |
| **Added a month, before BAA fees** | **$0** | **about $5** |

## Sources

- HIPAA authorizations: https://www.hhs.gov/hipaa/for-professionals/special-topics/emergency-preparedness/authorization/index.html
  and https://privacyruleandresearch.nih.gov/clin_research.asp
- BAAs for cloud services: https://www.hhs.gov/hipaa/for-professionals/special-topics/health-information-technology/cloud-computing/index.html
- PHQ-9 bands: https://www.ihs.gov/sites/crs/themes/responsive2017/display_objects/documents/phq_9.pdf
- PHQ and GAD use and scoring: https://manual.jointcommission.org/pub/BHCInstruments/RomInstr00054/instructions_PHQ.pdf
- SES: https://aws.amazon.com/compliance/hipaa-eligible-services-reference/
- Anthropic BAA: https://support.claude.com/en/articles/8114513-business-associate-agreements-baa-for-commercial-customers
- Read as search summaries, since these sites are blocked from the build environment. Each is read in full before its
  form ships.
