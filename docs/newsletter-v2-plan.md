# Newsletters v2: plan

Version 1 (`docs/newsletter-plan.md`, 178 to 181) works end to end, but the screens read as a template: four equal
number cards, an empty chart, a wall of code, a settings panel with no padding. This plan fixes the look first (W1),
then adds what Audienceful's help center shows people use (W2, W3). Sources: the design review of 12 December 2026
(screens from `scripts/newsletters-check.ts`), the UI and UX skills (ui-review, ui-compare, dashboard-layout,
data-display, ui-polish, frontend-design, a11y-enforcer, surfaces, typography, interactions, ux-copy), and 16
Audienceful help articles. `docs/brand.md` still sets the look: Inter, the gray shell, pills, ring shadows, green as
the one signal.

## 1. Who uses it and what they come for

The owner of a small team, once or twice a week, on a laptop, sometimes a phone. They come to answer:

1. How many people get my newsletter, and is that going up? Then: share the signup form.
2. How did my last issue do? Then: open it, or send it again to people who didn't open it.
3. What do I do next? Then: write the next issue.
4. Is my signup working, and is anyone stuck at confirm? Then: fix the form, or resend the confirm email.

Every part of the page answers one of these, in this order. Anything that answers none of them goes.

## 2. How Audienceful builds the same moments (what we take, what we don't)

| Moment | Audienceful | Claritia v1 | v2 |
| --- | --- | --- | --- |
| A newsletter | "Publication": a name, a description, whether new contacts join by default, and whether it shows on the preference page | Topic plus web address, logo and description | Add "Show on the preference page" |
| Archive | Off, Hosted or Headless. One page per send, a noindex option, an RSS feed, an optional signup box, a custom domain | Hosted or off, with a signup box | Add "Hide from search engines", RSS, and later a custom domain |
| Signup forms | Embed or popup from the Forms tab. Templates, fields on or off, success message or redirect, auto-tag. Popup triggers: right away, after a delay, on scroll, after N pages, on exit | Embed snippet and POST address. Popups through Forms | "After signup": show a message or go to a page. Typo fixes. The embed stays a snippet; Forms keeps popups |
| Double opt-in | Per form. Confirm email text edited in Settings. The "Unconfirmed" status is shown | Per newsletter, fixed text, no count | Edit the confirm email text, show the Unconfirmed count, add Resend |
| Bot signups | Hidden field, DNS check, throwaway domains blocked, typos fixed ("gmial.com" to "gmail.com") | All of that except typo fixes | Add "Did you mean gmail.com?" |
| Welcome | An automation started by "subscribes via any source", with sending days | A draft workflow on the list | Show its email's opens on the page, and turn it on from there |
| Preview and test | Desktop, phone, light and dark. Link checker. Test to up to 5 addresses | On the canvas: send test to yourself | Add a link checker and up to 5 test addresses before Send |
| Send report | Overview (delivered, opens, clicks, unsubscribes, spam, bounces). A graph, top links, top places. Each number opens the event list, filtered, with CSV export. Bot opens flagged | One row of numbers per issue | An issue report page (W2.4) |
| Resend to non-openers | A segment on "did not open this email" | No | "Send to people who didn't open" on each issue |
| Statuses | Active, Cleaned, Unsubscribed, Bounced, Unconfirmed | Subscribed or unsubscribed, plus list checks | Show Unconfirmed on the newsletter |

We leave out: emoji per publication (no emoji in the brand), Headless mode until someone asks, and revenue (no
Stripe or Shopify tie-in yet; see the gaps list from 11 December).

## 3. W1: fix the look (no new features)

### 3.1 The newsletter page

```
+--------------------------------------------------------------------------------------------+
| Newsletters / Field Notes                                [View archive] [Settings] (New issue) |
+--------------------------------------------------------------------------------------------+
|  1,284 subscribers                                                                         |
|  42 joined and 6 left in the last 90 days                         [90 days | 12 months]    |
|  +----------------------------------------------------------+  +-------------------------+ |
|  |  line of subscribers by day, light baseline, hover shows  |  | Where they came from    | |
|  |  "Dec 3: 1,240", start and end count labeled at the ends  |  | Archive page  ====  21  | |
|  +----------------------------------------------------------+  | Signup form   ==    14  | |
|                                                                | Forms         =      7  | |
|                                                                +-------------------------+ |
|  Issues                                                      [Best | Newest]               |
|  +--------------------------------------------------------------------------------------+ |
|  | Issue                       Sent    Opened   Clicked   Joined   Left   On archive     | |
|  | Spring at the farm  Dec 12  1,240    52.1%     8.4%       +6     -1   Shown  (o)      | |
|  +--------------------------------------------------------------------------------------+ |
|  +-------------------------------------------+  +---------------------------------------+ |
|  | Grow your list                            |  | Welcome email                          | |
|  | Archive  tryclaritia.com/n/field-notes [Copy] | Live   "Welcome to Field Notes"  58% opened | |
|  | Signup form for your site   [Copy code]   |  |                                 [Open] | |
|  | API address                  [Copy]       |  +---------------------------------------+ |
|  | Show code (folded)                        |                                           |
|  +-------------------------------------------+                                           |
+--------------------------------------------------------------------------------------------+
```

- **One number row, not four cards.** Subscribers is the page's one big number (30px, tabular). Joined and left go
  in a sentence under it, with their period. The issue count goes in the Issues heading ("Issues 12").
- **Chart.**
  - It shows only with 7 or more days of data; before that, the number row stands alone.
  - A line in `signal`, with a hairline baseline in `line` and no grid.
  - The start and end counts sit at the ends, and hovering shows the day and its count. Arrow keys step through the
    days with the same readout.
  - A visually hidden summary ("1,284 subscribers, up 36 in 90 days") is there for screen readers.
  - 90 days or 12 months (`Segmented`). No y-axis, so no number is guessed from a tick.
- **Issues table.**
  - Numbers right-aligned with tabular figures. Joined in `sage` with a +, left with a −; color is never the only
    sign.
  - The archive switch gets a word beside it: "Shown" or "Hidden".
  - Dates move from `text-faint` (2.5:1, fails) to `text-muted` (4.7:1).
  - A row opens the issue's report (W2.4).
  - On a phone the table scrolls inside its own box, and the Issue column stays fixed on the left.
- **Grow your list.** These are the things people copy: the archive link, the embed code and the POST address, each
  on its own row with Copy. The code is folded under "Show code" in a mono box. Copy confirms with a toast: "Copied".
- **Welcome email** is one row: its status tag, its email's subject, its open rate, Open. With none: "Send a welcome
  email to each new subscriber" and Add. The card takes its own height and never stretches to its neighbor.
- **Header.** "View archive" becomes a ghost `Button` that opens the archive in a new tab, the same size as Settings.
  New issue stays the one dark pill.

### 3.2 First use (no subscribers and no sent issue)

The chart, the sources and the table are hidden. In their place is one card, "Get started", with three steps in
order. This is a real sequence, so the steps are numbered:

1. Share your signup form: Copy link, Copy code.
2. Send a welcome email: Add.
3. Write your first issue: New issue.

Each step shows a check once it's done. The card goes away for good when the first issue is sent. This follows the
rule for a part that's empty on a screen with other content: one short line and its button, never a drawing.

### 3.3 The Newsletters list

The cards keep the logo (or the first letter on `paper-deep`), the name and one line of numbers: "1,284
subscribers, last issue Dec 12". Hovering raises the card to `shadow-hover`, and clicking scales it to 0.96 (the
`press` class). A long name wraps and is never cut.

### 3.4 Settings

- A `Sheet` with the padding every other sheet in the app has. Fields are in three groups, each with a 13px heading:
  - **Basics:** name, web address, description, logo.
  - **Archive:** public archive, hide from search engines, RSS.
  - **Signup:** double opt-in, confirm email text, after signup.
- **Logo** is an upload, using the file storage Brand uses; "Logo address" goes away.
- **Web address** shows the full link as you type, `app.tryclaritia.com/n/field-notes`, under the field in
  `text-muted`.
- **Footer.** "Remove newsletter" sits on the left as a plain button and Save on the right. Remove asks "Remove
  Field Notes as a newsletter?" with "Its archive goes offline. Subscribers and sent issues stay.", and the buttons
  "Remove newsletter" and "Keep it".

### 3.5 Public pages (archive, issue, signup and confirm messages)

They follow the customer's newsletter, not Claritia's app. They use Inter, white, with one column, 600px for the
issue and 640px for the home.

- **Issue page:** a slim top line with the logo and name (linking home) and the date on the right. Then the issue as
  sent, centered. Then a light subscribe card ("Get the next issue", email, Subscribe) and "More issues". The heavy
  gray bands go.
- **Home:** the logo at 56px, the name, the description, then the subscribe box. Issues show as rows with subject,
  preheader and date, with a hairline between them, and no card around each.
- **Message pages** ("Check your inbox", "You're subscribed", "Confirm your subscription", "This link isn't valid"):
  each shows the newsletter's logo and name at the top, so people know what they joined. One message, one button.
- **Dark mode** follows the reader's system on home and message pages. The issue itself stays as the email was
  designed.

### 3.6 Checks for W1

- `scripts/newsletters-check.ts` covers:
  - each width: 375, 768, 1280 and 1440;
  - light, and dark switched on the way the app's own moon button does it (the v1 check never really reached dark);
  - keyboard only: Tab through the header, the table switches, Copy, and Settings open and closed with focus
    returning to Settings;
  - the first-use card and the chart's hover and arrow-key readout.
- Screens are saved and looked at, not only asserted.
- Contrast: every text color on the page is 4.5:1 or more in both themes; chart marks are 3:1 or more.
- `tests/overflow.test.ts` passes, and the spill check runs at each width.

## 4. W2: what people use on Audienceful that we lack

### 4.1 Archive settings

- **Hide from search engines** adds `noindex` to the home and every issue, and leaves the issue out of the sitemap.
  Off by default.
- **RSS** at `/n/<slug>/rss.xml` holds the last 50 issues, each with its subject, link, date and description.
- **Sitemap** at `/n/<slug>/sitemap.xml`.

### 4.2 Signup

- **After signup:** show a message (the text can be edited) or go to a page (an https address). This is for the
  embed and the archive box.
- **Typo fixes:** when the domain is a known misspelling (`typoFix`, from the list checks), the reply is
  "Did you mean ana@gmail.com?" with a button that sends the fixed address. Nothing is subscribed until then.
- **Confirm email:** edit its subject and text in Settings › Signup, with a preview. It keeps one button and no
  tracking.
- **Unconfirmed:**
  - The newsletter page shows "14 waiting to confirm" under the subscriber count when there are any.
  - "Resend" sends the confirm email again, once, to people waiting more than a day and less than a week.

### 4.3 Preference page

- One page per workspace at `/p/<token>`, opened from the footer's "Manage what you get". It lists every newsletter
  with "Show on the preference page" on, each with a switch, plus "Unsubscribe from everything".
- **One-click unsubscribe** (the mail app's button, RFC 8058) stays as it is: inbox providers require it.
- **Settings:** the headline, the intro, the logo, and the accent color (from the brand kit).

### 4.4 Issue report (one page per sent issue, `/emails/newsletters/<id>/issues/<email>`)

- **Overview:**
  - Delivered, Opened, Clicked, Unsubscribed, Marked as spam and Bounced. Each is a count with its rate, rates
    counted by people. A click on one opens Activity, filtered to it.
  - A line of opens and clicks over the first 7 days.
  - Top links (from 174) and top countries.
  - Click-to-open rate, and opens from bots (Apple Mail privacy and scanners) shown apart.
- **Activity:**
  - One row per event: person, what happened (with the link for clicks), time.
  - Filter by event, link and country, and search by email. Active filters show as chips with a ×, and the count is
    shown.
  - "Export CSV" exports what's shown.
  - A person who was deleted shows as "Deleted contact".
- **Send to people who didn't open:** makes a new draft in the newsletter with the same content and a new subject.
  The audience is the issue's recipients who didn't open within 3 days, with bot opens not counted as opens. Only
  one resend per issue.

### 4.5 Before sending an issue

These go in the send panel, for a newsletter issue:

- **Link checker:** every link in the issue, marked OK or "Check this link" (no https, a malformed address, a
  placeholder like example.com). Links with merge fields pass.
- **Test send** to up to 5 addresses, with the last ones remembered on this computer.
- **Preview** on desktop and phone, in light and dark.

### 4.6 Welcome email on the page

The page shows the Welcome workflow's email, its open rate and its status. "Turn on" takes a draft live after the
same check Publish runs in Workflows.

## 5. W3: later, when someone asks

- **Custom domain for the archive** (news.yourbrand.com):
  - The owner adds a CNAME to app.tryclaritia.com.
  - Traefik answers for that host, gets a Let's Encrypt certificate, and maps the host to the newsletter.
  - Owner only, one domain per newsletter, verified before it shows.
- **Headless:** a JSON feed of issues for people who render their own blog.
- **Revenue per issue:** after Stripe events reach workflows.

## 6. Data

| Change | Migration |
| --- | --- |
| `publications`: `noindex`, `rss_on`, `after_signup` (`{ kind: message, text } or { kind: redirect, url }`), `confirm_subject`, `confirm_text`, `on_preferences` | 182 |
| `newsletter_pending.resent_at`, and `newsletter_resend(p_topic)` (only people waiting 1 to 7 days, once each) | 182 |
| `newsletter_issue_report(p_email)`, `newsletter_issue_activity(p_email, filters, page)`, `newsletter_issue_nonopeners(p_email)` | 183 |
| `email_messages.bot_open` (Apple privacy proxy and scanner opens, flagged where opens are recorded) | 183 |
| `preference_settings` per workspace, and `preferences_read` and `preferences_save` (service key, by unsubscribe token) | 184 |

## 7. Tests (reliability first: send, signup and unsubscribe)

- **Resend to non-openers:**
  - never includes someone who opened, unsubscribed or bounced;
  - a bot open doesn't count as an open;
  - a second resend of the same issue is refused.
- **Confirm resend** goes once per person, and never to someone confirmed or waiting over 7 days.
- **Preference page:**
  - turning a newsletter off unsubscribes from that topic only and takes the person off its list;
  - "everything" unsubscribes from all topics;
  - a wrong token is a 404;
  - opening the page changes nothing (GET only shows it).
- **Typo fix:** "ana@gmial.com" subscribes nobody and answers with "gmail.com". The fixed address then subscribes
  once.
- **noindex** adds the tag to the home and every issue, and the sitemap leaves them out.
- **RSS** holds only sent, shown issues and no personal fields.
- **Activity CSV** holds only that issue's events, and only for members of the workspace.
- **Browser check** (W1 and W2): every width, light and dark, keyboard, first use, the report and its filters, the
  preference page.

## 8. Order and size

| Step | What | Size |
| --- | --- | --- |
| W1 | Page, first use, list, settings, public pages, checks | 2 days |
| W2.1 to W2.2 | Archive settings, after signup, typo fixes, confirm text, resend | 1.5 days |
| W2.4 | Issue report and send to people who didn't open | 2 days |
| W2.3 | Preference page | 1 day |
| W2.5 to W2.6 | Link checker, test addresses, preview, welcome on the page | 1 day |
| W3 | When asked | |

### Built (W1 and W2)

W1 and W2 are built, in 182 to 184:

- **182** (`182_newsletter_settings.sql`): archive settings (noindex, RSS), after signup (message or an https
  redirect), the owner's confirm words, List on the preference page, and Resend to people who haven't confirmed
  (once, after a day, up to 7 days).
- **183** (`183_issue_report.sql`): bot opens counted apart (`email_messages.bot_open`, `looksLikeBotOpen` in
  `src/lib/email/track.ts`), the issue report, Activity with export, one "Didn't open" resend per issue after 3 days
  (`emails.resend_of`, its own list), the Welcome card, and tests to up to 5 addresses (100 an hour).
- **184** (`184_preferences.sql`): the preference page at `/p/<token>` and its settings; every email gets a
  "Manage what you get" line beside View in browser.
- Screens: `Newsletters.tsx` (list, page, Get started, Settings, Preference page), `NewsletterChart.tsx`,
  `NewsletterReport.tsx` (`/emails/newsletters/<id>/issues/<email>`), `IssueChecks.tsx` (links and tests in the Send
  panel). Public pages: `src/lib/newsletters/archive.ts`, `confirm.ts`, `preferences.ts`, `links.ts`; RSS and sitemap
  at `/n/<slug>/rss.xml` and `/n/<slug>/sitemap.xml`.
- Left out: top countries in the report (no country data is kept) and a separate preview in the Send panel (the
  canvas has phone and dark views).
- Checks: `tests/pg/newsletters.pg.ts`, `tests/newsletters.test.ts`, `scripts/newsletters-check.ts`.

## 9. Running cost

| | Beta (50 teams) | Growth (500 teams) |
| --- | --- | --- |
| Server | $0 (same OVH server) | $0 (same OVH server) |
| Email | Resends and confirm emails go through the existing sender. At most one resend per issue, so at most double an issue's sends; inside the current plan | Same |
| Claude tokens | $0 (nothing in this plan calls a model) | $0 |
| Custom domains (W3) | $0: Let's Encrypt certificates through Traefik (check) | $0 (check) |
| Total | $0 | $0 |
