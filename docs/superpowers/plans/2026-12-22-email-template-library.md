# Email Template Library Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The 112 wave 1 emails as checked code: each one is an email document the app can open, preview and send.

**Architecture:** A `gallery` folder beside the email engine, like `src/lib/forms/gallery` for forms. A small kit draws parts (a brand band, a ticket, a price list, a bar chart and so on) with brand variables only. Each template is data plus a `make()` that lists its parts. The app and the website both read the one catalog.

**Tech Stack:** TypeScript, `node --test`, the email engine in `src/lib/design/email`. No new packages.

**Spec:** `docs/email-templates-plan.md`. This is part 1 of 3: the app screens and the website pages get their own plans, since each works and ships by itself.

## Global Constraints

- 10 use cases; 40 emails for any business; 12 industries with 6 each; 112 in all. Names exactly as in the spec's tables.
- Industry ids and labels come from `INDUSTRIES` in `src/lib/forms/gallery/types.ts`.
- Colors are brand variables only, never a hex. Every part has dark values.
- Every email has a subject, two other subjects, a preheader, a footer with the unsubscribe link, and "sends on its own" or "you send it".
- No blanks to fill, no real companies. Healthcare never names a condition or treatment. Legal never promises a result. Nonprofit leaves tax wording to the team.
- Neighbors in a use case or an industry never share a layout.
- Under 95 KB each (`MAX_EMAIL_BYTES`).
- Running cost: $0 a month at 50 teams and at 500. It's code and photos on the current servers.

## Review Focus

- A brand with a very dark or very light button color: words on the brand band stay readable (test: every email on three extreme brands).
- A contact with no first name: greetings still read well (test: every `{{first_name}}` has a fallback).
- A narrow phone: nothing is wider than the screen (picture check at 390px for all 112).
- A brand with no logo: its name shows, in light and dark (test: dark rule on the name).
- A date in the sample words with the wrong weekday (test: every weekday and date pair is true for 2027).

---

### Task 1: The kit, the types and the checks

**Files:** Create `src/lib/design/email/gallery/{types,kit,photos,brands,catalog}.ts`; Test `tests/emailGallery.test.ts`

**Interfaces (produces):**
- `USE_CASES: { id: UseCaseId; label: string; blurb: string }[]`
- `type EmailTemplate = { slug; name; useCase: UseCaseId; industry: Industry; subject; alts: [string, string]; preheader; blurb; when; tip; sends: "auto" | "you"; make: () => Section[] }`
- `templateDoc(t: EmailTemplate): EmailDoc` and `layoutOf(t: EmailTemplate): string`
- `EMAIL_TEMPLATES`, `emailTemplateBySlug(slug)`, `templatesIn({ useCase?, industry? })`
- `sampleBrand(industry): SampleBrand`, `galleryPhotoUrl(name, shape)`

- [ ] Write `tests/emailGallery.test.ts` with one test per Global Constraint and per Review Focus line, plus: no style is dropped when the document is read; no two emails share over 25% of their four-word runs; every photo used exists in the photo list.
- [ ] Run `node --conditions=react-server --test tests/emailGallery.test.ts`: fails, no module.
- [ ] Write the five files. Run again: only the counts fail.
- [ ] Commit.

### Task 2: The 40 emails for any business

**Files:** Create `src/lib/design/email/gallery/templates/{news,start,sell,care}.ts`

- [ ] Write 4 per use case with the spec's names. Run the tests: only the industry counts fail.
- [ ] Take pictures of each on desktop, phone and dark. Look at every one and fix what's off.
- [ ] Commit.

### Task 3: The 72 industry emails

**Files:** Create one file per industry in `src/lib/design/email/gallery/templates/`

- [ ] Write 6 per industry with the spec's names and use cases. Run the tests: all pass.
- [ ] Take pictures of each on desktop, phone and dark. Look at every one and fix what's off.
- [ ] Commit.

### Task 4: The whole project still passes

- [ ] Run `npm run typecheck`, `npm run lint` and `npm test`. Fix anything this work broke.
- [ ] Save the photos and where each came from on a branch of the website's project, since that's where email photos are hosted.
- [ ] Push the branch. Nothing goes to `main`.
