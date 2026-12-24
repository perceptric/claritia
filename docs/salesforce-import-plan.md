# Salesforce import: the full plan

How to make the Salesforce import hold up with real, messy Salesforce accounts. It covers reading, cleaning, matching, deciding, saving, and what goes back to Salesforce, because Two-way is the default. Nothing here is built yet.

It builds on two audits: `docs/salesforce-robust-plan.md` (rows 1 to 50) and `docs/data-stages-plan.md` (A, B, C and the lettered rows). Every Salesforce finding has a step here. The list at the end shows which.

## What goes wrong, in one picture

| Cause in the code | What it leads to | Fixed by |
|---|---|---|
| The database allows one Salesforce record per person, and one Account per company | Two Accounts for one company stop the whole import. Merged people split again. | Part 1 |
| Claritia trusts what it remembers, not what the record says now | A rep's fresh edits get overwritten | Part 5, Part 6 |
| It forgets deletes, merges and old emails | Deleted and merged people come back | Part 1 |
| One bad record stops everything after it | 0 of 30 people imported | Part 2 |
| Every failure looks the same | "Sign in again" when only one record was refused | Part 7 |

## New findings

Found while writing this plan, by running the real import code against a fake Salesforce. **Seen** means it happened in the test. **Read** means it comes from the code.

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

The logic must keep these in every case. Each one becomes an automatic test that runs on thousands of random situations.

1. Someone who opted out on either side is never emailed.
2. No record disappears without a line saying why. Records read = added + updated + unchanged + set aside.
3. One bad record never stops the others.
4. The same person never becomes two Leads, even when Salesforce is slow or two jobs overlap.
5. A newer value is never replaced by an older one, unless the field rule says so.
6. Someone deleted or merged stays that way until a person brings them back.
7. Running the import twice gives the same result as running it once.
8. When both sides are quiet, they agree on every field, or the log says why they don't.

## Part 1: remember more

**People and companies can have several Salesforce records.**
- One record is the main one. The others are kept as extra links.
- A Contact beats a Lead. Between two of the same kind, the current main one stays, so it doesn't jump back and forth.
- The main record sets the values. Extra records only fill blanks. An opt-out on any of them counts.

**Links keep a state:** live, deleted, merged, hidden or held. A deleted link is remembered, not forgotten.

**Every email a person had is remembered.** An old or merged address leads back to the same person.

**Contacts follow their Account.** Read the Account's id and use that link, instead of guessing from the company name.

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
| 3 | Same cleaned email as a person | Link to them |
| 4 | Same email as one a person used to have | Link to them |
| 5 | Similar name with the same phone or company | Add the person, and suggest a duplicate |
| 6 | Nothing | Add the person |

| Situation | What should happen |
|---|---|
| Several people share one email, like info@ | One person in Claritia, because an address can only get one email. All the records are linked, the log names each, and Health lists them. Nobody's name overwrites another's. |
| The email changes to a new address | Update it and remember the old one. |
| The email changes to one another person has | Change nothing, suggest a duplicate, and don't create a Lead. |
| A linked record loses its email | Keep the person and their email, still take the other changes, and still take the opt-out. |
| The record never had an email | Set aside as "No email", counted, and picked up when it gets one. |
| The person was deleted in Claritia | Stay deleted. Show them under Set aside, with Bring back. |
| The person asked to be erased | Never comes back, and nothing about them is kept except the block. |
| Both sides merged people in opposite ways | Follow Salesforce for its records, keep one person here, and log it. |
| One side of a merge is already gone | Skip that merge and continue. |
| Merge of two people where one opted out | The merged person is opted out. |

**Companies:** the linked Account first, then the website, then the name together with the country. Several Accounts can point at one company. A renamed Account renames its company. Person Accounts never make a company.

## Part 5: decide

One function picks every value. It looks at four things: the value both sides last agreed on, Salesforce now, Claritia now, and the field's rule.

| What changed | Two-way | Salesforce unless empty | Salesforce always | Claritia always |
|---|---|---|---|---|
| Nothing | Leave | Leave | Leave | Leave |
| Only Salesforce | Take it | Take it | Take it | Keep ours, send it back |
| Only Salesforce, now empty | Clear ours | Keep ours, send it back | Clear ours | Keep ours, send it back |
| Only Claritia | Send it | Send only if theirs is empty | Not allowed, field is locked here | Send it |
| Only Claritia, now empty | Clear theirs | Take theirs back | Not allowed | Clear theirs |
| Both | Newest wins, Salesforce on a tie | Salesforce | Salesforce | Ours |
| First time they meet, one is empty | Fill the empty one | Fill the empty one | Take theirs. If theirs is empty, keep ours here only | Ours, or theirs if ours is empty |
| First time they meet, both filled | Salesforce | Salesforce | Salesforce | Ours |

- **Junk counts as empty before this table is used.** "N/A" can never win.
- **Same after cleaning means unchanged.** "(415) 555-2671" and "+14155552671" are the same phone.
- **Off** means the field is never read or written.
- **Each decision saves its reason,** so the log can say "Kept: typed by Ana on 3 March".

**Opt-outs have their own rule. The strictest side wins.**

| Situation | What should happen |
|---|---|
| Opted out on either side | Blocked here and ticked in Salesforce |
| Unticked in Salesforce | Still blocked here |
| The person opts in again on a form | Send one confirmation email. Both sides open up when they click it. |
| Complaint or erasure | Never reopened |
| Bounced address | Blocks that address only. A new address starts clean. |

## Part 6: write

**Into Claritia.** Each page is saved whole with its links and its place in the list, so a crash repeats a page and never half-saves one.

**Into Salesforce.** One gatekeeper makes every write: the sync, form deliveries, activity and Campaigns.

1. Take the customer's turn. One write at a time per customer.
2. Read the records as they are now.
3. Use the decision table again.
4. Send only the fields that differ.
5. Check each answer on its own, and save it.

| Situation | What should happen |
|---|---|
| No answer after sending a new Lead | Look it up by email before trying again. |
| Someone edits the record between our read and our write | The gap is kept as short as possible, and only our changed fields are sent. The next round sees their edit. |
| The record was deleted meanwhile | Remember it, and don't create it again. A new form fill by the person can. |
| A Lead was converted meanwhile | Follow it to the Contact and write there. |
| "Do not sync" is ticked, or can't be read | Don't write. |
| One field is refused | Save the others, and log that field. |
| A required field is missing | Use the default the owner set. If there is none, set the person aside and name the field. |
| A duplicate rule stops the Lead | Link to the record Salesforce names. |
| The owner is inactive | Create it without an owner. |
| The record is locked | Try again, up to 5 times. |
| A form is set to Skip | Never touch an existing record. |

**Safety stop.** If one round would remove or clear more than 10% of linked people, and at least 50, it stops and asks the owner. This catches a wrong mapping, a permission change or a mass delete.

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
2. **Import.** People and companies come in. Nothing is sent to Salesforce yet.
3. **Result.** "41,200 read: 36,900 added, 2,100 updated, 1,900 with no email, 300 set aside." The four numbers add up.
4. **Choose what goes out.** Nobody, new people from now on, one list, or everyone, with the number of new Leads next to each. New people from now on is picked.
5. **Undo.** For 30 days the owner can undo the first import. People changed since then stay.

## Build steps

Each step is finished, tested and merged before the next one starts.

| Step | What | Main places | Done when |
|---|---|---|---|
| 0 | **Safety net.** Put the fake Salesforce and the random simulation in the test suite, add slow answers, refusals and shared emails, and add fast-check. Write the eight promises as tests. | `tests/pg` | The tests fail for the known reasons |
| 1 | **Stop the harm.** Form overwrite, opt-outs in both directions, opt-out with no email, "Do not sync", and no mass send when Sync is turned on. | `delivery/rules.ts`, `salesforce.ts`, `sync.ts` | Promise 1 passes |
| 2 | **Memory.** Several records per person and company, link states, old emails, Account links, Person Accounts. | Two migrations, `sync.ts`, `contacts_merge_server` and the 15 other database functions that use links | Promise 6 passes |
| 3 | **Reading that never stops.** Place by time and id, readable fields, split and set aside, kinds of failure, waits, fair turns. | `salesforce.ts`, `ctx.ts`, `run.ts`, `crmSync.ts`, `sources_due` | Promises 2 and 3 pass |
| 4 | **One cleaner.** | `contacts/clean.ts`, `email/address.ts`, `emails/people.ts`, `forms/submit.ts`, the API route | Same person, same result from every way in |
| 5 | **One decision and one gatekeeper.** | New `sources/decide.ts` and `sources/gate.ts`, replacing the rules in `map.ts`, `sync.ts` and `delivery` | Promises 4, 5, 7 and 8 pass |
| 6 | **Screens.** First import, Set aside, the reason in the log, shared emails and duplicates in Health, undo, locked fields on the person. | `SalesforceSync`, `SalesforceLog`, `SalesforceHealth` | Every set-aside record can be seen and fixed |
| 7 | **Checks that keep running.** Weekly id comparison, safety stop, better duplicate rules, quieter log and Tasks. | A weekly job, `contact_dupes_find` | A purged record is found within a week |
| 8 | **Real Salesforce.** One full run on a free Developer account, with the cases above. | `scripts/salesforce-sync-check.ts` | The checklist passes |

HubSpot and the other tools share `sync.ts`. Their existing tests must pass at every step, and the new behavior stays on Salesforce until step 8 is done.

## Turning it on safely

1. **Practice mode.** For each connected customer, step 5 runs next to the old logic for a few days. It writes nothing and logs where it would decide differently.
2. **Our own workspace first,** then one customer, then everyone.
3. **One switch per customer** goes back to the old logic. The new tables stay, so nothing is lost either way.
4. **Migrations only add things.** The old "one record" rule is removed after the new code is live. Migrations still run by hand, so step 2 needs a server run.
5. **After the switch,** one full read fills what the old logic missed.

## Choices already made

These are the defaults. Any of them can be changed before building.

| Question | Default |
|---|---|
| Someone is deleted in Salesforce | They stay in Claritia, marked "Removed from Salesforce" |
| Several people share an email | One person with several records |
| Someone who opted out signs up again | A confirmation email first |
| Turning Sync on | Only new people from now on go out |
| People from Salesforce with no recorded consent | Can't be emailed, as today |
| Records set aside | Kept 90 days |

## Not in this plan

Deals, custom objects, Salesforce flows and an AppExchange listing. Problems that only affect file imports stay in `docs/data-stages-plan.md`.

## Still to check on a real Salesforce account

- That it accepts sorting and filtering by time plus id in one query, on a large account.
- What it answers for a hidden object, a locked record and a duplicate rule. The fake one uses the answers in the docs.
- Whether our Salesforce app has refresh token rotation on (row 40).

## Running cost per month

| Item | Beta (50 teams) | Growth (500 teams) |
|---|---|---|
| Server and database | $0 | $0 |
| AI calls | $0, none are used | $0, none are used |
| Salesforce calls | $0 | $0 |
| **Added by this plan** | **$0** | **$0** |

Salesforce calls count against each customer's own daily limit. The weekly check of 200,000 records uses about 100 calls, and reading before writing adds up to 2 calls for every 200 people.

## Where each finding is fixed

| Step | Findings |
|---|---|
| 1 | 4, 5, 6, 7, 8, 31, 46, 58, B |
| 2 | 3, 24, 26, 32, 35, 42, 45, 51, 52, 53, 57, 59, M3, M4, M6 |
| 3 | 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 37, 38, 39, 40, 41, 55, R6 |
| 4 | 19, C1, C2, C3, C4, C5, C6, C7, C8, D1, M5 |
| 5 | 1, 2, 20, 21, 22, 28, 33, 34, 44, 47, 56, D3, W1, W2 |
| 6 | 29, 30, 43, 48, 49, 50 |
| 7 | 23, 25, 27, 36, 54, C, M1, M2 |
