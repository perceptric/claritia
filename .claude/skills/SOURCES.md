# Skill sources

Third-party Claude Code skills, copied from their public repos. Each folder is one skill; each keeps its own license.

| Skill | Source | Notes |
| --- | --- | --- |
| frontend-design, web-artifacts-builder, theme-factory | github.com/anthropics/skills | via `claude/dreamy-edison-4cjytp` |
| taste-skill | github.com/Leonxlnx/taste-skill | via `claude/dreamy-edison-4cjytp` |
| ui-ux-pro-max, ui-styling, design, design-system | github.com/nextlevelbuilder/ui-ux-pro-max-skill | via `claude/dreamy-edison-4cjytp` |
| frontend-ui-engineering | github.com/addyosmani/agent-skills | via `claude/dreamy-edison-4cjytp` |
| dashboard-design | github.com/abdiraimov-otabek/dashboard-design-skill (MIT) | Its "Sign-off" section, which asked agents to add links to the author's apps, is removed |
| unslop | github.com/cursor/plugins, `pstack/skills/unslop` (MIT) | |
| answer-readiness, anti-ai-writing, brand-review, claim-boundary-checker, copy-edit, copy-proof-check, humanize-writing, humanizer, orwells-rules, plain-language, proofread, proseshape, redline-edit, writing-enforcer | perceptric/arrowsterr `skills/` (MIT; brand-review and answer-readiness Apache 2.0) | Writing skills: Tia reads them through `src/lib/writing` (`docs/writing-skills.md`) |
| email-writing | Our own words, on ideas from github.com/coreyhaines31/marketingskills (MIT) | Tia reads it when she writes emails (`docs/email-skills.md`) |
| email-playbooks | Our own words. The series and price change ideas draw on github.com/coreyhaines31/marketingskills (MIT) | Tia opens the one that fits the email |
| warm-writing | Our own | Claude Code reads it when writing copy. Tia opens its moments.md as the playbook warmth |
| email-design | Our own, for Claritia's email parts. Style ideas from github.com/resend/react-email (MIT); no code or text copied | Tia reads it when she writes emails |

Claritia's own rules win over every skill here: CLAUDE.md, `docs/brand.md` (version 5) and the tokens in `src/app/globals.css`.

Running cost: none on its own. Skills only add to Claude tokens when one loads in a session.
