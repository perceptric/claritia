# How Tia works in a campaign

A plan for two things: emails from Tia that look as good as the finished workflows, and a campaign page where her work has one clear place.

## What was wrong

| What you saw | Why |
|---|---|
| Plain emails: a flat blue opening, text, numbers | She had about 21 simple parts. The 28 finished workflows used better ones she couldn't reach |
| A blue logo on a blue opening | Nothing checked the logo against the color behind it |
| Two buttons with no link | Nothing made her set one, and nothing told the person |
| Three emails written, still "0 of 8 ready" | An email she wrote was never tied to its piece on the calendar |
| A wall of text with stars and dashes | Her note went on the page exactly as she typed it |
| Everything on one screen | The same work showed in the note, in the pieces and in the tasks |

## The rule

**A piece is the work. A task is how it gets done.** The page shows a piece once, at the step it's on.

| Step | What the page shows | Who acts |
|---|---|---|
| Planned | Date, kind, name and Write | You |
| Tia is writing | Her face and "Tia is writing" | Tia |
| Tia is stuck | What she needs, and Help Tia | You |
| Draft to review | A small picture of the email, what to check, Change and Approve | You |
| Approved | Under Coming up, with Schedule | You |
| Scheduled, then sent | The date, then Results | Claritia |

## Where Tia fits

1. **Plan.** You describe the campaign in chat. She writes the brief and puts the pieces on the calendar.
2. **Write.** Write or Write all gives her one task per piece. Each comes back on its own, so one that gets stuck doesn't hold up the rest. Pressing twice never makes two.
3. **Hand back.** Each draft goes on its own piece. Her note is one sentence and up to three things to check.
4. **Review.** One card on the Overview holds everything she wrote. Approving the last draft of a task finishes the task.
5. **Schedule.** Nothing goes out until you approve it and schedule it.

## How she writes an email now

1. She reads the brief, the campaign, the emails before and after this one, and how the last six were laid out, so a set doesn't look the same three times.
2. She opens one or two finished emails from the 28 workflows, picks what suits this message, and writes her own words. Sentences copied from them are sent back to her.
3. She builds from the richer parts: openings with a photo, tiles, a timeline, a card, a comparison, plans, stages and a large quote.
4. The email is checked before you see it. An image logo on a color gets a light plate. A button with no link is named, so it can go in the things to check. A weak layout goes back to her once.

## Built

- The email method above (`src/lib/design/email`, `docs/email-skills.md`).
- Drafts tied to their pieces, for emails, forms and social posts (`src/lib/campaigns/pieceLink.ts`). Older drafts are tied up by migration 247, only when the name fits one piece and no other. Tasks from before we kept what she made are read from her note.
- One task per piece (`writePieces` in `src/lib/campaigns/server.ts`).
- Tia's card, the new counts and "Tia is writing" (`src/lib/campaigns/tiaWork.ts`, `TiaWork.tsx`, `Agenda.tsx`).
- Try again on a task she's stuck on. Moving one back to To do starts her again too.
- The brief is a card of short named lines, with Edit (`BriefCard.tsx`).
- Teammates show with the photo of the account they sign in with, or a plain figure. No initials.

## Proposed, not built

**Five tabs in place of seven.** Overview, Work, Calendar, Docs and Results. Work holds Tasks and Pieces in one list, because each piece now has its task. Activity moves to the ⋯ menu. It changes where people find things, so it's a separate choice.

**Redo in one tap.** On each draft: shorter, warmer, another layout. Today Change opens the chat.

**Learning from edits.** When a team keeps cutting the same thing, Tia suggests a note for next time.

## Running cost

No new server or service. The cost is Claude tokens (Sonnet 5.5 at $2 in and $10 out per million, check).

- **Better emails.** The new parts and the list of finished emails add about 4,000 tokens, the same every time, so most calls read them from the cache. A new email also opens one or two finished emails. That adds about $0.001 to $0.015 an email (check).
- **One task per piece.** Each piece starts its own run in place of a turn in one long chat. That's about $0.02 more a piece (an estimate, not measured).

With 8 pieces in a campaign:

| Stage | Teams | 4 campaigns a team each month | 20 campaigns a team each month |
|---|---|---|---|
| Beta | 50 | about $35 to $55 | about $170 to $280 |
| Growth | 500 | about $350 to $550 | about $1,700 to $2,800 |

The page looks again every 8 seconds while Tia is at work and the tab is open. That's a few small database reads, and $0.

## Not checked yet

Tia hasn't written with the new method live, because this was built without an API key. The nine sample emails were outlined by hand from her new parts, then drawn and scored by the same code she uses. After release, run the writer check (`docs/email-skills.md`), about $2 (check).
