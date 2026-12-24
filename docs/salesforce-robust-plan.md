# Salesforce: audit and action plan

An audit of everything Salesforce in Claritia: sign-in, the two-way sync, form deliveries, activity, Campaigns, the log and the alerts. Nothing here is built yet.

**How it was checked.** The real sync code ran on a real database against a fake Salesforce that keeps its records and refuses what the real one refuses. **Seen** means the failure happened in that test. **Read** means it comes from the code or Salesforce's docs and wasn't reproduced. Nothing was tested against a real Salesforce org.

**Second pass.** Rows 31 to 50 are new. They come from the parts the first pass barely touched (form deliveries, merges, companies, Campaigns, access) and from a simulation: 500 made-up workspaces and 14,000 random edits on both sides, then a check that both sides agree. Rows keep their numbers, so they aren't in order.

## Fix first: this can happen today, with Sync off

| # | What goes wrong | Proof | Fix |
|---|---|---|---|
| 31 | A form that sends to Salesforce overwrites a Lead that is already there, even when the form says "Skip". "Robert Lang, VP Sales" became "Bob L, sales", and the phone number was replaced. | Seen, with Skip and with Update the record | Skip leaves the record alone. Update fills only what's empty, unless the form says otherwise. Other CRMs use the same sending code and need the same check. |

## Step 1: before any customer turns Sync on

These put wrong data in a customer's Salesforce, or email people who opted out.

| # | What goes wrong | Proof | Fix |
|---|---|---|---|
| 32 | Two Accounts share a website or a name, and the import stops before it reaches a single person. 0 of 30 Leads came in, and the source ended in Error. Two companies that both list a linkedin.com page are enough. | Seen | Let several Accounts point at one company, ignore social pages as a website, and never let a company problem block people. |
| 33 | The first time the sync finds a person already in Salesforce, it overwrites their name, title, phone and country, although the rule says "Salesforce unless empty". | Seen | Read the record first and apply the field rules to it. |
| 34 | A send writes every field it may write, not only the one that changed. A rep's new phone number was replaced by the old one on both sides. With the default rules, a title a rep had just filled in was replaced too. | Seen | Send only what changed, and compare with the record as it is right now. |
| 1 | Salesforce is slow to answer, so the same create is sent again. One person became 3 Leads; one form fill became 2 Tasks. | Seen | Never resend a create blindly. For people, look them up by email first. For Tasks, mark the answer unknown (`ctx.ts`, `salesforce.ts`). |
| 2 | A form delivery and the sync run at the same moment and both create the person. One person became 2 Leads. | Seen | One Salesforce write at a time per workspace: a database lock around `push`. |
| 3 | A Lead deleted in Salesforce is created again after any change to that person in Claritia, even a new score. | Seen | Remember the delete and leave the person out. A new form fill by the person may create them again. |
| 4 | "Do not sync" has three gaps. A ticked record that isn't linked yet still gets written to. The box is ignored when the connected user can only read it. When the field list can't be read, held-back records are released. | Seen | Check the box in the email lookup, accept a read-only box, and never release a record unless the box was really read as unticked. |
| 5 | Unsubscribes don't tick Email Opt Out in Salesforce, and unsubscribed people go in as normal Leads. | Seen | Tick the box on unsubscribe and complaint, and on new Leads. Never untick it, except when the person signs up again. |
| 6 | With "To Salesforce", opt-outs made in Salesforce are never read, so Claritia keeps emailing them. | Seen (no read is queued) | Always read opt-outs, bounces, deletes and converted Leads, whichever direction is picked. |
| 7 | New Leads get Company "[not provided]" even when Claritia knows it. "Claritia always" on Company and Website does nothing. | Seen | Send company and website on new Leads, and follow their field rules on Leads that exist. |
| 8 | Turning Sync on sends every contact to Salesforce without asking. | Seen | Show the number of new Leads first, with three choices: only new people from now on, one list, or everyone. |

## Step 2: the sync never stops without saying so

| # | What goes wrong | Proof | Fix |
|---|---|---|---|
| 35 | A person is deleted in Claritia and their record is merged in Salesforce. Every later round fails. | Seen | Skip the merge when one side is gone. One bad record never stops a round. |
| 36 | A Campaign stops taking members after the first 200 people in 3 days. Of 500 form fills, 200 joined. | Seen | Leave out finished people before counting to 200. |
| 37 | With "To Salesforce", the last sync time stays empty and failed rounds aren't recorded. After 6 failed rounds the source still looked healthy. | Seen | Record every round, in both directions. |
| 38 | Salesforce refuses one record because the connected user lacks permission, and Claritia says to sign in again. The form delivery is marked failed even though the Lead was saved. | Seen, with a made-up refusal | Tell "no permission" from "signed out", keep the delivery as done, and name the field. |
| 39 | Form deliveries that failed while the sign-in was expired stay failed after reconnecting, until someone presses Retry now. | Read | Send them again by themselves after a reconnect. |
| 40 | Two jobs renew the sign-in at the same moment and one is refused. This happens only if our Salesforce app has refresh token rotation on. | Seen; the app's setting wasn't checked | One renewal at a time, and read the saved sign-in again before giving up. |
| 41 | Only two imports run at once across all customers. Two slow Salesforce orgs make everyone else wait. | Read | Give each customer a fair turn, and end a round early when Salesforce is slow. |
| 9 | The sign-in is revoked: nothing syncs, but the sheet still says On and no alert goes out. | Seen | Treat a refused sign-in as Reconnect, save it on the source, and alert the owners the same hour. |
| 10 | Five failed rounds in a row, such as a short Salesforce outage, stop the sync for good. With "To Salesforce", Sync now can't restart it. | Seen | Keep trying with longer waits (up to 1 hour). Only a refused sign-in needs a person. |
| 11 | The daily API limit shows as "Reconnect". | Seen | Say "API limit reached" and try again later. |
| 12 | The first import pauses, its place in the list expires, and every later round fails. The import stopped at 2 of 6 people. | Seen | Continue from the last record's time instead of a saved page link. |
| 13 | One field the connected user can't see stops the whole sync. | Seen | Ask Salesforce which fields can be read, and name the missing ones on the sheet. |
| 14 | A batch that alternates Leads and Contacts is refused, and the same batch fails every round. | Seen, using a limit documented for creates | Send Leads and Contacts in separate calls. If a batch is refused, split it. |
| 15 | Reconnecting changes settings without asking: new people stop going out and deals turn on. | Seen | A reconnect keeps every setting. |
| 16 | The company's Salesforce address changes, and we keep calling the old one. | Seen | Save the address that comes with each new token. |
| 17 | A record or Task that fails once, for example because it was locked, is never tried again. Retry on 300 rows sends 200. | Seen | Try temporary failures again by themselves (5 tries). Retry sends all picked rows. |
| 18 | On a page of 1,500 changed people, the field rules are skipped for the last 500, and Salesforce overwrites them. | Seen | Read people in groups of 1,000 until all are read. |

## Step 3: fit how companies really set up Salesforce

| # | What goes wrong | Proof | Fix |
|---|---|---|---|
| 42 | Two duplicates merged in Claritia split again when the second Lead changes in Salesforce. | Seen | Remember that both records belong to one person. |
| 43 | An edit in Claritia to a field Salesforce owns stays in Claritia only, so the two sides differ and nobody is told. This happens with the default rules. | Seen in the simulation | Show on the person that Salesforce sets this field, and don't accept an edit that can't last. |
| 44 | Clearing a value in Claritia never clears it in Salesforce, even on Two-way. | Seen in the simulation | Send the empty value when the rule lets Claritia win. |
| 45 | A rep changes a Lead's email to one another person in Claritia has. The old email comes back in Salesforce as a new Lead. | Seen | Treat it as a possible duplicate and ask, instead of creating a Lead. |
| 46 | Someone who opted out ticks consent on a form. Salesforce now allows email and Claritia still blocks it. | Seen | Decide once, and write the same answer to both sides. |
| 47 | With "Claritia always", people imported from Salesforce have that field blank, even their last name. | Seen in the simulation; the code does this on purpose | Take Salesforce's value while ours is empty. |
| 48 | Two owners change settings in two tabs, and the second save removes the first one's field rules. | Read | Save only the setting that changed. |
| 49 | Disconnect deletes our copy of the sign-in but doesn't end it at Salesforce. | Read | End it at Salesforce too. |
| 50 | Any member can link a Campaign and add statuses to it in Salesforce. Every other Salesforce setting is for owners. | Read | Owners only, or a switch for members. |
| 19 | One bad value blocks the whole person: a country sent as "US" where a name is expected, or a job title over 128 characters. | Seen that we send both; the refusal is from the docs | Send the country the way the org spells it, shorten to the field's limit, and if a field is refused, save the rest and log that field. |
| 20 | An org needs a field Claritia doesn't send, so every new Lead is refused. | Read | Default values for new Leads: Lead Source, Status, and any required field. |
| 21 | A duplicate rule in Salesforce refuses the Lead, and it stays failed. | Read | Link to the record Salesforce points at. If there isn't one, show it with Create anyway. |
| 22 | The person's owner has left the company, so the Lead is refused. | Seen that it stays out, with a made-up refusal | Create it without an owner, and log it. |
| 23 | Every email sent and opened becomes a Task. One email to 1,000 people made 2,000 Tasks, about 4 MB of the customer's paid storage. | Seen; 2 KB per Task is from the docs | Pick what goes in: forms, clicks and unsubscribes on; sends and opens off. |
| 24 | The same email on a Lead and a Contact makes the link jump between them every round. | Seen | The Contact always wins. |
| 25 | Quiet rounds keep adding rows to the log: 3 unchanged records added 3 rows every 5 minutes. A Campaign member that fails is logged again every round. | Seen | Log a row only when something changed. Stop a Campaign member after 5 tries. |
| 26 | A contact deleted in Claritia comes back when their Salesforce record changes. | Seen | Remember the delete. Adding the person again by hand brings them back. |
| 27 | Form fills made while the sync was down for more than 3 days never reach Salesforce. | Seen | Go back to the last activity that went out, up to 30 days. |
| 28 | Score fields added later in Salesforce stay empty for people already synced. | Seen | Don't count a value as sent when the field was missing. |
| 29 | Sandboxes, and companies that only allow their own login address, can't connect. | Read | "Sandbox or custom address" on Connect. |
| 30 | Since September 2025 Salesforce blocks ordinary users from approving an app their company hasn't installed. | Read | Say on Connect that a Salesforce admin must connect first, with the exact steps. Later, list Claritia on AppExchange. |

## Step 4: prove it

- Keep the fake Salesforce in `tests/pg`, with one test for each row above.
- Keep the random simulation there too, and add timeouts and refusals to it. It must end with both sides equal.
- Update `scripts/salesforce-sync-check.ts`, which still expects the old Apps page.
- One full run against a free Salesforce Developer org: connect, first sync, form fill, unsubscribe, convert, merge, delete. This needs a sign-in from the team.

## What already works

The existing 21 database tests pass. Converted Leads, merges made in Salesforce, owner and lead status staying with Salesforce, and unsubscribes that only the person can undo are covered by them. A first import of 40,000 Leads took 11 seconds of our own work, so size isn't a problem. That test had no Accounts in it (row 32).

The simulation, which had no timeouts or refusals in it, found no duplicate Leads, no lost people, no links to the wrong record, no crashed rounds, and no opt-out from Salesforce that was missed. In the access rules, a workspace can't read another's Salesforce data, and signed-in people can't read the saved sign-in.

## Running cost per month

| Item | Beta (50 teams) | Growth (500 teams) |
|---|---|---|
| Steps 1 to 4 on the server and database we have | $0 | $0 |
| Salesforce API calls (they count against each customer's own daily limit) | $0 | $0 |
| Developer org for testing | $0 | $0 |
| **Added by this plan** | **$0** | **$0** |

An AppExchange listing (row 30, later) has its own fees, not checked here.

Salesforce docs used: [Collections](https://developer.salesforce.com/docs/platform/api-rest/guide/resources-composite-sobjects-collections-create.html), [duplicate rules](https://developer.salesforce.com/docs/platform/api-rest/guide/headers-duplicaterules.html), [API limits](https://developer.salesforce.com/blogs/2024/11/api-limits-and-monitoring-your-api-usage), [app approval](https://admin.salesforce.com/blog/2025/get-ready-for-changes-to-connected-app-usage-restrictions).
