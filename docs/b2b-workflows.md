# Complete B2B workflows

**25 December 2026.** Built: 28, for six kinds of company and for any B2B team. A team picks a workflow, sets a style, a
calendar and an owner, and gets every form and email as drafts, with a checklist to go live.

| Workflow | For | Starts with | Emails | Ends on |
|---|---|---|---|---|
| Demo for a buying committee | Software companies | Demo for a buying committee (form) | 4 | A booking |
| Trial to paid | Software companies | Free trial sign-up (form) | 4 | A Stripe payment |
| Contract renewal | Software companies | List "Renewals in 90 days", or the API event `renewal.due` | 3 | A booking |
| First 60 days as a customer | Software companies | List "New customers", or the API event `customer.created` | 4 | Its last step |
| Falling usage recovery | Software companies | The API event `usage.dropped`, or list "Falling usage" | 3 | A booking |
| Failed payment recovery | Software companies | The API event `payment.failed`, or list "Failed payments" | 3 | A Stripe payment |
| Canceled customer return | Software companies | The API event `subscription.canceled`, or list "Canceled customers" | 3 | A booking or a payment |
| Audit request | Agencies | LinkedIn ads audit request (form) | 3 | A booking |
| Retainer inquiry to proposal | Agencies | Monthly retainer inquiry (form) | 4 | A booking |
| New client kickoff | Agencies | List "New clients", or the API event `client.signed` | 4 | Its last step |
| Finished project to testimonial | Agencies | List "Finished projects", or the API event `project.completed` | 4, 3 to each person | Its last step |
| Price calculator to quote | Agencies | Website cost calculator (form) | 3 | A booking |
| Fractional CFO inquiry | Consulting firms | Fractional CFO inquiry (form) | 3 | A booking |
| Scorecard results to a call | Consulting firms | Founder dependency scorecard (form) | 4, 3 to each person | A booking |
| Past client check-in | Consulting firms | List "Past clients" | 3 | A booking |
| Proposal awaiting signature | Consulting firms | List "Proposals sent", or the API event `proposal.sent` | 3 | A booking |
| Switching IT provider | IT and security providers | Managed IT transition inquiry (form) | 3 | A booking |
| SOC 2 preparation | IT and security providers | SOC 2 preparation inquiry (form) | 3 | A booking |
| Downtime cost to assessment | IT and security providers | Downtime cost calculator (form) | 3 | A booking |
| Quote request to first order | Manufacturers | Request for quote (form) | 4 | A booking |
| Placement check-ins | Recruiting firms | List "New placements", or the API event `placement.started` | 4 | Its last step |
| Webinar sign-up to meeting | Any B2B team | Product webinar registration (form) | 5, 4 to each person | A booking |
| Guide download to first call | Any B2B team | Content download (form) | 5, 4 to each person | A booking |
| Trade show leads | Any B2B team | Trade show lead capture (form) | 4, 3 to each person | A booking |
| After the sales call | Any B2B team | List "Sales calls", or the API event `call.completed` | 4 | A booking |
| Missed meeting rebooking | Any B2B team | List "Missed meetings", or the API event `meeting.missed` | 3 | A booking |
| Lost deal return | Any B2B team | List "Lost deals", or the API event `deal.lost` | 3 | A booking |
| Overdue invoice | Any B2B team | List "Overdue invoices", or the API event `invoice.overdue` | 4 | A Stripe payment |

Nine of them open a second form from an email: the trial results review, the renewal check-in, the client intake, the
client referral, the onboarding survey, the product feedback, the churn survey, the client score and the win and loss
interview.

## What the person does

1. **Emails › Workflows › New workflow › Complete workflows**, with a filter by industry. Up to four steps (`RecipeSetup.tsx`), each with a live picture:
   - **Style**: one of 54, or their own brand. The form and the emails wear the same one.
   - **Start**: a contact list or an API event, on the workflows that offer both.
   - **Booking calendar**: a link or an embed code, or nothing for now. It goes on the form's thank-you and behind every
     calendar button in the emails. Some also ask for one page of the team's own, named for what it is (`address` in the recipe): Trial to paid for
     the product, Failed payment recovery for billing, Webinar for the page people join on, Guide for the file, and
     Overdue invoice for the payment page. They can't do without it.
   - **Lead owner**: a team member, or the routing rules when there are any. They get the alerts.
2. **Create workflow** makes the draft forms, the list if there's none by that name, and a draft workflow
   (`/api/workflows/recipe`). If any part fails, the parts already made are removed. Nothing sends.
3. **The checklist** (`Checklist.tsx`, the editor's first tab) lists what's left, each with the control that settles it:
   the words in `[brackets]`, the calendar, the form, the list or API event, the forms the emails open, the sender,
   alerts, and a test of every email. It reads the draft
   itself, so it's right after any edit and works for a workflow made from nothing. A calendar added here goes into the
   emails and onto the draft form's thank-you; a form already published says it has none, with a button to open it.
4. **Publish.** It's refused while a `[bracket]` or an empty button link is left, or while a form the emails open isn't
   live (`formLinks.ts`).

## How each one starts

- **A form**: an answer starts it, and the form's consent covers the emails.
- **A list**: a contact added after publishing starts it. Contacts already on the list don't.
- **An API event**: the team's own system sends it for a contact (`POST /api/v1/events`).
- **Consent.** Claritia sends these emails only to a contact who agreed, who was imported as an existing customer, or
  who is in the US. The others still start and still cause the alerts, and `email_guard` holds their emails ("No consent").
  The checklist counts them on the list.
- **Trial to paid starts from the trial form, not from a sign-up in Clerk, Auth0 or Supabase**: those carry no consent,
  so most of the emails would never go.
- Most of the list and event ones can start again for the same contact: a missed meeting after 14 days, a failed payment
  after 20, a webinar after 14, an overdue invoice after 25, a proposal, a sales call or a
  guide after 30, a finished project after 60, falling usage after 90, a placement after 90, a cancellation or a lost deal after
  180, a renewal after 300.
- **Claritia doesn't notice a failed payment, a cancellation, falling usage or a missed meeting on its own.** The team's
  system sends the event, or someone adds the contact to the list.

## When the follow-ups stop

`stopOn` in the body names what ends it: `booked`, `paid`, or nothing. The team can stop any of them for a contact
(migration 238; `paid` is 243).

| Signal | From |
|---|---|
| A time booked on the form's thank-you | Calendly, Cal.com and HubSpot Meetings tell the page (`saysBooked`, `src/lib/studio/calendar.ts`) |
| A time booked from an email | The button opens `/m/<token>`, the same calendar on our page, which hears it the same way |
| A payment (`paid`) | Stripe, connected in Apps: a payment above zero since the contact started. A free checkout doesn't count |
| The team | Slack alert, the contact's panel |
| Another system | `POST /api/v1/workflows/stop` |

- **Google Calendar, Microsoft Bookings, SavvyCal and the rest can't say a time was booked.** The setup says so, and the
  team stops the follow-ups by hand or through the API.
- **A booked setup call doesn't end a trial.** The person hasn't bought yet.
- **A trial paid outside Stripe** goes on until the team or the API stops it.
- **A signed proposal doesn't stop its emails by itself**, unless the client also books a time. The team or the API does.
- **A reply to an email doesn't stop them.** Claritia doesn't read inboxes.
- A booking is the event `lead.booked`, not `meeting.booked`: that one is a meeting made in Claritia, and goes to
  customers' webhooks and Salesforce.
- `followup_stop` ends waiting runs in one transaction and takes back emails that haven't gone. A run a worker holds at
  that moment asks `workflow_stopped` right before each email or wait. Races, crashes and repeats: `tests/pg/followupStops.pg.ts`.
- An alert comes before the first email in every recipe. Someone who books at once gets no email, and the lead owner
  still hears (a test holds every recipe to this).

## Around an event's date

Webinar sign-up to meeting counts from the day of the webinar, not from the sign-up. The checklist's **Event date** sets
every wait and every email's wording at once (`setEventDate`, `blanks.ts`), and it can't be published without one.

- The reminder goes at 9:00 AM the day before. Someone who signs up after that, or whose run was held past it, misses the
  reminder and still gets everything after it, once (`late: "skip"` on the wait, `tooLate` in
  `worker-intel/jobs/workflows.ts`, `tests/pg/workflows.pg.ts`).
- A wait set by hand for an event can do either, under **Late contacts**: End the workflow, or Skip the next email.
- One workflow is one event. For the next webinar, copy it and pick the new date.

## Branches on an answer

A guide that buyers ask for gets a comparison checklist in place of a customer story. A website estimate over $20,000 has
its own alert; the server works the total out from the answers and never reads the one the browser sends. Someone who's
already a customer gets a way to use what the webinar showed, not a sales call. Trade show leads reads how soon the visitor plans to buy. Finished project to testimonial starts from a list, so it reads
the contact's latest answers, which its own first email asks for: 9 or 10 gets the request for a quote, 6 or below brings
an alert, and everyone from 0 to 8 or with no score gets the closing review (`tests/pg/recipeStarts.pg.ts`). A different
form filled in between, without a score, counts as no score.

## Lead alerts

By Slack when it's connected; the checklist offers it to owners. Without Slack, by email, through the form's own
notification, so nobody gets two for one answer. A workflow with no form sends the alert email itself, once, also after a
worker dies halfway or the mail provider says not now (`tests/pg/recipeStarts.pg.ts`).

## Email tone

Warm and professional, by `.claude/skills/warm-writing`. Audited 25 December 2026: the 75 emails there were then, and the
five simple workflow templates (`src/lib/workflows/templates.ts`). The 25 since were written to the same rules, and the two
blind readers below haven't read them.

- **Start on the reader's side**: a thank-you for the exact thing, or what they get, before what we want.
- **A reason beside each request**, and an easy no. "A one-number reply is enough, and any of the three is fine."
- **Contractions**, "Hi", and no form-letter lines: no "Final notice", "no action is needed" or "we will close your request".
- **Only what the trigger proves.** No "I noticed", no praise for answers nobody has read, no guess about where they went.
- **A name on a hard moment.** Falling usage, a cancellation, the last note on a proposal and a lost deal are signed
  `[Your name]`, `[Your role]`: one blank each in the checklist.

Two blind readers compared the old and new version of every email. New was warmer in 72 and 70 of 75, with the rest ties, and clearer
in 19 and 21, with 3 and 4 for the old. The lines they marked, and the emails where the old was clearer, were rewritten after.
`tests/recipes.test.ts` holds every email to the tone, along with the word check Tia uses (`review.ts`). The words add nothing to the
monthly bill, at Beta or at Growth.

## Email design

Each email is built from two sets of parts, all made of ordinary blocks that stay editable and wear the brand's own colors:
`src/lib/design/email/gallery/kit.ts` (shared with the 112 email templates) and `scenes.ts` beside it, for these workflows:

- **Openings**: `cover` (the brand's color, the step and a wide photo), `half` (the color beside a tall photo) and `mast`
  with `open` (a plain page and a headline in two colors). Emails in a row never open the same way.
- **Bodies**: `card` (a small window with a status, one large value and its lines), `tiles`, `timeline`, `compare`,
  `plans`, `beside` (a photo with words), `pull` (one large sentence) and `stages` (where the person is on the way).
- **Ending**: `finish`, the brand's color again with the step.

Tall photos are cut from Tia's own photos, 440 by 520, in `public/email/photos`, and served by the app (`tallPhoto` in
`recipes/photos.ts`). Never call someone in a photo the team's contact. Columns take no margins on phones, so the room
between a photo and its words is a narrow column with a spacer.

## Adding one

A recipe is a file in `src/lib/workflows/recipes` (`types.ts` says what it holds) and a line in `index.ts`.
`tests/recipes.test.ts` fails until every part is right: the form exists and asks what the steps read, each email passes
the design check in all 54 styles and a plain brand in light and dark, no text is empty or unfinished, the alert comes
first, and it can go live once its blanks are filled.

A style is **written into** the emails (`wear.ts`): editing one later never depends on the style list. "Your brand"
writes nothing, so those emails follow the brand kit.

## On the website

Each workflow has its own page at tryclaritia.com/workflow-templates, with its form, every email and its schedule. After
adding or changing one, write the website's copy from the app, then build the pages there (its `AGENTS.md`):

    node --conditions=react-server scripts/export-workflows.ts ../claritia-site

The website's Build it in your brand opens the workflow here with the visitor's brand (`docs/signup.md`).

## Not checked

- **A real booking on Calendly, Cal.com or HubSpot.** Checked with stand-ins that send the same message. Calendly
  documents `calendly.event_scheduled`; HubSpot's `meetingBookSucceeded` is from its community, not its docs. Before
  release, book one real time on each and see the contact's follow-ups end (check).
- **A real payment from Stripe**, and a real alert in Slack. Checked with stored events and a stand-in mailer.
- Outside the US, the later emails go only to people who agreed to marketing emails.

## Not built

Newer versions of the older templates, and Tia rewriting the words for the team. SOC 2 preparation sends everyone the
same emails, however close their date: a condition can't compare dates.

## What it costs to run

At three workflows for each team, 50 people a month through each: 4 emails for each person at most, and one or two alerts
to the team. None stop early. More workflows to pick from cost nothing until a team uses one.

| | Beta (50 teams) | Growth (500 teams) |
|---|---|---|
| Emails: up to 45,000 and 450,000 a month at $0.90 per 1,000 (check) | about $41 | about $405 |
| Database: a few rows for each person | under $1 | under $5 |
| Claude: using one calls no model | $0 | $0 |
| Slack, Stripe, and each team's own calendar | $0 | $0 |
| **Total** | **under $42 a month** | **under $410 a month** |

The emails count toward each team's plan, like any other.
