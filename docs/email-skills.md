# Tia's email skills

How Tia writes emails that look designed and sound like the team, and how we make her better.

## What she works with

| Piece | Where | What it does |
|---|---|---|
| Parts | `src/lib/design/email/gallery/kit.ts`, `compose.ts` | 22 kinds of part, from a big opening to a chart. She picks parts and writes the words. The kit draws them in the brand's look, the same way it draws the 112 templates |
| Email writing | `.claude/skills/email-writing/SKILL.md` | Subject, preview text, body, button, and what makes an email sound machine-made |
| Series | `.claude/skills/email-writing/series.md` | What each email in a set is for, and how many |
| Email design | `.claude/skills/email-design/SKILL.md` | Which parts suit which message, their order, titles and photos |
| Playbooks | `.claude/skills/email-playbooks/*.md` | 21 short guides, one per kind of email or job (below) |
| Checks | `compose.ts`, `chat.ts`, `review.ts` | An outline that breaks a rule goes back to her with the reason. So do numbers and days nobody gave, stock phrases, and a subject that won't work in an inbox. Each is said once, only about words she wrote this turn. An email with a blank like `[price]` left in it can't be sent |

She reads the writing and design skills whenever she writes or changes an email. The brand's voice wins over both.

### Playbooks
She opens the one or two that fit with `read_playbook`, so a small change like a new time doesn't carry them all.

- **Kinds of email:** newsletter, launch, welcome, follow-up, offer, order, booking, event, thanks, feedback, win-back, season, hard-news, giving.
- **Jobs:** subject-lines, editing, restyling, screenshot, languages, careful-topics (health, legal, money, housing, jobs, children), inbox-rules.

A template brings its own playbook when she rewrites it (`playbooksFor` in `gallery/rewrite.ts`). To add one, put a file with a `description` line in the folder and run the script below. She's offered it by that description.

## Her instructions

| Where | Prompt | What it covers |
|---|---|---|
| The email editor | `EMAIL_CHAT_SYSTEM` in `chat.ts` | New email, change or question; when to go ahead and when to ask; facts; voice; one worked example; how to reply |
| Rewriting a template | `REWRITE_SYSTEM` in `gallery/rewrite.ts` | Writing each slot from what the business does |
| Planning several emails | `SERIES_SYSTEM` in `series.ts` | One job for each email, with a brief someone else could write from |
| A workflow from words | `AUTOMATION_SYSTEM` in `src/lib/workflows/fromWords.ts` | The same writing and series skills |
| Tia's chat | `SYSTEM` in `src/lib/agent/agent.ts` | Look things up, make a first draft, and pass the whole brief to the email writer, which can't see the chat |

After changing a skill, run `node scripts/writing-skills.mjs`. `tests/writingSkills.test.ts`, `tests/emailSkills.test.ts` and `tests/emailPlaybooks.test.ts` cover the rest.

## Making her better

1. **Start from a real email that came out wrong.** Add what the person asked for to `scripts/email-writer/briefs.ts`, along with the details a good answer has to use.
2. **Run the check.** Tia writes every brief, each email gets a score out of 100, and its pictures are saved.

   ```bash
   ANTHROPIC_API_KEY=... node --conditions=react-server scripts/email-writer-check.ts
   ```

3. **Fix one thing.** Words go in the writing skill, choices in the design skill, one kind of email in its playbook, looks in the kit, and anything that must never happen goes in a check in code.
4. **Run it again** and keep the change if the score holds or goes up and the pictures look better.

`--samples` draws and scores six emails written by hand. It needs no key and costs nothing.

### The score
Ten checks, 10 points each, worked out in code with no AI (`scripts/email-writer/score.ts`): the subject fits, the preview text adds something, nothing is made up, the real details are used, it reads like a person, the length suits it, there's one clear step, the title is short, the layout suits the message, and the design check passes. A score can't tell you an email is lovely, so look at the pictures too.

### Next
- Learn from what people change. Versions already keep the email before and after, so the words teams cut most can become new lines in the skill.
- Learn from results: which subjects and layouts get clicks, once there are enough sends to tell.

## Where the ideas come from

| Repo | License | Used for |
|---|---|---|
| github.com/coreyhaines31/marketingskills | MIT | Writing, series and playbooks, in our own words |
| github.com/resend/react-email | MIT | Style ideas from its example emails. No code copied |
| github.com/hteumeuleu/caniemail | MIT | What each mail app can show |
| github.com/hteumeuleu/email-bugs | No text used | Known mail app bugs, to look things up |

Rounded corners show as square ones in Outlook on Windows. The emails still read fine there.

## Running cost

The instructions, skills, part list, photo list and playbook names add about 5,000 tokens to each call over the old writer. They're the same every time, so most calls read them from the cache. A new email also opens a playbook, which is one more short step of about 300 to 600 tokens. The conversation is cached between steps, which wins some of that back. With Sonnet 5.5 at $2 per million input tokens (check), that's $0.004 to $0.02 more for each thing someone asks Tia to do to an email.

At 40 of those a team each month (an estimate):

| Stage | Teams | Added a month |
|---|---|---|
| Beta | 50 | about $8 to $40 |
| Growth | 500 | about $80 to $400 |

A full run of the writer check is 10 emails, about $1 (check). Nothing runs it on its own.
