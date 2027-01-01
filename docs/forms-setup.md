# Forms setup: what to set before turning on forms

Everything here is done once by us. Customers build a form, paste one line on their site, and pick where leads go. The spec is `docs/form-builder.md`.

## 1. Database

Run `supabase/migrations/045_form_builder.sql` through `048_form_checks.sql` in order. The first upgrades the forms from `041_forms.sql`: each form keeps its id, link and embed, its fields become a first version, its color becomes a brand kit, and its answers move to submissions. They add:

- forms, versions, brand kits, submissions, destinations and deliveries (039),
- the AI step cache, the AI cost log, form chats and the brand scan's state (040),
- booking links per teammate, bookings tied to fills, and captured forms (041),
- the daily form check (042).

`minute_tick` already runs every minute. From 039 on it also re-queues lost deliveries (hourly), checks live forms once a day, wakes the runner for scans and checks, and clears spam older than 7 days. Nothing new to schedule.

## 2. Render (the web app)

| Variable | What it's for |
|---|---|
| `ANTHROPIC_API_KEY` | The form chat. Without it the Chat tab answers that the chat isn't set up; everything else works. |
| `FORMS_CHAT_MODEL` | Optional. Defaults to `claude-sonnet-5-5`. |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Optional. Cloudflare Turnstile for forms that turn it on. Without them the honeypot and timing checks still run. |
| `MAPBOX_TOKEN` | Optional. A public Mapbox token (starts with `pk.`) for address suggestions, Map pin and the place name in Current location (docs/fields-plan.md). Without it, addresses are typed in and Map pin works as Current location. Limit the token to your domains in Mapbox. |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SID` | Optional. Twilio Verify for phone fields set to "Verify with a code". Without them, phone fields don't ask for a code. In Twilio, turn on only the countries you text (Verify › Geo permissions). |
| `SMS_CODES_A_DAY` | Optional. The most text codes all forms send in a day, 1,000 by default, so nobody can run up the bill. |
| `TWILIO_FROM` or `TWILIO_MESSAGING_SID` | Optional, with the SID and token above, on claritia-intel (and the SID and token on claritia-web for the webhooks). Workflow texts from Claritia's verified toll-free number or Messaging Service. In Twilio, set the number's incoming messages to `https://app.tryclaritia.com/api/texts/inbound#rc=3&rp=all` (the ending has Twilio send a STOP again when it couldn't be saved). Without them, texts go only from a team's own Twilio, and a text step with an email sends the email. |
| `OPS_EMAIL` | Optional, on claritia-intel. Who gets an email when Claritia itself fails: a submission not saved, a job that gave up, a scheduled step. At most once an hour for each, with counts and codes only. Comma-separated. Without it they're only in the log |
| `FORM_CODE_SECRET` | Optional. Signs email and phone codes; `SECRETS_KEY` is used when it isn't set. Email codes send through `RESEND_API_KEY`. |
| `SECRETS_KEY` | Already set. Seals Slack and webhook addresses, and signs the daily check's token. |

`npm run build` now also builds the form script (`scripts/build-forms.mts`) into `.next/static/forms/v1.js`, served at `/forms/v1.js`. The Docker image copies `.next`, so nothing else changes.

## 3. claritia-runner (Fly)

```
fly secrets set --app claritia-runner \
  APP_URL='https://app.tryclaritia.com' \
  ANTHROPIC_API_KEY='…'
```

- `APP_URL`: where the daily check opens each form, and where the brand scan's look check gets the form script.
- `ANTHROPIC_API_KEY`: the brand scan's look check. Without it the scan still runs and skips that step.
- `SECRETS_KEY` must match Render's (the daily check's token is signed with it).

## 4. claritia-intel (Fly)

Nothing new. The worker runs the `deliver` and `deliver_held` jobs with the secrets it already has.

## 5. Webhooks for bookings

Bookings tie back to fills through the Calendly and Cal.com sources that already exist (Settings › Tools). A team that books on Calendly connects Calendly there once; the form's booking link carries the fill's id, and the webhook brings it back.

## 6. Checks before launch

| Check | Owner |
|---|---|
| HubSpot legacy `onFormSubmitted` message and v4 `hs-form-event:on-submission:success` against a live portal | Build |
| Marketo `onSuccess` against a live Marketo form | Build |
| Calendly `utm_content` coming back in `invitee.created`, Cal.com `metadata[clr]` in `BOOKING_CREATED` | Build |
| HubSpot Meetings and SavvyCal embed parameters | Build |
| Pipedrive person search, Attio assert by email, Close lead query syntax on real accounts | Build |
| Turnstile keys for `app.tryclaritia.com` | Founder |

## Describe your need

`claritia-intel` needs `ANTHROPIC_API_KEY`, the same key the web app uses. Without it, answers are saved and no contact
fields are filled (`docs/smart-form-fields.md`).
