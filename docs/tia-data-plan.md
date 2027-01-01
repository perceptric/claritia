# Tia reads, asks and changes: people, records and forms in the chat

The audit of what Tia could reach in January 2027, and the build that fills the gaps. It carries on Part 3 and Part 7 of `docs/tia-business-map-plan.md` (a tool for every action; access and safety).

**Done means:** someone types "What do we know about ana@acme.com?" and gets the whole record. They type "Add a person" and get a form to fill in. They type "Delete the Old leads list" and get a Confirm card that names it. None of it can reach another team's data.

## 1. What the audit found

| Gap | Where it was |
|---|---|
| Tia couldn't find, read, add, edit, tag or remove a person. She saw lists as names and counts | `src/lib/agent/tools.ts` |
| A long tool answer was cut at 8,000 characters with no sign of it, so she could take part of the data for all of it | `agentTurn` in `src/lib/agent/agent.ts` |
| Form answers stopped at the latest 50, with no next page | `get_answers` in `src/lib/forms/mcp.ts` |
| The only thing to press in a chat was the Confirm card. Missing details had to be typed as a sentence | `TiaThread` in `src/components/app/AgentBar.tsx` |
| No way to make or rename a list, tag, field or segment, and no way to delete anything but a campaign's piece | `src/lib/agent/tools.ts` |
| Tools run on the full-access connection, so each one has to remember to keep to its workspace | `ctx.sb` in `src/app/api/agent/route.ts` |

What was already sound: sends and publishing wait for an owner's Confirm, a card's token works once, and a turn that stops keeps what it made.

## 2. The rules

- **The database decides who sees what.** The new tools use the signed-in person's own connection (`ctx.person.sb`), so row security keeps them to what that person can open. Only the two writes the database keeps for the server (`contacts_upsert`, `contact_update`) use the server's, after the person's connection has found the record.
- **Only in a chat with a person.** Tia's background tasks and the MCP server don't get these tools.
- **Same rules as the app.** Each change calls the function its screen calls. Erasing a person is for owners; adding someone who hasn't agreed to email is for owners.
- **Deletes always wait for Confirm.** The card names each item and holds its id, so a rename or a new item in the meantime changes nothing else. So do changes to several people, and adding anyone to a list, because a list can start a workflow.
- **Nothing is cut in silence.** A long answer says it was cut and how to get the rest.

## 3. The tools

| Tool | What it does | Waits for |
|---|---|---|
| `find_people` | Search by words, list, segment, tags or a ready-made view, 50 at a time | Nothing |
| `get_person` | One person: details, custom fields, email status, lists, tags, answers, emails, workflows, visits, notes, changes | Nothing |
| `look_up` | Any of the workspace's other records, with filters, order, pages and a count | Nothing |
| `save_person` | Adds or edits one person with what was said | Nothing |
| `person_form` | A form to add or edit a person, already filled in, with the team's own fields | The person's Save |
| `ask_details` | A form of Tia's own for anything else she needs. The answers come back to her and she carries on | The person's Continue |
| `change_people` | Adds to or takes off lists and tags | Confirm, but for one person's tags or taking them off a list |
| `save_record` | Makes or renames a list, tag, field or segment (a segment from a sentence) | Nothing |
| `delete_records` | People, lists, tags, fields, segments, forms, answers, draft emails, workflows, campaigns, landing pages | Confirm |

`look_up` reads a list of tables and columns written down in `src/lib/agent/records.ts`. Keys, tokens, email bodies and the variables of sent emails aren't on it.

## 4. Forms in the chat

A tool can answer with a form in place of a result. The form is kept with the chat like a Confirm card (`agent_chats.pending.form`), so it's still there after a reload and its token works once. The server checks every answer against the form it kept, never one the browser sends. Fields are drawn with the app's own controls.

- `person_form` saves directly. No call to Claude.
- `ask_details` turns the answers into the person's next message, and Tia carries on from there.
- Up to 12 fields. It never asks for a password, a card number or an ID number.

## 5. Order of work

| Step | Check |
|---|---|
| 1. The person's connection in the chat's route; cut answers say so; pages for answers | `tests/agentForms.test.ts` |
| 2. Reading: `find_people`, `get_person`, `look_up` | `tests/pg/tiaData.pg.ts`, with two teams |
| 3. Changing: `save_person`, `change_people`, `save_record`, `delete_records` | Same file, owner and member |
| 4. Forms: the kept form, its checks, the card | `tests/agentForms.test.ts`, `scripts/tia-form-check.ts` in a browser, light, dark and phone |

One small migration, `271_people_pages.sql`: `audience_people` can skip rows, so pages are whole even for people imported in the same second, and `audience_ids` gives everyone in a list, segment or tag at once. It adds to what's there, so going back is one revert of the code.

## 6. Running cost

No new servers or services. The nine tools and the new lines add about 2,600 tokens to the cached part of each call. At 200 messages a team a month and three calls a message, at $2 in and $10 out per million for Sonnet 5.5, with cached reads at a twentieth ("check"):

| A month | Beta (50 teams) | Growth (500 teams) |
|---|---|---|
| The longer tool list, cached | +$8 | +$80 |
| What the lookups return (a guess: one message in four, 2,000 tokens, sent once and read again once) | +$13 | +$130 |
| Total | **+$21** | **+$210** |

Saving a person form costs nothing, and a segment from a sentence is about $0.006, as in Audiences.

## 7. Left for later

- **Workflow steps.** Tia still can't change what's inside a workflow; that stays in its editor.
- **After Confirm, the turn ends.** Carrying on by herself is Part 6 of the business map plan.
- **Erasing and old chats.** `contact_erase` clears a person's records, but words about them in a teammate's past chats stay until that chat is deleted. Worth a follow-up, since Tia can now say more about people.
