# Newsletters (N1 to N4)

Newsletters live under Email › Newsletters. A newsletter is a topic with a name, a web address, a logo and a
description. Its issues are ordinary campaign emails on the canvas, sent to the people who subscribed to that topic.

## N1: newsletters and the Newsletters page

- `178_publications.sql`: `publications` (one row per newsletter topic: slug, description, logo, archive on, double
  opt-in, its email group, its subscriber list, its Welcome workflow). `publication_save` (owner) makes the topic
  (off by default, so only people who signed up get issues), an email group and a list named "<name> subscribers".
  A trigger keeps the list in step with the topic: subscribe adds the person, unsubscribe takes them out.
- `publication_issue_new` makes a draft "Issue N" in the newsletter's group with the topic set. New issue opens it on
  the canvas, and the send panel starts on the newsletter's topic and list.
- Screen: `src/components/app/emails/Newsletters.tsx`. Address `/emails/newsletters` and `/emails/newsletters/<topic>`.

## N2: the public archive

- `179_newsletter_archive.sql`: `newsletter_public` and `newsletter_issue_public` (service key only) give the
  newsletter and its sent issues, never a reader's copy. `newsletter_issue_hide` hides one issue.
- Pages: `/n/<slug>` (home: issues newest first and the subscribe box) and `/n/<slug>/<subject words>-<id 8>` (one
  issue, with title, description, canonical and Open Graph tags). A draft, a hidden issue or an archive that's off is
  a 404. An old address moves to the current one. Pages run no scripts (`sandbox` CSP), because they share the app's
  address.
- Each issue sent on a newsletter with its archive on gets a "View in browser" line at the top
  (`src/lib/newsletters/archive.ts`). Its address is a merge field's fallback, so click tracking leaves it alone and
  the issue's own links keep their places.

## N3: signup, double opt-in and welcome

- `180_newsletter_signup.sql`: `newsletter_subscribe` adds the person and subscribes them. With double opt-in on, it
  keeps a pending row with a token, and nobody joins until the click. One confirm email per address a day.
- `POST /n/<slug>/subscribe`: the archive's box, the form to paste on any site (`embedSnippet`), and the API (JSON).
  Spam checks: 5 a minute per IP, 300 a minute per newsletter, a hidden field for bots, throwaway addresses refused,
  domains that can't take mail refused.
- `/n/confirm/<token>`: GET shows a Confirm button (mail scanners open links), POST subscribes.
- Popups and inline forms come from Forms: its consent box already subscribes people to a topic.
- Welcome workflow: Add on the newsletter's page makes a draft workflow that starts when someone joins the list.

## N4: growth

- `181_newsletter_growth.sql`: `subscription_events` logs each join (with its source: archive, embed, api, form,
  import, manual) and each leave. `publication_growth` gives subscribers by day, joins and leaves, sources, and each
  issue's sent, opened, clicked, unsubscribed, joined and left (until the next issue).
- The page shows the line, the sources, and the issues table (Best first, or Newest).

## Tests

- `tests/pg/newsletters.pg.ts`: a signup never subscribes the same person twice (two at once too); with double opt-in
  nobody joins without clicking; a hidden issue has no page; an unsubscribed person never gets the next issue; the
  archive shows only sent issues and no personal fields; growth counts.
- `tests/newsletters.test.ts`: addresses, the web link and tracking, the public copy, escaping, the Welcome workflow.

## Running cost

| | Beta (50 teams) | Growth (500 teams) |
|---|---|---|
| Server | $0 (same OVH server) | $0 (same OVH server) |
| Sending | $0 extra (issues use the existing send path and its limits) | $0 extra |
| Claude tokens | $0 (no AI calls) | $0 |
| Total | $0 | $0; if `/n/` traffic gets heavy, a free cache in front of it (Cloudflare free plan, check) |
