# Tia runs the whole product

The plan for three things: a map of each customer's business, a tool for every action in Claritia, and jobs Tia carries through to the end. Step 1 is built (what it became is at the end of Part 2). Steps 2 to 5 aren't. It was written against `main` at 8606e54 (December 24, 2026).

**Done means:** someone types "Plan a full campaign: social and emails" in a new workspace. Tia knows what the business sells and to whom, checks what's set up, shows one plan, makes every draft after one approval, and asks before anything goes live.

Contents:
1. What's missing today
2. The business map
3. A tool for every action
4. What's ready
5. Picking the path
6. Jobs that finish
7. Access and safety
8. Order of work
9. Checks
10. Running cost
11. Not in this plan

---

## 1. What's missing today

| Gap | Where |
|---|---|
| Tia never sees the brand brief, so she asks what the company promotes | `extraFor()` in `src/app/api/agent/route.ts` |
| No tools to build or change audiences and workflows, or to read Identity, Performance and Domains | `src/lib/agent/tools.ts` |
| The Blog's Tia is separate, and the chat can't use it | `src/app/api/blog/tia/route.ts` |
| After Confirm, one tool runs and the turn ends | `agentConfirm` in `src/lib/agent/agent.ts` |
| Tools run on the full-access database connection, so row security doesn't protect them | `ctx.sb` in `src/app/api/agent/route.ts` |
| 9 of the 24 skills are waiting on tools | `ready: false` in `src/lib/agent/skills/defs` |
| Her instructions disagree: one line says she writes blog posts, another says never to | `agent.ts` line 63, `route.ts` line 130, `tiaTask.ts` line 110 |

The tools in Part 3 were already listed in `docs/tia-skills-plan.md` Part 6. This plan builds that list and doesn't replace it.

---

## 2. The business map

Every workspace shares the same types and has its own private items.

### Types

They live in code, `src/lib/business/types.ts`. Names and fields follow schema.org where it has the type, through `schema-dts` (Apache 2.0, types only, a dev dependency).

| Type | schema.org | Example |
|---|---|---|
| Offer | Product, Service, Offer | Wedding cakes |
| Audience | Audience | Engaged couples |
| Problem | ours | No time for tastings |
| Proof | Review, or ours | 400 weddings since 2015 |
| Competitor | ours | The hotel's own bakery |
| Goal | ours | 40 tastings by June |

| Link | From | To |
|---|---|---|
| is for | Offer | Audience |
| solves | Offer | Problem |
| has | Audience | Problem |
| backs up | Proof | Offer |
| competes with | Competitor | Offer |
| promotes | Campaign | Offer |
| speaks to | Campaign | Audience |
| works toward | Campaign | Goal |

### Tables: `235_business_map.sql`

**`business_items`**
- `workspace_id`, `kind`, `name`, `summary`, `rev`
- `status`: suggested, confirmed or dismissed
- `source`: website, person or Tia, with the page address and the sentence it came from
- `created_by`, `confirmed_by` and their dates
- Unique on workspace, kind and lowercased name, so a second read can't add duplicates or bring back something dismissed

**`business_links`**
- `workspace_id`, `from_item`, `to_item`, `kind`, `status`, `source`
- Both ends are foreign keys on `(workspace_id, id)`. The database itself refuses a link between two customers.

**`campaign_business`** (comes with step 3, when Tia's campaigns first use it)
- `workspace_id`, `plan_id`, `item_id`, `kind`, with the same two-column keys

Members read their own workspace's rows and write only through functions. Limits: 200 items and 600 links a workspace.

### Filling it

1. The brand read already opens the customer's site. Add one step to `worker/brandRead.ts`.
2. Code reads the page's own schema.org data (`application/ld+json`) first. That needs no AI.
3. One Claude call through the step cache suggests the rest from the page text. Every suggestion must quote its page. Code drops any whose quote isn't on that page.
4. The person confirms, edits or dismisses each one.
5. Later, Tia can suggest an item from a chat. It waits for the person like any other.

The prompt is our own: our items are far simpler than the ones Graphiti's prompts are for, so nothing was taken from it.

### The screen

Settings › Business, beside Brand. One table of items grouped by type, with Confirm, Edit and Dismiss, and a side sheet for one item, its links and its source. A drawn map comes later, if people ask for one.

### What Tia gets

- **In every chat:** a summary of confirmed items, about 400 tokens, plus the brand brief.
- **When she needs more:** `business_find` and `business_get`.
- **To add:** `business_suggest`, which only makes suggestions.
- **Goal and audience notes** in `tia_notes` stay where they are for now.

`tiaTask.ts` gets the same summary, so tasks given to Tia know the business too.

### As built (step 1)

| Part | Where |
|---|---|
| Tables, limits, who may write | `supabase/migrations/235_business_map.sql` |
| Types and links | `src/lib/business/types.ts` |
| The site's own schema.org data, read with no AI | `src/lib/business/schemaOrg.ts` |
| The Claude read, with every quote checked | `src/lib/business/fromSite.ts`, run by `worker/businessRead.ts` beside the brand reader |
| What Tia reads | `src/lib/business/server.ts`, in `/api/agent` and `src/lib/campaigns/tiaTask.ts` |
| Tia's tools | `src/lib/agent/businessTools.ts` |
| The screen | `src/components/app/business/BusinessPage.tsx` |
| Caching (Part 10) | `agentTurn` in `src/lib/agent/agent.ts`, `cacheChat` in `src/lib/forms/claude.ts` |
| Checks | `tests/business.test.ts`, `tests/agentCache.test.ts`, `tests/pg/businessMap.pg.ts`, `tests/db/leaks.sql`, `scripts/business-check.ts` |

- **Only a signed-in person can confirm.** The database refuses it from the server's own connection, so neither the reader nor Tia can make something true.
- **Settled items stay settled.** Reading the site again adds what's new and never changes, repeats or brings back an item a person confirmed or dismissed.
- **Workspaces that already have a brand** get their first suggestions from Import from website, which also reads the brand again.
- **An import shows its progress** from the click to its end (`src/lib/business/importState.ts`). It follows the reader's saved steps, because `scan_status` says done after the quick look at the home page, long before the suggestions are in.
- **The map never gets in the way.** When the read fails, the brand read still finishes. When the map can't be loaded, the chat still opens.

---

## 3. A tool for every action

### The list of actions

`src/lib/agent/actions.ts` names every action in Claritia. Each has either a tool or a written reason why Tia can't do it ("Billing: a person only").

`tests/tiaCoverage.test.ts` reads the code for every database call in `src/components` (149 different names today) and every writing API route (107 handlers). It fails when one isn't on the list. That keeps coverage true as the product grows.

### New tools, by step

| Area | Tools |
|---|---|
| Business | `business_find`, `business_get`, `business_suggest` |
| Setup | `whats_ready` |
| Audiences | `audience_overview`, `audience_stats`, `find_people_in`, `save_segment`, `tag_people`, `list_duplicates`, `check_list` |
| Workflows | `list_workflows`, `get_workflow`, `create_workflow`, `change_workflow`, `publish_workflow`, `pause_workflow` |
| Results | `workspace_numbers`, `form_overview`, `form_results`, `visitor_feed` |
| Blog | `list_posts`, `get_post`, `draft_post`, `change_post`, `publish_post` |
| Domains | `domain_status` (reads only; adding a domain stays with a person) |

Every one wraps a function or module that exists, such as `workflow_save`, `audience_segment_save`, `src/lib/workflows/fromWords.ts` and `src/lib/workflows/publish.ts`. Lists stop at 50 and give the total.

**Blog rule, settled:** campaigns still hold no blog posts. Tia may write posts in Blog when asked. All three instruction lines say the same.

---

## 4. What's ready

`whats_ready` answers in one call, from the database, with no AI:
- sending domain: verified, waiting or missing
- social accounts connected
- forms live, and people who can be emailed
- blog site connected
- emails left on the plan this month

Each action also names what it needs. For example, `schedule_campaign` needs a verified domain and at least one person. Code checks this before the tool runs, so a wrong guess by Tia can't get past it. The answer says what's missing and links to the page that fixes it.

---

## 5. Picking the path

1. **The map** says what to promote and to whom.
2. **What's ready** says what can be done now.
3. **Skills** are the routes. A skill lists its tools in order, and the 24 skills are already picked by goal.
4. **Each tool's description** says when to use it and when to use another one.

With these, Tia has about 70 tools. Two ways of giving them to her are compared on the requests in Part 9: all of them, cached, or a core set with the rest found through Claude's tool search. The one that picks right more often ships.

---

## 6. Jobs that finish

A single change still happens in the chat as it does today. A request that needs several steps becomes a job.

1. Tia writes the whole plan in one call: 2 to 12 steps in plain words, each tied to one tool with its inputs filled in. An input can be the result of an earlier step.
2. The person sees one card with every step, and can remove or reword a step before Approve.
3. Code runs the steps in order and fills in earlier results, such as the new form's address. Claude isn't called between steps. Tia is called again only when a step fails or needs a choice.
4. A step can only use the tool that was approved for it.
5. Everything that sends, schedules or publishes waits at the end as Needs you, each with its own Confirm.

### Tables: `236_tia_jobs.sql`

- `tia_jobs`: workspace, person, chat, goal, status
- `tia_job_steps`: position, words, tool, status, what it made, error

### When something goes wrong

- **The tab closes:** progress is saved after each step. The job pauses and carries on when the person returns. Steps run with the person's own sign-in, so they don't run while the person is away.
- **It stops in the middle of a step:** the step is checked before it runs again. If its draft exists, the job uses that draft. A send or publish is never retried on its own.
- **A step fails:** the job stops there, says what happened, and offers Retry or Skip. Finished drafts stay.
- **Someone else edited the item:** the `rev` check refuses the save, and Tia reads it again.

---

## 7. Access and safety

| Tia may | Examples |
|---|---|
| Do without asking | Read, make drafts |
| Do when asked, with undo | Change existing drafts and campaigns |
| Do after Confirm | Send, schedule, publish, pause a live workflow, tag people, save a segment, delete |
| Never do | Billing, API keys, team members, deleting the workspace |

- **The person's own access.** In chat, tools use the signed-in person's connection (`auth.sb`). Row security then applies, and most functions already check membership this way. The full-access connection stays only for functions that need it, such as `workflow_publish`, after a check that the item is in this workspace.
- **Tasks given to Tia** run with no one signed in. They keep the full-access connection, always through functions that take the workspace, and still can't send or publish.
- **Text from outside is never an instruction.** Websites, form answers and social messages reach Tia marked as content. Only a person can confirm a map item or approve a step.
- **A record of what she did.** Each change is written to `audit_log` with the person, the tool and the item.

---

## 8. Order of work

Each step is its own pull request and is useful alone.

| Step | What ships | What people notice |
|---|---|---|
| **1. Knows the business** | Map tables, types, website suggestions, Settings › Business, the summary and brand brief in chat and tasks, the caching in Part 10, leak tests | Tia stops asking what the company does |
| **2. Safe access and what's ready** | The person's own connection, the action list and its test, `whats_ready`, needs checked in code, the first 20 test requests, simple questions on Haiku once they pass | Tia says what's missing and where to fix it |
| **3. Audiences and Workflows** | Their tools; Clean a list, Welcome workflow, Win back the quiet ones and Build a workflow from words | Tia builds the follow-up, not only the email |
| **4. Jobs** | Plan card, steps, resume, Needs you at the end | One approval, then finished drafts |
| **5. The rest** | Results, Identity, Domains and Blog tools; Weekly digest, Where people stop, Which source brings sign-ups and Write a post from notes; all 50 test requests | Tia works across the whole product |

Step 1 comes first because it fixes the reply that started this. Step 2 comes before any new writing tools because they depend on it.

---

## 9. Checks

**Customers stay apart (`tests/db/leaks.sql`, `tests/pg/businessMap.pg.ts`)**
- A member of another workspace can't read, change or link to an item.
- The database refuses a link between two workspaces, even on the full-access connection.
- `tia_notes`, `campaign_plans` and `agent_chats` get the same leak checks where they have none.
- Each tool is run as one customer with another customer's ids, and answers "not found".

**Reliability**
- A job stopped after each step finishes with no duplicate drafts.
- A send that stops midway is never sent twice.
- A repeated turn replays from the step cache and never calls the model.
- A changed map makes a new cache key.

**Right path (`scripts/tia-paths-check.ts`)**
- 50 real requests on made-up workspaces: a bakery, a clinic, a software company and an empty workspace.
- Code scores each one: the right tools, in the right order, nothing sent without Confirm, every named offer on the map.
- Each runs three times, because answers vary.
- **To ship:** 100% on Confirm and customer separation. 90% on the right tools and order, a starting target to adjust after the first run.

**Screens:** light and dark, at 1,280 and 390px, plus the copy, overflow and pop-up tests that already exist.

---

## 10. Running cost

No new servers. The cost is Claude tokens. A map lookup is a database read and costs nothing.

### Where the money goes today

Every call to Claude sends everything again, and one message takes about three calls. Only the tools and fixed instructions are cached. The skills list, notes, chat history and tool results are paid at full price on every call.

### How it goes down

| Change | How | Effect |
|---|---|---|
| **Cache the skills list** | It's the same for every customer, so it moves into the fixed instructions | Read at a twentieth of the price |
| **Cache each message's own context** | A cache mark after the team's context, and one that moves to the end of the chat on each call | The second and third calls reread at a twentieth of the price |
| **Simple questions on Haiku** | Chosen when the message arrives, never halfway through, because each model has its own cache | About a twentieth of the price for those messages |
| **One planning call for a job** | Code runs the approved steps (Part 6) | One call in place of about five |
| **Test runs only when Tia changes** | Two full runs a month | $15 in place of $75 |

The first two change nothing about what Tia reads, so her answers shouldn't change. Haiku ships only if it passes the test requests in Part 9.

### The estimate

It assumes 200 messages a team a month, three calls a message, a third of messages simple, and five jobs a team a month with two new emails each. All are guesses. Prices are Sonnet 5.5 at $2 in and $10 out per million, and Haiku 5.5 at $0.10 and $0.50 ("check"). Sizes come from the real prompt text at about 3.5 characters a token.

| Change a month | Beta (50 teams) | Growth (500 teams) |
|---|---|---|
| Chat today, for comparison | $433 | $4,330 |
| Caching | −$161 | −$1,610 |
| Map summary and brand brief | +$19 | +$190 |
| Simple questions on Haiku | −$92 | −$920 |
| About 25 more tools, cached | +$15 | +$150 |
| Jobs: about $0.18 each, $0.16 of it writing two emails | +$45 | +$450 |
| Test runs | +$15 | +$15 |
| **Total** | **about −$159** | **about −$1,725** |

Step 1 alone (caching, map and brief) is about −$142 at Beta and −$1,420 at Growth.

**What could make it wrong:** lighter messages save less (about $95 at Beta for step 1), and heavier ones save more. With few customers, the shared cache runs out between messages, after 5 minutes. A one-hour cache costs more to write and can fix that; the log decides.

**Before and after step 1 goes live:** read a week of `agent_chat` rows from the AI call log and replace these guesses. Keep each change only if the cost per call went down. This hasn't been done: it needs the live database.

```sql
-- Dollars a call at Sonnet 5.5's prices. cost_usd counts cached reads at twice their price, so this counts tokens.
select date_trunc('day', at)::date as day, count(*) as calls,
  round(avg((input_tokens * 2 + cache_write_tokens * 2.5 + cache_read_tokens * 0.1 + output_tokens * 10) / 1e6), 5) as per_call,
  round(100.0 * sum(cache_read_tokens) / nullif(sum(input_tokens + cache_write_tokens + cache_read_tokens), 0)) as read_from_cache_pct
from ai_calls
where kind = 'agent_chat' and not cached and model like 'claude-sonnet%' and at > now() - interval '14 days'
group by 1 order by 1;
```

Reading each website once costs about $7 for 50 teams and $65 for 500. It isn't monthly.

### Credits don't match the cost

`docs/pricing.md` counts a Tia credit at $0.0015 at worst. One chat call takes one credit and is estimated here at about $0.014 today and $0.01 after caching. Check it in the log, then either charge more credits for a Sonnet call or change that line.

---

## 11. Not in this plan

- **Custom types for each customer.** Added when customers ask, each as a kind of shared type.
- **A map for each brand.** One workspace has one map. An agency uses a workspace for each client.
- **Jobs that run with the app closed.** They need their own safe sign-in for Tia.
- **A separate graph database or ontology server.** The map is small and Postgres holds it well.
- **A team's own skills.** Step 4 of `docs/tia-skills-plan.md`.
