# Security audit, January 2027

The whole app was read for ways in: sign-in, every public address, every table and function in the database, the workers,
the relay, the command-line tool, the deploy and the packages. This is what was found, what changed and what's left.

## Fixed

| What could happen | Where | Checked by |
| --- | --- | --- |
| A team's Stripe account could mark another team's form payment as paid. A payment now counts only for the checkout we opened for that submission. | `src/lib/forms/pay.ts` | `tests/formPay.test.ts` |
| A script hidden in a form's page or styles ran for the teammate who opened it in Form Studio. Pages are cleaned and added as parts, styles as text. | `studio.ts` | `scripts/studio-safety-check.ts` |
| Anyone could stop the relay (live editing, SMTP, tunnels) with one bad message, before signing in. | `relay/relay.mjs` | `tests/tunnel.test.ts` |
| A sign-in link sent to somebody else could join their GitHub, Webflow or Tag Manager to the sender's workspace. | `src/lib/visitors/installAccounts.ts`, 271 | `tests/installAccounts.test.ts` |
| Codes by email and text had limits for a minute only, so a form could flood a person or run up the text bill. | `src/lib/forms/sendLimits.ts` | `tests/formSendLimits.test.ts` |
| The "Save and finish later" email could carry a link to any site. It keeps only the team's own sites. | `src/lib/forms/resumePage.ts` | `tests/formSendLimits.test.ts` |
| A test's own pattern could hold up the runner for every team. | `worker/matches.ts` | `tests/runnerMatches.test.ts` |
| Another site could show the app in a frame and lead someone to press Allow. | `src/lib/pageHeaders.ts`, `next.config.ts` | `tests/pageHeaders.test.ts` |
| A team's own Twilio could write a STOP for another team's number. | `src/lib/texts/senders.ts` | `tests/textInbound.test.ts` |
| Large files from outside filled the server's memory. | `readUpTo` in logos, attachments and tool calls | the full test run |

Also: two CSV downloads that a spreadsheet could run as formulas; a form that could wear another workspace's brand; the
approve screen, which now says an app gets full access; attachments for events, which go through the same guard as the
rest; MySQL writes, which are prepared; the npm token, which only the publish step sees; and mysql2, fflate, ws and the
packages `npm audit` named.

## Good as it was

Every table has row security and every function that runs with more rights checks the workspace. Sign-in tokens, webhook
signatures, app sign-in (PKCE), the guard on private addresses, saved keys (AES-256-GCM) and published forms all held.

## To set on the server

- `relay.tryclaritia.com` needs a DNS record and a certificate before `npx claritia tunnel` works.
- `SMS_CODES_A_DAY` (1,000 by default) is the most text codes a day. In Twilio, turn on only the countries you text.
- Identity's GitHub, Webflow and Tag Manager sign-ins are connected once more after 271.

## Not covered

The server's firewall, Traefik and live settings, and how Composio behaves live.

## Running cost

Nothing added: $0 a month at Beta (50 teams) and at Growth (500 teams). The limits are a few small writes to Postgres on
the server already there. The daily cap on text codes puts a ceiling on a bill that had none.
