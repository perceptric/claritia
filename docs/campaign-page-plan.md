# A campaign's own page

Email › Campaigns opens each campaign on its own page, laid out like Conversion's: the name with its status, Send test
and Send (or Schedule) on the right, and four tabs, each with its own address (`/emails/campaigns/<id>/<tab>`). A draft
opens on Overview and a sent email on Performance. The demo is the Campaign page of the redesign canvas.

Code: `src/components/app/emails/campaign/` (`CampaignPage.tsx` is the shell, one file per tab, `ready.ts` the checks),
`supabase/migrations/211_campaign_page.sql`, `tests/pg/campaignPage.pg.ts`.

## 1. Overview

Every setting of the draft, saved on the draft as it's made (`emails.setup`, `email_setup_save`), in one column of
labeled rows, with a Ready to send card on the right:

- **Schedule**: Send now, at a set time, Intelligent Send or Gradual Send.
- **Recipients**: the rule's conditions as lines, how many get it right now and why the rest don't, and Edit filter.
  Everyone when there's no rule.
- **Subject** and **Preview text**, with merge values, and the A/B test.
- **From**: the name, the address on a verified domain, and the reply-to (same as from, or another address).
- **Delivery**: Important email (not marketing: no topic, consent or sending limits, and still never to an
  unsubscribed, bounced or blocked address), Skip sending limits (the frequency cap and quiet hours), and the topic.
- **Link tags**: the UTM source, medium and campaign for this email, over Settings › Sending's.
- **Copy your team**: people on the team who get a copy when it sends.

The subject and preview text save with the blocks (`email_draft_save`). Nothing in setup changes once the email leaves
the drafts.

## 2. Recipients filter

Edit filter opens a dialog like Conversion's. Left: groups of conditions (All of these or Any of these, and Leave
these out), Add condition, Add group, and Tia's box, where a sentence becomes conditions. Right: Add a condition, in
three groups:

- Person: Field, Tag, Country, Added.
- Belongs to: List, Segment, Workflow.
- Did something: Any email, One email, Form fill, Meeting, API event.

The rule is the segment rule of 202 with the new kinds; the database checks it from the same whitelist
(`audience_rule_cond`). A segment's own rule can't name another segment, so rules never loop. Any email now counts every
campaign, not only newsletter posts.

## 3. Design

Replaced: Design now opens the full-window editor (`docs/email-editor-framer.md` section 5), with Tia in its left
panel. The chat beside the email described here is gone.

Tia's chat on the left, like Omniscient's Studio, and the email on the right on a gray well, as it arrives, with
Computer and Phone. A click on a part of the email puts it in the message box as a chip, and Tia changes only what's
picked. Suggestions sit over the box. Undo puts back the last change. Open full editor opens the canvas. Tia's turns go
through `/api/email/chat`, the canvas's call.

## 4. Performance and Recipients

Performance: the numbers (sent, delivered, opened, clicked, unsubscribed, booked), opens and clicks by the hour over the
first 48 hours (`email_campaign_timeline`), link clicks, the A/B test, and who booked or filled a form.

Recipients: each person with their status, when they opened and clicked, and their clicks, with tabs by status, a
search, and Save as list (`email_campaign_people`).

## 5. Sending

Send saves what's left, asks once with the count, and runs `/api/emails/send` with `setup: true`: the route reads who
gets it, the topic, Important email and the copies from the saved settings. `email_campaign_send` takes the rule (or
everyone), freezes the audience and queues it in one transaction, and queues each copy as a test email at the send
time. A retried send answers what the first queued, with no second copy. `email_guard` skips the cap and quiet hours
for Skip sending limits; `email_link_tags` takes the email's own tags first.

## 6. Running cost

No new servers or services. Tia in Design uses the canvas's call (Claude Sonnet 5.5 at $2 a million input and $10 a
million output tokens, cached input at a tenth; all "check"): about $0.04 a turn. The filter's Tia box is one short call
of about 1,500 input and 300 output tokens: about $0.006.

| | Beta (50 teams) | Growth (500 teams) |
| --- | --- | --- |
| Claude, Design turns (40 a team a month at $0.04) | about $80 (check) | about $800 (check) |
| Claude, filter sentences (20 a team a month at $0.006) | about $6 (check) | about $60 (check) |
| Database (settings and rules, a few KB a campaign) | $0 | about $1 (check) |
| Servers | $0 | $0 |
| **Total added** | **about $86 a month (check)** | **about $861 a month (check)** |
