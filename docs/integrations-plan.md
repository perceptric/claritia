# Integrations: what's built and what to build

Every integration on Fillout's list (fillout.com/integrations, Nov 2026), checked against Claritia's code. 55 in all:
21 built, 8 half built, 26 not built.

- **Built**: works today.
- **Half built**: part of it is there (the sign-in and the tool's client, or a way through the webhook); the missing
  part is named.
- **Not built**: nothing yet.

## Built (21)

| Integration | In Claritia today | Where |
|---|---|---|
| HubSpot | A form sends each lead, fields mapped, no duplicates, a link back to the record | `src/lib/sources/hubspot.ts`, form › Sync |
| Salesforce | The same | `src/lib/sources/salesforce.ts` |
| Pipedrive | The same | `src/lib/sources/crms.ts` |
| Attio | The same | `src/lib/sources/crms.ts` |
| Slack | Add to Slack; team alerts on a fill and a Slack step in workflows | `src/lib/slack`, `src/lib/delivery/send.ts` |
| Webhook | A signed POST of each fill, from a form or a workflow step | `src/lib/delivery/send.ts` |
| Stripe | A payment block in forms (Checkout on the workspace's own Stripe), paid meeting types | `src/app/api/forms/[id]/submit`, `src/lib/meetings/pay.ts` |
| Calendly | Book from a form with Calendly; Calendly bookings come in by webhook | Studio › On submission, Settings › Integrations |
| Cal.com | The same | The same |
| Google Calendar | Claritia's own scheduler: busy times, events, Meet links (also Outlook, Teams meetings, Zoom) | `src/lib/meetings/providers` |
| reCAPTCHA | Covered by Cloudflare Turnstile and the spam trap on every form and booking page | `src/lib/forms/element.ts` |
| Mailchimp | A form adds each lead to the audience picked, with tags and consent (step 1) | `src/lib/sources/email.ts`, form › Sync |
| Klaviyo | The same, to a list | The same |
| ActiveCampaign | The same, with tags | The same |
| Brevo | The same, to a list | The same |
| Google Sheets | A row per fill in a new sheet or one from its link; new questions add columns (step 2) | `src/lib/sources/rows.ts`, form › Sync |
| Airtable | A record per fill in the table picked; missing fields are made (step 2) | The same |
| Notion | A database entry per fill, each value as its column's type (step 2) | The same |
| PostgreSQL | A row per fill in a table named in the Sync tab, made if missing (step 2b); reads as before | `src/lib/sources/dbRows.ts`, form › Sync |
| MySQL | The same | The same |
| Excel Online | A row per fill in a ClaritiaFills table on its own sheet, in a workbook picked or linked (step 2c) | `src/lib/sources/excel.ts`, form › Sync |

Also built, not on Fillout's list: Close and Omniscient (send leads), Typeform, Tally and Webflow forms (fills come in by
webhook), HubSpot Meetings and SavvyCal (book from a form by link).

## Half built (8)

| Integration | What's there | What's missing |
|---|---|---|
| Intercom | Key and the client (reads contacts) | Make a contact, and a conversation or ticket, per fill |
| Zapier | The Forms API, sign-in, hooks and the app's code are built (Next step 1) | Publish the app from `integrations/zapier` and set its secret |
| Make | The same | Publish the app from `integrations/make` |
| Activepieces | The same | Send the piece in `integrations/activepieces/claritia` to the Activepieces repo as a pull request |
| Microsoft Teams | Teams meetings as a meeting location | Fill alerts in a Teams channel |
| Gmail | Built (Next step 6): workflow and meeting emails from a team member's own Gmail or Outlook | Google's app check for the gmail.send scope |
| Google Docs | A PDF copy of each fill | A Google Doc from a template, filled with the answers |
| Google Tag Manager | Built (Next step 2): form › Settings › Tracking pushes the form's events to `dataLayer` | Nothing |

Kit and MailerLite take leads too (not on Fillout's list).

## Not built (26)

| Integration | What to build |
|---|---|
| SmartSuite | A record per fill |
| Monday.com | An item per fill on a board |
| ClickUp | A task per fill |
| Linear | An issue per fill |
| Trello | A card per fill |
| Zendesk | A ticket (and the user) per fill |
| Freshdesk | A ticket per fill |
| Discord | Fill alerts in a channel (its webhook address) |
| Google Analytics | Built (Next step 2) |
| Meta Pixel | Built (Next step 2), with the Conversions API |
| Google Ads | Built (Next step 2): the conversion tag and offline conversions |
| Google Drive | Each upload copied into a chosen folder |
| OneDrive | The same |
| Dropbox | The same |
| Box | The same |
| Amazon S3 | The same, into the team's bucket |
| Google Forms | Import a Google Form as a Claritia form |
| Twilio | A text-message code on phone questions, on the workspace's own Twilio |
| SendGrid | Send Claritia's emails through the team's SendGrid |
| PayPal | A PayPal option in the payment block |
| Square | A Square option in the payment block |
| Firebase | A document per fill (reachable today through the Webhook) |
| MongoDB | A document per fill (the same) |
| GraphQL | A mutation per fill (the same) |
| SAP | An entry per fill in SAP (the same) |
| Clearbit | Enrichment was removed from Claritia (migration 116), and Clearbit is part of HubSpot now; new API access is closed (check) |

## Build order

Each step is one piece of work, on the parts that already exist: destinations on a form (form › Sync), steps in
workflows, the jobs queue with retries and the sync log, and Settings › Integrations for signing in.

1. **Email lists** (built): Mailchimp, Klaviyo, ActiveCampaign, Brevo, Kit and MailerLite take form leads. In the
   form's Sync tab: the list (Mailchimp's audience, Kit's form, MailerLite's group), tags (Mailchimp, ActiveCampaign,
   Kit), and Subscribe: who ticked consent (the default) or everyone. Without consent Mailchimp keeps the person as
   transactional and Klaviyo adds them to the list unsubscribed; the tools that only hold subscribers leave them out,
   and the delivery says why. An existing person's subscription is never changed. The same person filling a second
   form still joins that form's list. Code: `src/lib/sources/email.ts` (Lists), `src/lib/delivery`, the Sync tab's
   `ListPane`, `/api/forms/tool-lists`; tests in `tests/emailLists.test.ts` and `scripts/formpage-check.ts`. A
   workflow step that adds to a list comes with the other workflow steps.
2. **Sheets and databases**: a row or record per fill, with or without an email.
   - **Google Sheets, Airtable, Notion** (built). In the form's Sync tab: Google Sheets makes a new sheet for the form
     (named after it, a Fills tab, the header row frozen) or takes one's link; Airtable and Notion pick a table or
     database from their own list. The first columns are Sent at, Fill ID and Form, then one per question by its label,
     and where the fill came from (page, UTM, click ids) when known. A question added later adds a column at the end;
     columns the team moved or added stay put. Airtable gets missing fields as long text; Notion gets them as text and
     fills each value as its column's type (a value the column can't hold is left out). Values go into Sheets as plain
     text, so an answer that starts with "=" never runs. A run after a timeout looks for its Fill ID first and adds no
     second row. A sheet that's gone fails with the tool's words; down or rate limited tries again. Code:
     `src/lib/sources/rows.ts`, `src/lib/delivery/fillRow.ts`, `toRow` in `src/lib/delivery/send.ts`, the Sync tab's
     `RowsPane`, `/api/forms/tool-targets`; tests in `tests/sheetRows.test.ts` and `scripts/formpage-check.ts`. Setup:
     `docs/sources-setup.md` (the Sheets API, scope and return address on the Google app).
   - **PostgreSQL, MySQL** (built). In the Sync tab: a table name, suggested from the form's (`book_a_demo_fills`). The
     table is made when it's picked (fill_id as its key, sent_at, form), so a name or grant that can't work shows
     there and not on the first fill. Each question adds a text column named from its label (Work email →
     work_email); columns the team added or changed stay as they are. Values are bound by the driver; names are
     letters, digits and _ only (Postgres may add a schema, `crm.leads`). A fill sent twice is one row, ten fills at
     once on a new table make one table and ten rows, and a table the team made without a key on fill_id still gets
     one row per fill. A wrong password says sign in again; the database down or slow tries again. The connect grant
     now allows making the table (`create` on the schema in Postgres; `insert, create, alter` in MySQL). Code:
     `src/lib/sources/dbRows.ts`; tests in `tests/dbRows.test.ts` (MySQL on a fake connection) and
     `tests/pg/dbRows.pg.ts` (a real Postgres).
   - **Excel Online** (built). In the Sync tab: pick a workbook from OneDrive or paste one's link (OneDrive or
     SharePoint). The first fill makes a "Claritia fills" sheet with a ClaritiaFills table, so the team's own sheets
     are never touched. Rows go in with the table's own add, which never overwrites a row another fill wrote at the same
     moment. A question added later adds a column at the end (an Excel that names it Column4 gets the header written).
     Two first fills at once make one table; a run again looks for its Fill ID first; a value that starts with =, +, -
     or @ gets Excel's ' text mark. A deleted workbook fails with what to do. Uses the Microsoft app meetings use, with
     `Files.ReadWrite` added. Code: `src/lib/sources/excel.ts`; tests in `tests/excelRows.test.ts`. Graph endpoints
     check against a real account (check).
3. **The rest**: the plan below, in its own order.

## Next: the missing integrations

Each one below names what it does, where it lives, how it's built on the parts that exist, and the flaky cases its
tests cover. Every send is a job on the claritia-intel worker with retries and the sync log, like the built ones. A
tool that's down or rate limited tries again with growing waits; a wrong or revoked sign-in stops and says sign in
again; a run after a timeout looks for its Fill ID first and makes no second record.

### 1. Forms API, Zapier, Make and Activepieces (built; the apps wait to be published)

- **What:** apps for Zapier, Make and Activepieces with the triggers New fill (one form or all), New booking, Booking
  canceled and Lead routed, the search Find fill (by email), and the action Add contact to workflow.
- **Where:** Settings › Integrations shows each app with Connect, which opens the app's own Claritia page, and
  Disconnect once it's connected. Signing in from the app opens Claritia's approve screen (`/oauth/authorize`,
  `src/components/app/OAuthApprove.tsx`); Allow sends the person back with a one-time code. The app trades it at
  `/api/oauth/token` for an API key named after the app, so it also shows in Settings › API keys.
- **How:** the Forms API (`/api/v1`, a key as `Authorization: Bearer clr_...`, 120 calls a minute per key):
  `GET me`, `GET forms`, `GET workflows`, `GET events?event=&form=&email=&limit=&sample=1` (each trigger's sample,
  and Find fill), `POST hooks` and `DELETE hooks/<id>` (REST hooks), `POST workflows/<id>/contacts`. Hooks are
  meeting webhook endpoints an app made (`127_api_hooks.sql`): a fill and a routing result now write sends too, in
  the same transaction, and the `meeting_webhook` job sends them signed, with retries over 8 tries. A fill's body is
  built on its first try (5 seconds after the fill, with its contact and uploads in) and kept for every retry; its
  id is the fill's, so a receiver can drop a repeat. A hook whose address answers 410 Gone is removed. One that has
  failed for 3 days is paused, with the reason as its last error. Revoking the key removes its hooks. The Webhooks
  tab lists and counts only the hooks people made. Spam, test fills and fills past the plan's monthly fills never go.
  Sign-in codes work once for 10 minutes; a code used twice revokes the key it made; PKCE (S256) is checked when
  the app sends it. Code: `src/lib/hooks`, `src/lib/oauth`, `src/app/api/v1`, `src/app/api/oauth`,
  `worker-intel/jobs/webhooks.ts`. The apps: `integrations/zapier` (Zapier CLI), `integrations/make` (Make's app
  blocks), `integrations/activepieces/claritia` (a piece in Activepieces' current layout, copied to `packages/pieces/community/claritia`).
- **Tests:** `tests/apiHooks.test.ts`: a fill hook that times out twice and then takes it gets one fill with the same
  bytes each time; an app's hook that answers 410 is removed and a person's isn't; spam, held and deleted fills never
  go; only each app's own return address; PKCE. `tests/pg/apiHooks.pg.ts` on a real Postgres: one send per hook and
  fill, only its forms, none for spam or tests; routing sends; a revoked key takes its hooks; the 3-day pause; a code
  used twice.
- **To go live:** set `OAUTH_ZAPIER_SECRET`, `OAUTH_MAKE_SECRET` and `OAUTH_ACTIVEPIECES_SECRET` on claritia-web
  (`docs/sources-setup.md`), then publish each app with the same secret. Each app's return address is in
  `src/lib/oauth/clients.ts` (check against each app's settings when it's made).

### 2. Tracking: Google Analytics, Google Tag Manager, Meta Pixel, Google Ads (built)

- **What:** each form's views, starts, fills and bookings go to the team's own tags, after consent.
- **Where:** form › Settings › Tracking (`src/components/app/forms/Setup.tsx`): Google Tag Manager on or off, the
  GA4 measurement ID, the Meta Pixel ID with Conversions API on or off, the Google Ads conversion ID and label, and
  Offline conversions with the Google Ads account and conversion action picked from lists. Meta Conversions API and
  Google Ads connect in Settings › Integrations (a pasted system user token; Google sign-in on the calendars' Google
  app with the adwords scope).
- **How, in the browser:** the tracking code (`src/lib/forms/track.ts`) lives in the second file, `x1.js`, so `v1.js`
  grew by 132 bytes (43,975 of 45,056 gzipped). GTM gets `claritia_view`, `claritia_start`, `claritia_submit` and
  `claritia_booked`. GA4 gets the same, with `generate_lead` for the fill. Google Ads gets a conversion on the fill
  with the fill's id as its transaction id. Meta gets Lead and Schedule with the event ids the server uses (the fill's
  id, and `book_` plus it). A page's own `gtag` and `fbq` are used when they're there; otherwise Claritia loads them.
  With Google Consent Mode on the page, nothing loads and nothing goes to Meta or Google Ads until it's granted. With
  no consent tool, Claritia loads no tag of its own for visitors in strict regions. A tag that throws never stops the
  others or the form.
- **How, on the server:** a fill whose consent allows ad events keeps its browser details (address, browser, Meta's
  cookies, the page) for 30 days (`128_track.sql`) and gets a `track_send` job; a booking from it gets one more
  (`worker-intel/jobs/track.ts`). Meta's Conversions API gets Lead and Schedule with hashed contact details and the
  same event ids. Google Ads gets the fill as a click conversion (gclid, or gbraid and wbraid) with the fill's id as
  its order id, so a repeat is dropped. Down, slow or rate limited goes back to the jobs queue; a refusal is written
  to that connection's sync log. Code: `src/lib/track/server.ts`, `src/lib/sources/ads.ts`,
  `src/app/api/forms/ads-actions`.
- **Tests:** `tests/track.test.ts`: which tag gets which event; Consent Mode denied loads nothing; strict regions;
  a throwing tag; the event ids; hashing; Meta down four times then up, with the same id each try; a repeat upload
  Google already has counts as done; a refusal is logged and stops; no click id or no setup sends nothing.
  `tests/pg/track.pg.ts`: one event per fill, none for spam or tests, a booking event only after a kept fill, the
  30-day prune.
- **To go live:** run `128_track.sql`. For offline conversions: `GOOGLE_ADS_DEVELOPER_TOKEN` on claritia-web and
  claritia-intel (from a Google Ads manager account; basic access needs Google's approval, free (check)), and the
  adwords scope and Google Ads' return address on the Google app (`docs/sources-setup.md`). The API versions in
  `src/lib/track/server.ts` (Graph v21.0, Google Ads v22) need checking against each vendor's current one (check).

### 3. Text messages: SMS reminders and WhatsApp (built)

- **What:** a Text message step and a WhatsApp message step in workflows, for meeting reminders, no-show follow-ups
  and notes after a fill, and a Text reminders template (a text an hour before each meeting, by email when it can't
  go).
- **Where:** Workflows › the step list (Text message, WhatsApp message). A form gets a Text consent box from Form
  Studio's Add list (Choices); a booking page gets a Text consent question (Meetings › the type's questions). A team's
  own Twilio connects in Settings › Integrations (account SID, auth token, number or Messaging Service SID, and a
  WhatsApp sender).
- **How:** a text goes only to a contact whose latest text consent is granted, to a mobile kept as E.164; the
  consent is kept with the words they saw (`129_texts.sql`). Each step writes one message per run and queues a
  `text_send` job (`worker-intel/jobs/texts.ts`), which checks again when it sends: consent, STOP to that sender, and
  a reminder's meeting still on at the same time. Every text ends with "Reply STOP to opt out." unless it says STOP
  already, and the editor counts its messages. Texts go from the team's Twilio when connected, else Claritia's
  toll-free number; WhatsApp needs the team's (its approved templates live there; a step names its Content SID and
  its variables). Twilio's 429 and 5xx try again; after two tries, or a refusal that won't change, the step's email
  goes instead when it has one. A send with no answer is unknown and never sent again. Replies at
  `/api/texts/inbound`: STOP and the other stop words stop texts from that number, START lets them go, HELP answers.
  Delivery answers at `/api/texts/status`. Both check Twilio's signature with the account's own token. Code:
  `src/lib/texts`, `src/lib/sources/twilio.ts`.
- **Tests:** `tests/texts.test.ts`: the words, segments and keywords; the step checks; consent from the form and the
  booking page; each Twilio answer; signatures; a number that replied STOP, a canceled or moved meeting and no
  consent get nothing; a 429 sends once; failing twice sends the email; no answer is never sent again; Twilio's own
  STOP is kept; WhatsApp on the team's Twilio. `tests/pg/texts.pg.ts`: consent and a mobile needed, once per run and
  step, the latest consent counts, STOP and START, delivered never turns back.
- **To go live:** run `129_texts.sql`. On claritia-intel, set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and
  `TWILIO_FROM` (the verified toll-free number) or `TWILIO_MESSAGING_SID`; on claritia-web, the same SID and token
  for the webhooks. Point the number's incoming messages at `https://app.tryclaritia.com/api/texts/inbound#rc=3&rp=all`
  (the ending has Twilio send a reply again when it couldn't be saved)
  (`docs/forms-setup.md`). Toll-free verification is free (check).

### 4. More CRMs: Zoho CRM, Dynamics 365, GoHighLevel, Freshsales, Copper, Keap, monday CRM (built)

- **What:** a form sends each lead to them, with no duplicates and a link back to the record in the form's
  Submissions, like Pipedrive and Close.
- **Where:** form › Sync, with the connection in Settings › Integrations. Zoho CRM, Dynamics 365, GoHighLevel and
  Keap sign in; Freshsales (its address and API key), Copper (API key and the person's Copper email) and monday CRM
  (API token, and the Leads board's link when it isn't named Leads) take keys.
- **How:** each is a connector in `src/lib/sources/moreCrms.ts` on the same find-or-make shape: the person is found
  by email first, so the same person twice is one record and a retry after a lost answer updates the record it made.
  GoHighLevel, Freshsales and Keap use their own create-or-update by email. Zoho and Dynamics make Leads; the others
  make contacts (monday CRM: an item on the Leads board, with email and phone by column type and job title and
  company by column name). A record deleted on their side comes back gone, and the delivery makes it again. Zoho
  signs in once for every data center: its accounts server comes back with the sign-in and every refresh goes there
  (`server` in `src/lib/sources/oauth.ts`), with Zoho's own "Zoho-oauthtoken" header. Dynamics signs in to
  Microsoft's discovery service on the Microsoft app meetings use; the first environment the person can open is the
  connection, and each run gets a token for that address from the same sign-in. GoHighLevel keeps the sub-account
  picked at sign-in. Fields are the standard ones (email, first and last name, phone, job title, company); linking a
  form's other questions to custom CRM fields stays with HubSpot and Salesforce.
- **Tests:** `tests/moreCrms.test.ts`: the same person twice is one record for each; a deleted record comes back
  gone; Zoho's data center, header word and a token that expires mid-run refreshing and going on; Dynamics' token
  for its own address, once a run; a 503 tried again and one bad row never stopping the rest; each link back.
- **To go live:** register an app with Zoho (one app for every data center; `ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET`),
  GoHighLevel's Marketplace (`GHL_CLIENT_ID`, `GHL_CLIENT_SECRET`, sub-account install) and Keap (`KEAP_CLIENT_ID`,
  `KEAP_CLIENT_SECRET`), with Claritia's sign-in return address `https://app.tryclaritia.com/api/sources/callback`.
  Add Dynamics CRM's `user_impersonation` permission to the Microsoft app. Endpoints, fields and record links are
  checked against a real account of each before launch (check).

### 5. Chat alerts: Microsoft Teams and Discord (built)

- **What:** an alert in a Teams or Discord channel for each fill, beside Slack, and a Teams or Discord message step
  in workflows (for bookings, cancellations and the rest).
- **Where:** connect in Settings › Integrations, then form › Sync (Teams: pick the channel) and the workflow step
  list (Teams or Discord message). Teams signs in on the Microsoft app meetings use. Discord's Add to Discord picks
  a server's channel and hands back its webhook, so a connection is one channel; a channel's webhook address can be
  pasted when Claritia's Discord app isn't set up.
- **How:** both are connectors with an `alert` (`src/lib/sources/chat.ts`), so a form's fills go through the same
  deliveries, retries and Send again as every other tool. The message is the Slack alert's line and rows with a link
  to the form in Claritia (`src/lib/chat/note.ts`): Teams gets a channel message in its HTML through Microsoft Graph
  (each answer up to 1,000 characters, under 20,000 in all); Discord gets one embed (25 fields of 1,024 characters,
  6,000 in all), with mentions turned off, so an answer can never ping a channel. A deleted channel or webhook fails
  with what to do; a Discord 429 waits for its Retry-After, or goes back to the jobs queue when it's long. A workflow
  post that may have half-sent after a crash isn't sent again.
- **Tests:** `tests/chat.test.ts`: each tool's limits with cut answers and the link; escaping; the Teams channel
  list and post address; a deleted channel or webhook; a short and a long Discord 429; the webhook kept from Add to
  Discord; the workflow step's checks.
- **To go live:** add the Teams scopes (Team.ReadBasic.All, Channel.ReadBasic.All, ChannelMessage.Send) to the
  Microsoft app; register a Discord app with the `webhook.incoming` scope and the return address
  `https://app.tryclaritia.com/api/sources/callback` (`DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`). Admin consent
  may be needed for ChannelMessage.Send in some Microsoft tenants (check).

### 6. Sending as the host: Gmail and Outlook (built)

- **What:** workflow emails "from their owner" and meeting emails to a host's guests (confirmations, changes,
  cancellations, reminders, no-show follow-ups, Pick a time) go from the team member's own Gmail or Outlook, so
  replies land in their inbox.
- **Where:** Meetings › Availability › My calendar, "Email from you": Connect Gmail or Connect Outlook, then
  Reconnect when it needs it, and Disconnect.
- **How:** each person's mailbox is kept sealed (`130_mailboxes.sql`), signed in on the Google app with `gmail.send`
  (a sensitive scope, so Google's free app check covers it) or the Microsoft app with `Mail.Send`. The email is
  built the same way (the same MIME, the invite included) and sent whole through Gmail's send or Graph's sendMail,
  from the mailbox's address with the sender's name (`src/lib/mailbox`). The send job sends a round's mailbox
  emails one by one and the rest on Resend as before (`mailboxRound` in `worker-intel/jobs/email.ts`); meeting
  emails do the same in `sendOne` (`worker-intel/jobs/meetings.ts`). Each mailbox is held to a daily limit a little
  under its provider's (Gmail 450, Outlook 2,000, check): a workflow email waits until the oldest send of the last 24
  hours is a day old, without using a try, while the round goes on; a meeting email goes from the team's address
  instead of waiting. A refresh the provider refuses (or a 401 right after a fresh token, or Gmail's insufficient
  scopes) turns the mailbox to Reconnect: that email and the next go from the team's domain on Resend, and the
  person gets one email per break. A 429 or 5xx is tried again (the workflow email's usual three tries); a send with
  no answer is unknown and never sent again, like Resend's. Before 130 runs, everything sends as it did.
- **Tests:** `tests/mailbox.test.ts`: each provider's format; refresh before expiry and on a 401; a refused
  refresh, insufficient scopes, 5xx, timeout and 400; the daily limit's wait; a revoked sign-in falling back and
  telling once for two emails in a row; a 5xx tried again and sent once; the From and List-Unsubscribe kept.
  `tests/pg/mailboxes.pg.ts` on a real Postgres: an owner's email from Gmail and the team's on Resend in one round;
  a full mailbox holding without a try; a broken sign-in on Resend, told once, cleared by a reconnect; the owner
  named by the workflow step and the old call still working.
- **To go live:** run `130_mailboxes.sql`. Add `gmail.send` to the Google app's consent screen and `Mail.Send` to
  the Microsoft app, with the return address `https://app.tryclaritia.com/api/mailbox/callback` on both.

### 7. Site apps: WordPress, Webflow, Framer, Shopify (built; the apps wait to be listed)

- **What:** add a Claritia form to a site from inside its builder. Paste the form's link from its Share tab, pick
  how it shows (in the page, full page, popup, slider, popover or side tab), and the app puts in the same code as the
  Share tab.
- **Where:** each tool's own app store, once listed. No sign-in: the form's link is all an app needs.
- **How:** the app code lives in `integrations/`, outside the app's build.
  - WordPress (`integrations/wordpress/claritia`): a plugin with a Claritia form block and the
    `[claritia form="..." mode="..." text="..."]` shortcode. The server draws the block, so the page gets plain code.
    WordPress 6.3 and up.
  - Webflow (`integrations/webflow`): a Designer Extension. Add to page places the form after the picked element;
    Copy code gives the code for a Code Embed or the site's footer code.
  - Framer (`integrations/framer`): a code component with controls for the link, the mode and the button text. It
    loads the form script once.
  - Shopify (`integrations/shopify`): a theme app extension with two blocks. Claritia form goes in a page section
    (in the section, full page, or a popup from a button). Claritia popup is an app embed over every page (a popover,
    a side tab, or a popup after 10 seconds or when the visitor goes to leave).
  - Each finds the form id in a pasted link and prints nothing when there isn't one. Every value it prints is
    escaped.
- **Tests:** `tests/siteApps.test.ts` runs the WordPress plugin's own PHP and the Webflow and Framer code for every
  mode and checks each against the Share tab's `formEmbedCode`. A bad link or id prints nothing, and a hostile id or
  button text is escaped. For Shopify it checks that only a form id passes, that every printed value is escaped, and
  that each mode's lines are the Share tab's own.
- **To go live:** submit the WordPress plugin to WordPress.org. Make a Webflow app in the Webflow Developer Portal and
  upload `integrations/webflow` (check that Add to page can place a script and the custom element through the
  Designer API; if it can't, Copy code still works). Publish the Framer component to the Framer Marketplace. Make a
  Shopify app in the Partner Dashboard, set its `client_id` in `shopify.app.toml`, and run `shopify app deploy`.
- **Monthly cost:** $0. Listing is free on WordPress.org, Webflow and Framer (check). The Shopify App Store takes a
  one-time fee of about $19 (check).

### 8. Product analytics: Segment, PostHog, Mixpanel, Amplitude (built)

- **What:** each fill goes to the team's own analytics tool as a Form Submitted event, with the person's email as
  their id and their name and company set on them. A workflow's Analytics event step sends any event name for the
  contact (Meeting Booked, for one).
- **Where:** connect in Settings › Integrations with the tool's key (and its region or address when it isn't the
  US one), then form › Sync to turn it on for a form, and the workflow step list.
- **How:** connectors with an `event` (`src/lib/sources/analytics.ts`), sent through the same deliveries, retries
  and Send again as every other tool (`fillEvent` and `toEvent` in `src/lib/delivery/send.ts`). The event carries the
  form, its answers by label, and where the fill came from (page, UTM, click ids). Each tool gets the fill's id as its
  own dedupe id (Segment's messageId, PostHog's uuid, Mixpanel's $insert_id, Amplitude's insert_id), so a retry after
  a lost answer counts once. A workflow event uses its run and step as that id. Segment gets identify then track,
  PostHog one capture with $set, Mixpanel track then engage, Amplitude one event with user properties. A wrong key
  stops with "sign in again"; a 429 or 5xx tries again.
- **Tests:** `tests/analytics.test.ts`: each tool's request and dedupe id; the US and EU addresses; a repeat with the
  same id; a wrong key, a 503 and a 400 through the real send path; the workflow step's checks.
- **To go live:** nothing on the server. Each team pastes its own key.

### 9. Files: Google Drive, OneDrive, Dropbox, Box, Amazon S3 (built)

- **What:** each fill's uploads are copied into a folder named after the fill (the form, the day and the fill's id),
  inside the folder picked for the form.
- **Where:** connect in Settings › Integrations, then form › Sync. Drive makes a new folder (it asks only for
  `drive.file`, so it sees just the folders Claritia makes). OneDrive, Dropbox and Box pick a folder from a list or
  make a new one. S3 uses the bucket and the folder in it that the connection names, with the team's own key.
- **How:** each tool is a connector with `copy` (`src/lib/sources/files.ts`), sent through the same deliveries,
  retries and Send again as the other tools. The job reads each file from the form-uploads bucket on the VPS
  Storage (`131_file_copies.sql` lists a fill's uploads). Files over 4 MB go in parts: Drive's resumable upload,
  OneDrive's upload session and Dropbox's upload session; S3 uses multipart over 8 MB, and Box takes our largest
  file (20 MB) in one call. A part that fails is sent again from where the tool says it stopped. A run again finds
  the folder and each file by name first, so nothing is copied twice. A folder that's gone fails with what to do.
  S3 calls are signed by hand with AWS Signature Version 4, with no AWS library.
- **Tests:** `tests/fileCopies.test.ts`: each tool's calls; Drive and OneDrive parts with one failing once and sent
  again from the tool's own count; Dropbox's offset after a lost answer; an S3 part sent again under its number; no
  second copy on a run again; a folder in the trash or not found; the S3 signature against AWS's published example;
  the delivery reading a fill's files and skipping a fill with none. `tests/pg/fileCopies.pg.ts`: only the fill's
  own uploads.
- **Cost:** $0 a month at Beta (50 teams) and $0 at Growth (500 teams). The copies are read out of storage on the VPS,
  about 1 GB and 12 GB a month, inside the plan's included downloads (check). The tools' storage is the team's own.
- **To go live:** run `131_file_copies.sql`. Add the `drive.file` scope to the Google app and `Files.ReadWrite` to
  the Microsoft app. Make a Dropbox app and a Box app with the return address
  `https://app.tryclaritia.com/api/sources/callback` (`DROPBOX_CLIENT_ID`, `DROPBOX_CLIENT_SECRET`,
  `BOX_CLIENT_ID`, `BOX_CLIENT_SECRET`). Set `SUPABASE_URL` and `SUPABASE_SECRET_KEY` on claritia-intel if they
  aren't there yet. Endpoints are checked against a real account of each before launch (check).

### 10. Work tools: Linear, Trello, ClickUp, Monday.com, SmartSuite, Zendesk, Freshdesk, Intercom (built)

- **What:** each fill becomes one item in the place picked: a Linear issue, a Trello card, a ClickUp task, a
  monday.com item, a SmartSuite record, a Zendesk or Freshdesk ticket, or an Intercom conversation.
- **Where:** connect in Settings › Integrations, then form › Sync: pick the team, list, board, table or group.
  Linear and ClickUp sign in (or take a personal key); Trello, monday.com, SmartSuite, Zendesk, Freshdesk and
  Intercom take keys.
- **How:** they use the sheets' shape (`targets` and `append` in `src/lib/sources/work.ts`), so deliveries, retries
  and Send again work as for every other tool. The title names the form and the person, with the fill's short id;
  the body has every answer, the fill's id and a link to the form. Zendesk and Freshdesk tickets come from the
  person; Intercom finds the person by email (or makes a lead) and opens a conversation from them. A run again after
  a lost answer looks for the fill first (by its id in the text, the title, Zendesk's external id or Freshdesk's
  tag) and makes no second item. A place that was deleted fails with what to do. Each links back to its item.
- **Tests:** `tests/workTools.test.ts`: each tool's request; a run again finding the item and making none; a deleted
  list or board; a 429 waiting for its Retry-After; each link.
- **To go live:** register a Linear app (`LINEAR_CLIENT_ID`, `LINEAR_CLIENT_SECRET`) and a ClickUp app
  (`CLICKUP_CLIENT_ID`, `CLICKUP_CLIENT_SECRET`) with the return address
  `https://app.tryclaritia.com/api/sources/callback`. Zendesk signs in per account address, so it takes an agent's
  email and API token. Endpoints, fields and links are checked against a real account of each before launch
  (check). Cost: $0; each runs on the team's own account.

### 11. Documents and signing: Google Docs, DocuSign, PandaDoc (built)

- **What:** each fill makes a document from the team's own template: a Google Doc filled with the answers, a
  DocuSign envelope sent to the person to sign, or a PandaDoc document sent to them.
- **Where:** connect in Settings › Integrations (Google Docs and DocuSign sign in; PandaDoc takes an API key), then
  form › Sync: paste the template doc's link for Google Docs, or pick the template for DocuSign and PandaDoc. Each
  fill's document links from the form's Submissions.
- **How:** connectors with a `document` (`src/lib/sources/documents.ts`), sent through the same deliveries, retries
  and Send again as every other tool. Tags in the template are `{{Question label}}` (or the question's key), plus
  `{{email}}`, `{{name}}` and `{{date}}`, in any case and spacing (`src/lib/documents/tags.ts`). A tag with no answer
  is left blank and named in the delivery's note.
  - Google Docs reads the template, makes a new doc named for the form and the person, and writes the text with the
    tags filled. It keeps each paragraph's heading style and each word's bold, italic and underline. Tables,
    pictures, lists, colors and fonts are left out of the new doc. The new doc is marked with the fill, so a retry
    finds it and never makes a second one.
  - DocuSign sends an envelope from the template to the person as its first signer role. Text tabs whose labels
    match a question's label get the answer. A retry looks for the envelope by the fill first.
  - PandaDoc makes a document from the template with the answers as tokens and the person as recipient. It takes a
    few seconds to become a draft, so the delivery waits 5 seconds and tries again, then sends it once. A retry
    finds the document by the fill.
  - A template that's gone, or a fill with no email for a signing tool, fails with what to do.
  - Left out for now: a signed document starting a workflow (DocuSign Connect and PandaDoc webhooks). The plan
    keeps it for later.
- **Tests:** `tests/documents.test.ts`: tags filled, missing ones blank and listed; the Google Doc's text, styles and
  a tag split across styles; each tool's requests; a retry finding the doc, envelope or document with nothing made
  twice; PandaDoc's draft waited for and sent once; a gone template.
- **To go live:** add the Docs (`documents`) and `drive.file` scopes to the Google app's consent screen (both
  sensitive, so Google's free app check covers them, check). Register a DocuSign app (`DOCUSIGN_CLIENT_ID`,
  `DOCUSIGN_CLIENT_SECRET`) with the return address `https://app.tryclaritia.com/api/sources/callback`; it goes
  through DocuSign's go-live review, free (check). PandaDoc needs nothing on the server.
- **Monthly cost:** $0 at Beta (50 teams) and $0 at Growth (500 teams). Each tool runs on the team's own account.

### 12. Meetings and payments: Webex, Whereby, PayPal, Square (built)

- **What:** Webex and Whereby as meeting places, with their own link for each booking. PayPal and Square as ways to
  pay in the payment block and in paid meeting types. Stripe stays the default.
- **Where:** connect each one in Settings › Integrations. Webex signs in. Whereby takes the team's Embedded API key.
  PayPal takes the team's REST app Client ID and Secret, plus its Webhook ID. Square takes the team's access token,
  its location and its webhook signature key. Then pick Webex or Whereby in the meeting type's Location, and pick
  "Paid with" under a paid type's Price or in the payment block's settings.
- **How:** Webex and Whereby are workspace connections (`src/lib/meetings/video.ts`). The calendar job makes a Webex
  meeting or a Whereby room for each booking and keeps its id at once, so a retry uses it again and never makes two.
  A Whereby room stays open an hour past the end. A move updates the Webex meeting; on Whereby it makes a new room
  and drops the old one. A cancel deletes it. If the link fails to make, the booking stays and the job tries again,
  the same as Zoom. With no connection, the calendar's own video link stands in. PayPal and Square run beside Stripe
  (`src/lib/pay`). The amount is always the server's (`payAmount`, the type's price). PayPal makes an Orders v2
  order with return and cancel addresses; coming back captures it. Square makes a Payment Link with its own order.
  The guest comes back through our own signed address (`/api/pay/return`), so the page never says what was paid.
  The server reads the payment back from PayPal or Square and checks the order, amount and currency before the
  fill or booking counts as paid. A capture that times out is read back with GET first. Webhooks do the same check
  when the guest never comes back: PayPal's are checked with its verify-webhook-signature, Square's with the
  signature key; a bad signature is refused. A paid time taken while the guest paid is refunded at once, and a
  host's cancel refunds on the team's own account. Migration `132_payments_locations.sql` adds `workspace_source`.
- **Tests:** `tests/paymentsLocations.test.ts`: the Webex and Whereby request shapes; a link that fails keeps the
  booking and is tried again; a calendar that fails after the link reuses the same link; PayPal and Square charge
  the server's amount; a timed-out capture is read back before it counts; bad webhook signatures are refused; a
  page that says paid isn't enough; a wrong amount is never paid; a taken time is refunded.
  `tests/pg/paymentsLocations.pg.ts`: `workspace_source` finds only the team's own live connection, for the server.
- **Cost:** $0 a month to Claritia at Beta (50 teams) and Growth (500 teams). The API calls are free. PayPal and
  Square fees come out of each team's own payments (check).
- **To go live:** run `132_payments_locations.sql`. Register a Webex integration with the return address
  `https://app.tryclaritia.com/api/sources/callback` and the scopes `meeting:schedules_write`,
  `meeting:schedules_read` and `spark:people_read` (`WEBEX_CLIENT_ID`, `WEBEX_CLIENT_SECRET`). Try each tool once on
  a sandbox account, since the endpoints come from their docs (check). Setup for teams is in `docs/sources-setup.md`.
  Left for later: after a Whereby move, the calendar event's text keeps the old link (the meeting page has the new
  one).

### 13. Imports and the rest: Google Forms import (built), Firebase, MongoDB, GraphQL, SAP

- **What:** import a Google Form as a Form Studio form, saved as a draft and opened. Firebase, MongoDB, GraphQL and
  SAP stay reachable through the Webhook and Zapier.
- **Where:** Forms, Import from Google Forms: paste the form's edit link. The first import signs in to Google
  (read-only, `forms.body.readonly`) and then goes on by itself with the same link.
- **How:** `/api/forms/google-import` reads the form with Google Forms' API (forms.get), and
  `src/lib/forms/googleImport.ts` turns each item into the Studio question it matches, with its label, help text,
  options and required kept: short and paragraph text, multiple choice and checkboxes (Other as an option),
  dropdown, linear scale as an opinion scale (its range and end labels), rating, date, time, choice grids as a
  Matrix, file upload, and YouTube videos. Text items become a heading and a line. Page breaks become pages with
  Next and Back. When Google collected emails, an Email question comes first and saves to the contact. The page is
  saved the way a new form is (`/api/studio`, mode save). Anything with no match comes in as Short answer, and the
  import names it, along with what changed on the way (a quiz's answer key, a date with a time, a grid with several
  picks per row, images, whose Google links expire after a few minutes).
- **Tests:** `tests/googleImport.test.ts`: a forms.get answer with every item type reads back as the right
  questions, options, required and pages; the notes; text stays text; the edit link, the fill-in link and Google's
  403 and 404 in words.
- **To go live:** add the `forms.body.readonly` scope to the Google app and
  `https://app.tryclaritia.com/api/forms/google-import/callback` as a redirect (`docs/sources-setup.md`). It's a
  sensitive scope, so Google's app check is free (check). Monthly cost: $0 (Google's API is free, no Claude calls).

## Monthly cost

Assumptions per team a month: 300 fills and 60 meetings. SMS on 20% of teams, 2 texts a meeting (120 texts).
WhatsApp on 5% of teams, 120 messages. The tools' APIs are free on their side or run on the team's own account
(the CRMs, the payment tools, S3, Twilio when the team brings its own). The sends are jobs on the claritia-intel
worker. No Claude calls.

| Line | Beta (50 teams) | Growth (500 teams) |
|---|---|---|
| Steps 1, 2, 4, 5, 7 to 13 (APIs free or on the team's account) | $0 | $0 |
| Gmail and Outlook send (built): `gmail.send` is a sensitive scope, so Google's app check is free (check) | $0 | $0 |
| SMS: Twilio $0.0083 a segment plus carrier fees of about $0.0045, and a toll-free number at about $2.15 (check). 1,200 and 12,000 texts | about $18 (check) | about $165 (check) |
| WhatsApp: on the team's own Twilio, so Twilio's $0.005 a message and Meta's template fee are the team's (check) | $0 | $0 |
| Files copied out of storage on the VPS: about 1 GB and 12 GB, inside its bandwidth (check) | $0 | $0 |
| One more small worker machine for the extra sends (check) | $0 | about $5 (check) |
| **Added per month** | **about $18** | **about $170** |

With texts sold as a paid add-on (or sent on the team's own Twilio), the added cost is $0 at Beta and about $5 at
Growth. One-time costs: the Shopify App Store listing fee, about $19 (check). Listing on Zapier, Make, Activepieces,
WordPress, Webflow, Framer and GoHighLevel is free (check). Google's app check for the Sheets, Drive and Docs scopes
is free (check).


### 13b. Import from Typeform and Tally (built)

- **Where:** Forms, **Import a form**: paste a Google Forms, Typeform or Tally link. The tool is read from the link
  (`formLink` in `src/lib/forms/linkImport.ts`); Google goes to `/api/forms/google-import` as before.
- **No sign-in:** both serve a published form's questions to anyone who opens it. `/api/forms/link-import` reads
  `form.typeform.com/forms/<id>` (JSON) or `tally.so/r/<id>` (the page's Next.js data), from fixed hosts with only
  the checked id, 15 seconds and 5 MB at most, 20 imports a minute per address.
- **What comes along:** every question kind each tool has, in the page's own classes, with labels, help lines,
  options (Other kept), required, the first email saved to the contact, the welcome screen (Typeform), pages
  (Typeform question groups, Tally page breaks), the thank-you, and hidden fields. Typeform forms open one question
  at a time, as they were. Logic, scores and calculations, payments, Calendly steps, recalled answers and text shown
  only by logic are named in the notes.
- **Tests:** `tests/linkImport.test.ts`: links and look-alikes, every Typeform field and Tally block kind, escaping,
  the notes, and each import passing the same page check as a Studio form.
- **Cost:** $0 at Beta and Growth: one read of a public page per import, no AI.

### 13c. Import a form pasted from ChatGPT (built)

- **Where:** Forms, **Import a form**: the same box takes a link or a whole form pasted from ChatGPT, Claude or a
  doc. One line that's a form link goes to the link imports above; anything else is read in the browser by
  `importPasted` (`src/lib/forms/pasteImport.ts`) and saved the way a new form is saved, opened as a draft.
- **What it reads:** numbered or bulleted questions with their options under them (bullets, a) b), 1. 2.), sections
  in bold or as headings ("Step" or "Page" starts a new page), "Label: A / B / C" and "Question? A / B" on one line,
  "Type:", "Required:" and "Options:" lines, type hints ("(select all that apply)", "(Dropdown)", "(Yes/No)",
  "- long answer"), required marks (`*`, "(required)") and "(optional)", ratings ("1-5", "1 = Poor, 5 = Great", or
  rows 1 to 5), a Markdown table of questions, and JSON with fields. With no hint, a question's words pick its type
  (email, phone, link, date, time, file, address, country, number, long answer, consent). The submit button and
  thank-you message come along. The chat around the form ("Sure! Here's...", "Let me know if...") is left out.
- **Limits:** 50,000 characters and 200 questions. A paste with no questions says so.
- **Tests:** `tests/pasteImport.test.ts`: ChatGPT's usual answer, a table, JSON, bullets under sections, Q1: style
  with Step pages, plain lines, numbered choices, escaping, and each import passing the same page check as a Studio
  form.
- **Cost:** $0 at Beta and Growth: read in the browser, no AI, no server work beyond the usual save.

### 14. Sign-in on Composio (built; on once the server has `COMPOSIO_API_KEY`)

- **Why:** no developer apps, client secrets, token refresh or re-auth for us to run. Composio keeps each
  connection's tokens or key and refreshes them; Claritia keeps its own connector code (field mapping, dedupe,
  owners, two-way rules, retries, error words). Setup: `docs/sources-setup.md`, "Composio".
- **How:** Connect opens Composio's hosted page for the workspace (the Composio user is the workspace id) and comes
  back to `/api/sources/composio`, which saves the connection only when it's this workspace's, for this tool, and
  ACTIVE. Each call a connector makes then goes through Composio's proxy execute, which signs it
  (`src/lib/sources/composio.ts`, one fetch layer under `ctx.ts`). Composio's refusals map onto the old handling: a
  connection that's gone is "Sign in again" (the card's Reconnect), Composio's rate limit and outages are retried
  with the same backoff, a wrong server key is retried later and never blamed on the team. The connected account
  is kept with the source (`167_composio.sql`). Rows connected the old way keep working and show Reconnect.
- **On Composio (33 kinds; HubSpot and Salesforce moved to our own apps, plan C below):** Attio, Zoho, Dynamics 365, monday (CRM and boards), Intercom,
  Mailchimp, Google Sheets, Excel, Airtable, Notion, Google Docs, Teams, Linear, Trello, ClickUp, Zendesk, Google
  Drive, OneDrive, Dropbox, Box, Webex (Composio's own apps); Pipedrive, Close, GoHighLevel, Freshsales, Copper,
  Klaviyo, ActiveCampaign, Brevo, MailerLite, Freshdesk, PandaDoc (the person's key, asked on Composio's page; no app
  needed); DocuSign (OAuth only and no Composio app: on once our own DocuSign app is set up there).
- **Not moved:** Kit (the connector speaks Kit's v3 API with the secret in the query; Composio signs v4: move with a
  v4 connector), Discord (alerts post to a channel webhook; nothing to refresh), Twilio (Claritia checks Twilio's
  webhook signatures with the auth token, which Composio keeps), and the ones kept on purpose (Stripe, PayPal,
  Square, Segment, PostHog, Mixpanel, Amplitude, Meta Ads, Google Ads, BigQuery, Snowflake, Databricks, ClickHouse,
  Google Forms import, Omniscient) or missing on Composio (Keap, SmartSuite, S3, Whereby, Postgres, Redshift, MySQL).
- **Known gaps:** HubSpot's app-wide webhooks are set on our own HubSpot app, so a portal on Composio's HubSpot app
  sends no change webhooks (a white-labeled HubSpot app on Composio brings them back); nothing reads them since
  CRM sync was removed in 116. The scopes of
  Composio's managed apps are Composio's (check that HubSpot's include the custom property and timeline scopes).
- **The old path:** `src/lib/sources/oauth.ts`, `/api/sources/callback` and the `<TOOL>_CLIENT_ID` and
  `_CLIENT_SECRET` variables stay as the fallback for rows connected before. Remove them once no row of a moved tool
  has a null `composio_account` (`select kind, count(*) from sources where composio_account is null and status <>
  'disconnected' group by kind`).
- **Tests:** `tests/composio.test.ts` with a fake Composio (`tests/sources/fakeComposio.ts`): the proxy request
  shape, headers, bytes and multipart, the tool's answer coming back, each Composio error, the old path untouched,
  no key, connectors leaving their keys out, connecting, and a form fill to HubSpot through a proxy that times out
  after HubSpot took the request, then answers 429 and 502: one contact, three retries recorded.

**Running cost.** Prices from composio.dev/pricing/platform on 2026-11-16: Pro $29 a month (usage credit, no
rollover); 100,000 tool calls a month free, of which 20,000 on Composio-managed apps; then $0.0003 a call on our own
apps and key connections; on managed apps the managed rate replaces it: $0.01 for Salesforce, $0.002 for HubSpot,
Google Sheets, Google Drive and Microsoft Teams, $0.0005 for the rest; proxy execute adds $0.0002 a call on Pro
(1,000 free on Hobby). Connected accounts: the first 1,000 free. Whether the $29 credit pays overage, whether Pro
keeps any free proxy calls, and whether proxy calls draw on the managed allowance: check.

Assumptions per team a month: 300 fills, about 1,000 calls to the tools forms and workflows send to (40% HubSpot or
Salesforce, 3 of 4 HubSpot; 20% Sheets, Drive or Teams; 10% other managed apps; 30% key tools). Nothing is pulled on
a timer: CRM sync is gone since 116 (`source_pull` is a removed job kind), so every call is a delivery or a workflow
step. That's about 50,000 calls at Beta and 500,000 at Growth. No new servers and no Claude calls.

| Line | Beta (50 teams) | Growth (500 teams) |
|---|---|---|
| Composio Pro | $29 | $29 |
| Proxy add-on, every call (check) | about $10 | about $100 |
| A: managed-app calls past the free 20,000 | about $45 | about $970 |
| A: other calls past the free 100,000 | $0 | about $15 |
| B: managed-app calls (Sheets, Drive, Teams, the rest) past the free 20,000 | $0 | about $195 |
| B: our own HubSpot and Salesforce apps and key tools past the free 100,000, at $0.0003 | $0 | about $75 |
| Connected accounts (75 and 750, under 1,000) | $0 | $0 |
| **Added per month, A: Composio's apps for everything** | **about $85** | **about $1,110** |
| **Added per month, B: our own HubSpot and Salesforce apps on Composio** | **about $40** | **about $400** |
| **Added per month, C: HubSpot and Salesforce off Composio, on our own apps directly (chosen)** | **about $35** | **about $300** |

Most of A at Growth is Salesforce's managed rate ($0.01 a call, 33 times the base rate) and HubSpot's ($0.002).
Setting `COMPOSIO_AUTH_CONFIG_HUBSPOT` and `COMPOSIO_AUTH_CONFIG_SALESFORCE` to our own apps (registered once in
Composio; Composio still keeps and refreshes every token) is plan B and also puts "Claritia" on their consent screens.
The old path cost $0 a month: the developer apps are free.

**Chosen: plan C.** HubSpot and Salesforce sign in with our own apps and Claritia calls them directly (`OWN_APP` in
`src/lib/sources/composio.ts`): their 40% of calls leave Composio, so no managed rate, no base rate and no proxy
add-on on them. C keeps B's managed-app line (about $195 at Growth) and the Pro plan; the proxy add-on falls to about
$60 and the key tools past the free 100,000 to about $15 (check, same prices as above). Composio stays for the other
tools. Rows already on Composio keep working there until their owner clicks Reconnect.
