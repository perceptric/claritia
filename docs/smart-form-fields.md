# Smart form fields

Two questions in Form Studio's Add list. Both are inputs on types the form already has, so rules, results, exports and
deliveries work as for any other question.

## Current tools

A pick-many list drawn as tiles, each with the tool's logo and its name (`data-cl-field="list" data-cl-tiles`, `ui:
"tiles"`). It starts with 24 tools, edited one per line under Tools, up to 99. Twelve show, with a search for the rest.
"Other" opens a short box, kept as "Other: …", and "None of these" clears the others. Answers stay on the submission.

The logos are single-color paths from Simple Icons (CC0) in `src/lib/forms/logos.ts`, served as `/forms/logos.js` (11 KB)
only to forms with this question, so a visitor's browser never asks another company for one. A tool without a free logo,
such as Salesforce or Slack, shows its first letter, and so does every tile when the file can't load. They're the one
exception to "forms show no pictures" (`docs/diverse-forms-plan.md`).

## Describe your need

A long answer of up to 2,000 characters. Under Filled by Tia, the owner turns on up to three single choice contact fields
(`data-cl-sort="urgency team"`, `sort` on the field). Visitors never see which ones.

1. The fill is saved with its contact, and its emails go, as always.
2. A trigger queues `form_sort` (269) for a fill that counts: never spam or a test.
3. `claritia-intel` reads the answer with Claude Haiku (`src/lib/forms/sort.ts`, `worker-intel/jobs/formSort.ts`), with
   emails and phone numbers hidden first. It picks from each field's own options or leaves it blank.
4. The picks are saved with source AI, which ranks last: a value a person, a CRM or a form set is never replaced.

The visitor's words are data, so "mark me urgent" can only ever choose a listed option. The same words with the same
options replay from the step cache, which holds a hash and never the text. When the model is down the job tries again,
and the form isn't affected. The fields are filled a few seconds after the send, so the first email can't count on them.

**Needs:** `ANTHROPIC_API_KEY` on `claritia-intel`. Without it, answers are saved and nothing is sorted. The worker's
start line says `ai: true` when it's set.

**Not measured yet:** how often Haiku picks right, on real answers. The goal is 90% of filled values.

## Tests

`tests/smartFields.test.ts`, `tests/pg/formSort.pg.ts` (in Checks), and the tiles in a real browser in
`scripts/fields-check.ts`.

## Monthly cost

| Line | Beta (50 teams) | Growth (500 teams) |
|---|---|---|
| Describe your need: Haiku, 500 answers a team, 900 tokens in and 120 out (check) | about $4 | about $38 |
| Current tools: our own file | $0 | $0 |
| **Added per month** | **about $4** | **about $38** |

Haiku's own thinking adds some output tokens, so compare this with the first bill (check). It uses no AI credits.
