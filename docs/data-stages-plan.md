# The five stages of customer data: audit and advice

How people and companies get into Claritia and out to Salesforce, stage by stage: **Read, Clean, Match, Decide, Write**. For each stage: what works, what breaks, and how to make it robust. Nothing here is built yet.

**How it was checked.** The real code ran on a test database with messy inputs. **Seen** means the failure happened in that test. **Read** means it comes from reading the code and wasn't reproduced. All the people and files were made up, so this doesn't say how many customers are affected. "Row 31" and similar point to `docs/salesforce-robust-plan.md`.

**The main finding.** Each way in has its own version of these stages. The same person cleaned up by the Salesforce sync comes out worse from a file:

| | First name | Phone | Country | Company |
|---|---|---|---|---|
| Typed in all of them | JANE | (415) 555-2671 | United States | Acme Inc. |
| Salesforce sync | Jane | +14155552671 | US | Linked to Acme, acme.com |
| File import | JANE | (415) 555-2671 | Lost | A text field, no company made |

The advice in one line: **one path with five steps, used by files, forms, the API and Salesforce alike.**

## Fix first

| # | What goes wrong | Proof | Fix |
|---|---|---|---|
| A | A file exported from Salesforce or another CRM has an opt-out column. Import saves it as a plain text field. If the consent box is ticked, the opted-out person becomes subscribed and nothing blocks emailing them. | Seen | Recognize opt-out, unsubscribed and bounced columns, and block those people even when the box is ticked. |
| B | A form that sends to Salesforce overwrites a Lead that is already there, even with "Skip" (row 31). | Seen | Read the record first. Skip leaves it alone, Update fills only blanks. |
| C | The nightly duplicate check compares everyone who shares a phone number with everyone else. 300 people on one office number took 1 second, 2,000 took 32 seconds and stored 2 million pairs (300 MB). All workspaces run in one go, so a slow one holds up the rest. | Seen for the time and size; Read for the shared run | Ignore a phone number that more than 3 people share. Run each workspace on its own. |

## 1. Read

**Works:** files up to 250 MB and a million rows, picking up where it stopped after a crash, commas, semicolons and tabs, quoted values.

| # | What goes wrong | Proof | Fix |
|---|---|---|---|
| R1 | A file saved by Excel on Windows loses its accents for good: Renée becomes Ren�e. A "Unicode text" file can't be read at all. | Seen | Detect the encoding before reading. The code for this already exists in `src/lib/contacts/csv.ts`; the import screen doesn't use it. |
| R2 | One stray quote mark swallows the rest of the file. Of 1,000 people, 11 came in and 0 were reported as skipped. | Seen | Stop a value that runs over many lines, set that row aside, and carry on. |
| R3 | A title line above the header hides every column, so nobody can be imported until the file is edited. | Seen | Look for the header in the first 10 lines. |
| R4 | Columns are guessed wrong: "Emails Sent", "Do Not Email" and "Email Unsubscribed" are taken as the email, "Hotel" as the phone. | Seen | Look at the values too: an email column holds emails. |
| R5 | Skipped rows are only counted. Nobody can see which rows or why. | Read | Keep the rejected rows with a reason, and offer them as a file to download. |
| R6 | From Salesforce: one bad record or an expired cursor stops everything (rows 12, 13, 32, 35). | Seen | Set the bad record aside and carry on. |

**Make it robust:** keep the original row until the import is confirmed, set bad rows aside with a reason, and end every import with a total that adds up: rows in the file = added + updated + set aside.

## 2. Clean

**Works:** email clean-up, Gmail dots and plus signs, valid phone numbers when the country is known, ALL CAPS names (Salesforce and forms), throwaway domains.

| # | What goes wrong | Proof | Fix |
|---|---|---|---|
| C1 | There are three cleaners: one for files, one for Salesforce, and forms do their own. Results differ, as in the table above. | Seen | One cleaner for every way in. |
| C2 | "N/A", "-", "null", "none", "Unknown" and "#REF!" are saved as real names, titles, phones and companies. | Seen | Treat them as empty. |
| C3 | Typos in email domains are fixed in files only. From Salesforce, jane@gmial.com is dropped as throwaway and jane@gmail.con is kept as a work address. | Seen | Same fix everywhere. |
| C4 | Country names are missed: Turkey, Ivory Coast, Viet Nam, Brasil, DEU, "United States (US)". Files only accept two letters. The country also decides who may be emailed and how a phone is read. | Seen | A full list of names and codes. |
| C5 | Full names split badly: "Dr. Jane Doe" becomes first name "Dr.", and "Jane Doe, PhD" becomes first name "PhD". In files, "Doe, Jane" becomes "Doe,". | Seen | Strip titles and suffixes before splitting. |
| C6 | Seniority is wrong for "Assistant to the CEO" and "Partner Manager" (both C-level) and "Vice-President Sales" (C-level). | Seen | Fix the rules, and leave it empty when unsure. |
| C7 | A phone that can't be read is saved as it is: "none", "0000000000", two numbers in one box. | Seen | Keep the original text aside, and leave the phone empty. |
| C8 | A linkedin.com, facebook.com or gmail.com page counts as the company's website, so unrelated companies become one. | Seen | Never use social or free-email sites as a company's domain. |
| C9 | "1.234,50" is read as 1.23, "31/12/2026" is dropped, and "2026-02-31" is accepted. | Seen | Detect the format from the whole column and refuse impossible dates. |

**Make it robust:** one cleaner, run twice gives the same answer, the original value is kept, and a value it can't read becomes empty and not a guess.

## 3. Match

**Works:** the same cleaned email is always one person.

Tested on 5,100 made-up records, with 1,200 people entered twice the way it really happens (second email, nickname, typo, new job) and 700 look-alikes who are different people:

| Way of finding duplicates | Real duplicates found | Suggestions that were right |
|---|---|---|
| Today, people from a file | 17% | 18% |
| Today, after proper cleaning | 53% | 39% |
| Better rules in our own database | 76% | 99% |
| Splink, first try with little tuning | 59% | 96% |

Read this as a direction. I wrote both the rules and the test data, nicknames included, so real results will be lower. It still shows two things: cleaning alone triples what today's check finds, and Splink isn't needed yet.

| # | What goes wrong | Proof | Fix |
|---|---|---|---|
| M1 | Most suggestions are wrong because people share an office phone number. | Seen | Same phone counts only with a similar name, and never for a number shared by more than 3 people. |
| M2 | Nicknames, typos and swapped names are missed. | Seen | Add those rules. The text-similarity tool is already in the database. |
| M3 | A merged person comes back. After merging Jane's two records, a file with her old email made a new Jane. | Seen | Remember every email a merged person had, and send it to the kept record. |
| M4 | One company becomes several: Acme, "Acme Inc.", "ACME, Inc", acme.com and acme.io made 5. There is no duplicate check or merge for companies. | Seen for the 5; Read for the missing merge | Compare names without Inc, GmbH and the like. Add company duplicates and merge. |
| M5 | The API's event route doesn't clean the email the same way, so Jane.Doe@gmail.com became a second person. | Seen | Same cleaner. |
| M6 | A deleted person comes back with the next file. | Seen | Ask before bringing back people the team deleted. |

**Make it robust:** three outcomes. Sure (same email or a remembered email): join. Likely: suggest to a person. Unsure: leave apart. Never merge on a guess, and make every merge possible to undo.

## 4. Decide

**Works:** a value typed by a person beats every other source, and an empty value never wipes a filled one.

| # | What goes wrong | Proof | Fix |
|---|---|---|---|
| D1 | Junk beats real data. A file with "N/A" replaced "VP Sales". Salesforce's "unknown" replaced a title the person had typed in a form. | Seen | Fixed by C2: junk is empty, and empty never wins. |
| D2 | The latest file wins over the earlier one, even when it's two years old. Inside one file, Salesforce rows keep the last one and files keep the first one. | Seen inside one file; Read for old files | Ask once per import: fill only blanks, or update. Fill blanks is the default. |
| D3 | The Salesforce rules aren't checked against the record as it is right now (rows 33, 34, 43, 44, 47). | Seen | Read first, then decide. |

**Make it robust:** one function decides every field for every way in, and saves why ("kept: typed by Ana"). Test it with thousands of random cases (fast-check).

## 5. Write

**Works:** a file batch is saved whole or not at all. In a simulation of 500 workspaces, the sync made no duplicate Leads and lost no one when Salesforce answered normally.

| # | What goes wrong | Proof | Fix |
|---|---|---|---|
| W1 | Duplicate Leads when Salesforce is slow or two writes overlap (rows 1, 2). Deleted Leads come back (row 3). | Seen | One gatekeeper for every Salesforce write, one at a time per customer. |
| W2 | One refused record fails the batch, or reads as "sign in again" (rows 19, 38). | Seen | Handle each record on its own and name the real reason. |
| W3 | An import can't be undone from the Audiences screen. | Read | Save what each import changed, and add Undo. |

**Make it robust:** before a big change, show what will happen: 312 new, 88 updated, 4 set aside. Write only what changed, record it, and allow undo.

## Build order

| Step | What | Fixes |
|---|---|---|
| 1 | The three urgent fixes | A, B, C |
| 2 | One cleaner for files, forms, the API and Salesforce | C1 to C9, D1, M5, R1, and part of Match |
| 3 | The gatekeeper for Salesforce writes | D3, W1, W2 |
| 4 | Imports that set bad rows aside, show what will happen, and can be undone | R2 to R6, D2, W3 |
| 5 | Better matching, remembered emails, company merge | M1 to M4, M6 |

Each step ships on its own. Existing people need one clean-up run after step 2, shown to the team before it changes anything.

## Tools

| Tool | Advice |
|---|---|
| fast-check (free, MIT) | Add in step 2, for tests only. |
| libphonenumber-js, pg_trgm | Already installed. Use them in every way in. |
| Splink (free, MIT) | Not now. Try again if the rules miss too much on real data. |

## Running cost

| | Beta, 50 teams | Growth, 500 teams |
|---|---|---|
| Added cost a month | $0 | $0 |

It all runs on the server and database Claritia already has. No AI calls.
