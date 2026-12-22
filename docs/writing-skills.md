# Writing skills

The 14 writing skills from Arrowsterr's writer (`perceptric/arrowsterr`, `skills/`, as of 21 December 2026), copied into `.claude/skills/`. Each folder keeps its own LICENSE: MIT, except `brand-review` and `answer-readiness`, which are Apache 2.0 (see its NOTICE).

They're used in two places:

- **Claude Code** loads them in this repo when writing or editing copy.
- **Tia** reads them when she reviews a blog post (`docs/blog-plan.md`). `node scripts/writing-skills.mjs` writes them into `src/lib/writing/skillText.ts`. Run it again after changing a skill; `tests/writingSkills.test.ts` fails if the file is out of date.

Tia's emails have two shorter skills of their own: `docs/email-skills.md`.

## The passes (`src/lib/writing/passes.ts`)

| Pass | Skills |
|---|---|
| Style review | humanizer (v3.1.0), humanize-writing, anti-ai-writing (off by default), writing-enforcer, proofread |
| Claim check | claim-boundary-checker, copy-proof-check |
| Polish | proseshape, brand-review, plain-language, orwells-rules, redline-edit, copy-edit (off by default), answer-readiness |

A team can turn any skill on or off. Claritia's own rules win over every skill: CLAUDE.md, the voice in Settings › Brand and `docs/brand.md`.

## Running cost

There's no cost until Tia runs a pass. A pass's skills add about 15,000 to 40,000 tokens to its prompt. Cached prompt tokens cost about a tenth of the full price, so with Sonnet 5.5 at $2 per million input tokens ("check"), that's about $0.01 a pass from the cache, or $0.08 without it.

At 20 posts a team each month, with three passes a post, that's about $0.60 to $5 a team:

| Stage | Teams | Claude a month |
|---|---|---|
| Beta | 50 | about $30 to $250 |
| Growth | 500 | about $300 to $2,500 |

The low end assumes the skills stay cached. Passes that replay from the step cache cost nothing.
