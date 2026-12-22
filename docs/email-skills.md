# Tia's email skills

How Tia writes emails that look designed and sound like the team, and how we make her better.

## What she works with

| Piece | Where | What it does |
|---|---|---|
| Parts | `src/lib/design/email/gallery/kit.ts`, `compose.ts` | 22 kinds of part, from a big opening to a chart. She picks parts and writes the words. The kit draws them in the brand's look, the same way it draws the 112 templates |
| Email writing | `.claude/skills/email-writing/SKILL.md` | Subject, preview text, body, button, and what makes an email sound machine-made |
| Series | `.claude/skills/email-writing/series.md` | What each email in a set is for, and how many |
| Email design | `.claude/skills/email-design/SKILL.md` | Which parts suit which message, their order, titles and photos |
| Checks | `compose.ts`, `chat.ts` | An outline that breaks a rule goes back to her with the reason. Numbers and days nobody gave go back by name, so she can put a blank like `[price]` there. An email with a blank left in it can't be sent |

She reads both skills whenever she writes or changes an email. The writing skill also goes along when she rewrites a template, and the series page when she plans several emails. The brand's voice wins over the skills.

After changing a skill, run `node scripts/writing-skills.mjs`. `tests/writingSkills.test.ts` and `tests/emailSkills.test.ts` cover the rest.

## Making her better

1. **Start from a real email that came out wrong.** Add what the person asked for to `scripts/email-writer/briefs.ts`, along with the details a good answer has to use.
2. **Run the check.** Tia writes every brief, each email gets a score out of 100, and its pictures are saved.

   ```bash
   ANTHROPIC_API_KEY=... node --conditions=react-server scripts/email-writer-check.ts
   ```

3. **Fix one thing.** Words go in the writing skill, choices in the design skill, looks in the kit, and anything that must never happen goes in a check in code.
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
| github.com/coreyhaines31/marketingskills | MIT | Writing and series, in our own words |
| github.com/resend/react-email | MIT | Style ideas from its example emails. No code copied |
| github.com/hteumeuleu/caniemail | MIT | What each mail app can show |
| github.com/hteumeuleu/email-bugs | No text used | Known mail app bugs, to look things up |

Rounded corners show as square ones in Outlook on Windows. The emails still read fine there.

## Running cost

The skills, the longer part list and the photo list add about 3,000 tokens to each call. They're the same every time, so most calls read them from the cache. With Sonnet 5.5 at $2 per million input tokens (check), that's $0.002 to $0.01 more for each thing someone asks Tia to do to an email.

At 40 of those a team each month (an estimate):

| Stage | Teams | Added a month |
|---|---|---|
| Beta | 50 | about $4 to $20 |
| Growth | 500 | about $40 to $200 |

A full run of the writer check is 10 emails, about $1 (check). Nothing runs it on its own.
