# Salesforce: the full plan

How Claritia and Salesforce stay the same without hurting each other. Rewritten in December 2026 around one idea, after reading how Conversion does it: **import everything, and let Salesforce be the boss.**

Steps 0 and 1 are built (`supabase/migrations/237_salesforce_safety.sql`, `tests/pg/salesforceSafety.pg.ts`). The rest is not. It builds on two audits: `docs/salesforce-robust-plan.md` (rows 1 to 50) and `docs/data-stages-plan.md` (A, B, C and the lettered rows). The list at the end says which step fixes which finding.

## The rules

| # | Rule | Today |
|---|---|---|
| 1 | Everything in Salesforce comes in: every Lead, Contact and Account. A record with no email is kept too, and just can't be emailed. | Step 2 |
| 2 | Salesforce is the boss. Before writing, Claritia reads the record as it is now, and fills only what's empty. | Built |
| 3 | A newer value of ours replaces theirs only when the owner picked Two-way or Claritia always for that field. On Two-way, only if nobody changed it there since both sides last agreed. | Built |
| 4 | New people from forms go out as Leads. Uploaded lists don't, unless the owner picks one list or everyone, with the number shown first. | Built |
| 5 | Opt-outs always go both ways, whatever direction is picked. Only the person can undo one. | Built |
| 6 | When Salesforce doesn't answer, Claritia looks the person up before trying again. | Built |
| 7 | One person in Claritia per Salesforce record, even when several share an email. An address still gets one email, and one unsubscribe covers them all. | Step 2 |
| 8 | A Contact's company is the Account it belongs to, not a guess from its name. | Step 2 |
| 9 | Nothing disappears without a line saying why. | Partly, step 3 |

## What goes wrong, in one picture

| Cause in the code | What it leads to | Fixed by |
|---|---|---|
| It wrote from what it remembered, not from the record as it is now | A rep's fresh edits were overwritten | Step 1, built |
| It sent the same create again when Salesforce was slow | One person became 3 Leads | Step 1, built |
| The database allows one Salesforce record per person, and one Account per company | Two Accounts for one company stop the whole import. Merged people split again. | Step 2 |
| It picks what to keep while reading, and forgets the rest | Shared emails, deleted people and records with no email are lost | Step 2 |
| One bad record stops everything after it | 0 of 30 people imported | Step 3 |
| Every failure looks the same | "Sign in again" when only one record was refused | Step 3 |

## How Conversion does it

From their own documentation. "Not said" means their documentation doesn't cover it.

| | Conversion | Claritia |
|---|---|---|
| Finding the person | Salesforce id first, then the same email, most recently updated | The same, and a Contact beats a Lead |
| Values both sides have | Fills only what's empty, by default | The same, built |
| Before writing | Reads the record first | The same, built |
| Same email on several records | One contact each. Emails and unsubscribes count per address. | Step 2 |
| Unticking Email Opt Out in Salesforce | Doesn't subscribe them again | The same |
| At the daily call limit | Changes wait in a queue | The round waits today. A queue in step 5. |
| A record that failed | A log with the reason, and a button to send it again | The same, plus retrying by itself in step 3 |
| A field added later | Old records don't get it | Fill it in for everyone, step 3 |
| An Account deleted in Salesforce | Deletes the company | Keep the company and its people |
| Records merged in Salesforce | Not said | Followed, built |

## Findings from the first version of this plan

Found by running the real import code against a fake Salesforce. **Seen** means it happened in the test. **Read** means it comes from the code.

| # | What goes wrong | Proof |
|---|---|---|
| 51 | Three Contacts share info@fern.com. Claritia keeps one person, and the other two disappear with nothing in the log. | Seen |
| 52 | Two different companies are both called Acme and have no website. The import stops. | Seen |
| 53 | An Account is renamed. Claritia makes a second company and leaves the old one behind. | Seen |
| 54 | A record is deleted for good in Salesforce while the sync is off. Claritia thinks it still exists. | Seen |
| 55 | One value the database refuses stops the import. 0 of 50 people were saved. | Seen |
| 56 | A field is turned on later. People already imported never get it, even after a full read. | Seen |
| 57 | Companies that sell to individuals use Person Accounts. "Ana Lopez" becomes a person and also a company. | Seen |
| 58 | A linked Lead loses its email and is marked opted out. Claritia ignores the change, so the person can still be emailed. | Seen |
| 59 | A Contact's company is matched by its name or website, not by the Account it belongs to. | Read |

These already work: a Lead restored from the recycle bin, a Lead that gets its email later, a bounce that stays with the old address, an opt-out that survives being unticked in Salesforce, an opt-out on one of two records with the same email, very long titles and names, and reconnecting to a different Salesforce account.

## Eight promises

The logic must keep these in every case. The ones that hold today run on random situations in every test run (`random days` in `tests/pg/salesforceSafety.pg.ts`; `SF_WORLDS` runs more of them).

| # | Promise | Tested |
|---|---|---|
| 1 | Someone who opted out on either side is never emailed. | Yes |
| 2 | No record disappears without a line saying why. | Step 3 |
| 3 | One bad record never stops the others. | Step 3 |
| 4 | The same person never becomes two Leads, even when Salesforce is slow or two jobs overlap. | Yes |
| 5 | A value typed in Salesforce is never replaced, unless the field's rule says so. | Yes, for phone |
| 6 | Someone deleted or merged stays that way until a person brings them back. | Step 2 |
| 7 | When nobody changes anything, nothing is written. | Yes |
| 8 | When both sides are quiet, they agree on every field, or the log says why they don't. | Opt-outs only. The rest in step 5. |

## Part 1: keep a full copy

**Every Lead, Contact and Account is copied as it is in Salesforce,** in a table of its own: its id, its values, when it changed, and whether it is live, converted, merged, deleted or hidden. People and companies in Claritia are made from that copy.

This is what fixes most of the bugs at once. Today Claritia decides what to keep while it reads, so anything it can't place is lost. With a copy, nothing is lost, and a new rule or field can be applied again without reading Salesforce again.

**One person per Salesforce record.**
- Three Contacts on info@fern.com are three people, each with their own name, company and history.
- Emails count per address: one email, one unsubscribe, one bounce for all three.
- A form fill joins the Contact before the Lead, then the one changed last.
- Two records of the same human show under Possible duplicates. Merging happens in Salesforce, and Claritia follows it.

**A Contact's company is its Account.** Several Accounts can share a website. A renamed Account renames its company. A Person Account never makes a company.

## Part 2: read

| Situation | What should happen |
|---|---|
| The import pauses halfway | Continue from the last record saved, using its time and id. No saved page link that can expire. |
| Thousands of records changed at the same second | Time plus id keeps the exact place, so none is skipped or read forever. |
| Records change during the read | Read the last 5 minutes again each round. A repeat changes nothing. |
| The connected user can't see a field | Ask Salesforce what is readable first, leave the field out, and name it on the sheet. |
| The opt-out field can't be seen | Import, but hold these people back from email and tell the owner. Never assume they're fine. |
| The connected user can't see Leads, or can't see Contacts | Import the one that's visible, and say the other is off. |
| One record can't be saved | Split the batch until the bad one is found, set it aside with the reason, and save the rest. |
| Accounts fail | People still come in. Their company is filled in later. |
| A record is purged, or the sync was off for weeks | A weekly check compares the list of ids and marks the missing ones. |
| Many records vanish at once | Usually a permission change. Mark them hidden, change nothing, and ask the owner. |
| Salesforce is slow or down | End the round, wait longer each time up to 1 hour, and keep going by itself. |
| One customer has a million Leads | Short rounds and a fair turn for each customer. |
| A setting changes during a round | The round finishes with the old settings, and the next one uses the new ones. |
| A field or rule is turned on later | Read everything again for that field and fill it in. |

## Part 3: clean

One cleaner for Salesforce, files, forms and the API.

| Situation | What should happen |
|---|---|
| "N/A", "-", "unknown", "test", "[not provided]", "#REF!" | Empty. A real person called Test stays when the rest looks real. |
| Hidden characters the database refuses | Removed. |
| "Dr. Jane Doe", "Jane Doe, PhD" in a full name | Title and suffix taken off first. |
| Turkey, Viet Nam, DEU, "United States (US)" | Recognized, and written back the way that Salesforce account spells it. |
| A phone that can't be read | Left as it is in Salesforce, not used for matching, and never sent back changed. |
| jane@gmial.com | Same typo fix everywhere. Matched on the fixed address, and the log shows both. Salesforce isn't corrected unless the owner turns that on. |
| linkedin.com or gmail.com as the website | Not used as the company's website. |
| Two emails in one box | Set aside with the reason. |
| Lead Company "[not provided]" or "Self" | No company made. |

A cleaned value never goes back to Salesforce just because it looks tidier. Only a real change does.

## Part 4: match

Tried in this order. The first hit wins.

| Order | Check | Result |
|---|---|---|
| 1 | The record is already linked | Same person, whatever changed |
| 2 | It's a Lead that became a Contact, or was merged in Salesforce | Move the link to the new record |
| 3 | Same email as a person with no Salesforce record yet | Link to them |
| 4 | Same email as a person who has a record | A person of their own, sharing the address |
| 5 | Nothing | Add the person |

| Situation | What should happen |
|---|---|
| The email changes in Salesforce | Update it. A block on the old address stays on the old address, but an opt-out follows the person. |
| A linked record loses its email | Keep the person, take the other changes, and take the opt-out (the opt-out is built). |
| The record never had an email | Kept, counted as "No email", and mailable once it gets one. |
| The person was deleted in Claritia | Stay deleted. Show them under Set aside, with Bring back. |
| The person asked to be erased | Never comes back, and nothing about them is kept except the block. |
| The Account was deleted | Keep the company and its people. |
| Merge of two people where one opted out | The merged person is opted out. |

## Part 5: decide

Claritia reads the record, then looks at the field's rule.

| Field in Salesforce | Salesforce unless empty (default) | Two-way | Salesforce always | Claritia always |
|---|---|---|---|---|
| Empty, and we have a value | Fill it | Fill it, unless a rep just cleared it | Leave | Fill it |
| Has a value, and we changed ours | Leave, and take theirs | Send ours, if nobody changed theirs since both last agreed. Otherwise theirs. | Take theirs | Send ours |
| Has a value, first time they meet | Take theirs | Take theirs | Take theirs | Send ours |
| We cleared ours | Take theirs back | Clear theirs (step 5) | Take theirs | Clear theirs (step 5) |

- "[not provided]" counts as empty (built). "N/A", "-" and the like in step 4.
- "(415) 555-2671" and "+14155552671" are the same phone, so nothing is written.
- **Off** means the field is never read or written.

**A form can be stricter than the field rules, never looser.** Skip never touches a record that exists. Update fills only what's empty. Built for Salesforce and HubSpot. Pipedrive, Attio, Close and the others still work the old way.

**Opt-outs have their own rule. The strictest side wins.**

| Situation | What happens | |
|---|---|---|
| Opted out on either side | Blocked here and ticked in Salesforce | Built |
| Unticked in Salesforce | Still blocked here | Built |
| An opted-out person ticks a consent box on a form | Nothing opens up, on either side | Built |
| The person signs up again from their own link | Opened here, and unticked in Salesforce | Built |
| Complaint or erasure | Never reopened | Built |
| Bounced address | Blocked here. Not ticked as an opt-out in Salesforce. | Built |

## Part 6: write

**What goes out**

| Where the person came from | Becomes a Lead |
|---|---|
| A form, a booked meeting, or added by hand | Yes, from the moment the setting is picked |
| An uploaded list, another app or the API | No, until they fill a form, or the owner picks their list or Everyone |
| Anyone Salesforce already has | Linked to that record, never made again |
| Opted out | Goes in with Email Opt Out ticked |

| Situation | What should happen | |
|---|---|---|
| No answer after sending a new Lead | Look it up twice, then wait 10 minutes before trying again | Built |
| A form and the sync at the same moment | One of them holds the email, the other waits | Built |
| No answer after sending a Task | Marked unknown, never sent twice | Built |
| "Do not sync" is ticked, or the box can't be read | Don't write, and never let a held-back record go | Built |
| A Lead was converted or merged meanwhile | Write to the record it became | Built |
| Someone edits the record between our read and our write | The gap is kept short, and only our changed fields are sent. The next round sees their edit. | Built |
| The record was deleted meanwhile | Remember it, and don't create it again. A new form fill can. | Step 2 |
| The daily limit is reached | Changes wait in a queue and go out in order | Step 5 |
| One field is refused | Save the others, and log that field | Step 5 |
| A required field is missing | Use the default the owner set, or set the person aside and name the field | Step 5 |
| A duplicate rule stops the Lead | Link to the record Salesforce names | Step 5 |
| The owner is inactive | Create it without an owner | Step 5 |

**Safety stop** (step 7). If one round would remove or clear more than 10% of linked people, and at least 50, it stops and asks the owner.

## Part 7: say what went wrong

| Kind | Examples | What Claritia does |
|---|---|---|
| Sign-in ended | Access revoked, password changed | Stop, show Reconnect, alert the owners |
| No permission | One field or object is hidden | Go on without it, and name it |
| Limit reached | Daily calls used up | Wait, and show when it continues |
| Salesforce trouble | Slow, down, locked | Try again by itself |
| Bad record | Refused value, required field | Set that record aside |
| Our mistake | Anything unknown | Set aside, keep going, alert us |

Only the first one needs the owner to act right away. The sheet always shows the last good sync, what is waiting, and what was set aside.

## The first import

1. **Connect.** Check what the user can read, and name anything missing.
2. **Import.** Everything comes in. Nothing is sent to Salesforce yet.
3. **Result.** "41,200 read: 36,900 added, 2,100 updated, 1,900 with no email, 300 set aside." The numbers add up.
4. **New Leads.** New people, One list or Everyone, with the number of new Leads before it saves. New people is picked. (Built.)

## Build steps

Each step is finished and tested before the next one starts.

| Step | What | State |
|---|---|---|
| 0 | **Tests.** A fake Salesforce that is slow, refuses, converts and shares emails, and random days run against it. | Built |
| 1 | **Stop the harm.** Read before writing, fill blanks only, forms obey Skip and Update, opt-outs both ways, "Do not sync", no double Leads or Tasks, and only new people go out. | Built |
| 2 | **Full copy, and one person per record.** The copy table, shared emails, Accounts, deleted and merged people remembered. | The biggest step. Every screen and send that finds a person by email has to change. |
| 3 | **Reading that never stops.** A bad record is set aside, the place is kept by time and id, failures say what they are, and a field turned on later is filled in. | |
| 4 | **One cleaner** for Salesforce, files, forms and the API. | |
| 5 | **A queue for writing.** Waits at the limit, retries one record at a time, clears values, handles required fields, duplicate rules and inactive owners. | |
| 6 | **Screens.** The import's result, Set aside, and the reason in the log. | |
| 7 | **Checks that keep running.** Weekly id comparison, safety stop, better duplicate rules. | |
| 8 | **Real Salesforce.** One full run on a free Developer account, with the cases above. Can be done any time, and best before step 2. | Everything so far ran on a fake one |

HubSpot and the other tools share `sync.ts`. Their tests must pass at every step.

## Going live

- **Migration 237 runs before the new code.** The new code asks for columns and functions it adds.
- **Teams already set to send everyone** are switched to New people, counted from the moment the migration runs. Their uploaded lists stop going out until the owner picks them. Nobody already in Salesforce is touched.
- Steps 2 and 5 go to our own workspace first, then one customer, then everyone, with a switch per customer back to the old logic.
- Migrations only add things. An old rule is removed after the new code is live.

## Choices already made

| Question | Default |
|---|---|
| Someone is deleted in Salesforce | They stay in Claritia |
| An Account is deleted | The company stays |
| Several people share an email | One person per record, one email per address |
| Someone who opted out ticks consent on a form | Still opted out. Only their own unsubscribe page reopens it. |
| Turning Sync on | Only new people from now on go out |
| People from Salesforce with no recorded consent | Can't be emailed, as today |

## Not in this plan

Deals, custom objects, Salesforce flows and an AppExchange listing. Problems that only affect file imports stay in `docs/data-stages-plan.md`.

## Still to check on a real Salesforce account

- That it accepts sorting and filtering by time plus id in one query, on a large account.
- What it answers for a hidden object, a locked record and a duplicate rule. The fake one uses the answers in the docs.
- Whether our Salesforce app has refresh token rotation on (row 40).

## Running cost per month

| Item | Beta (50 teams) | Growth (500 teams) |
|---|---|---|
| Server and database, steps 0 and 1 | $0 | $0 |
| The full copy, step 2: about 1 KB a record, on the server we have | $0 | $0, unless the disk fills (check when step 2 starts) |
| AI calls | $0, none are used | $0, none are used |
| Salesforce calls | $0 | $0 |
| **Added by this plan** | **$0** | **$0** |

Salesforce calls count against each customer's own daily limit. Reading before writing adds 1 or 2 calls for every 200 people sent, a few more when some were converted (measured on the fake Salesforce). With To Salesforce, reading opt-outs adds 2 calls every 5 minutes, about 580 a day.

## Where each finding is fixed

| Step | Findings |
|---|---|
| 1, built | 1, 2, 4, 5, 6, 7, 8, 31, 33, 34, 46, 58, B, D3 for writes, W1 for people and Tasks |
| 2 | 3, 24, 26, 32, 35, 42, 45, 51, 52, 53, 57, 59, M3, M4, M6 |
| 3 | 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 37, 38, 39, 40, 41, 55, 56, R6 |
| 4 | 19, C1, C2, C3, C4, C5, C6, C7, C8, D1, M5 |
| 5 | 20, 21, 22, 28, 44, 47, W2 |
| 6 | 29, 30, 43, 48, 49, 50 |
| 7 | 23, 25, 27, 36, 54, C, M1, M2 |
