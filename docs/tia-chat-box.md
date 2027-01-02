# Tia's chat box

One chat box for Tia everywhere she shows: the Chat page, the Ask Tia panel, and the Tia panel on Campaigns and Social (`TiaInput` in `src/components/app/AgentBar.tsx`).

## What it has

- **Type a message...** in a large box with round corners.
- **Chips on top**: the page Tia is looking at (only a page about one thing, such as a campaign or a form) and an attached file. Each chip has an x to leave it out.
- **Attach**: one text file (CSV, .txt, .md, .json, .html) up to 1 MB. Tia reads the first 40,000 characters with the question. The chat keeps only the file's name.
- **Model picker** with Claude's logo: Opus 5.5, Sonnet 5.5 and Haiku 5.5 (the default since January 2027, `TIA_MODEL`; `TIA_MODELS` in `src/lib/ai/chatModel.ts`). The pick is kept on this computer (`claritia:tia-model`) and sent with each message. Each model has its own step cache, so switching asks again.
- **Mic**: talk and the words land in the box. It uses the browser's own speech (Web Speech API) and shows only where the browser has it.
- **Send**: a round black button that turns on once there are words.

## Her replies

What Tia says is drawn, with no raw marks: bold words, lists (numbers hold over blank lines and lists under an item), links, quotes and code (`Reply` in `src/components/app/Markdown.tsx`, on the Skills page's reader, `src/lib/agent/skills/markdown.ts`). A heading is a bold line. A link to a page of the app opens in place, any other in a new tab, and only web, email and app addresses are links. An address written as is becomes a link too, and what she made shows as a card and beside the chat (`docs/tia-everywhere.md`, What Tia made). The Blog's Tia uses it too. What a person types stays as they typed it.

## Server

`/api/agent` takes `model` and `file`. `tiaModelOf` turns anything unknown into Haiku 5.5. `claudeChat(model)` sends the server-side fallback only for Opus and Sonnet (Haiku has none).

## Checks

- `tests/tiaSkills.test.ts`: replies read without raw marks, numbers hold, and unsafe addresses stay words.
- `tests/agent.test.ts`: the picked model keeps its own cache; an attached file's words reach Tia.
- `scripts/campaigns-check.ts`: the Chat page shows Attach, Send waits for words, and the model menu lists the three models with Claude's logo, in light and dark at two widths.

## Running cost

No new servers or services. Speech runs in the browser and costs nothing. The cost moves only with the model people pick and the files they attach.

Per message, at about 20,000 tokens in and 1,000 out (prices per million tokens, "check"):

| Model | In / out | One message | Credits a step |
|---|---|---|---|
| Opus 5.5 | $4 / $20 ("check") | about $0.10 | 4 |
| Sonnet 5.5 | $2 / $10 ("check") | about $0.05 | 2 |
| Haiku 5.5 | $0.10 / $0.50 ("check") | about $0.003 | 1 |

A full attached file adds about 10,000 tokens: about $0.02 on Sonnet, $0.04 on Opus.

Monthly change, at 300 messages a team, if 1 in 5 messages uses Opus, 1 in 5 uses Haiku and 1 in 20 has a file:

| Stage | Opus extra | Haiku saving | Files | Change |
|---|---|---|---|---|
| Beta (50 teams) | +$150 | −$141 | +$15 | about +$24 a month ("check") |
| Growth (500 teams) | +$1,500 | −$1,410 | +$150 | about +$240 a month ("check") |

The table above is from when Sonnet was the default. With Haiku as the default, at 300 messages a team and if 1 in 5 messages still uses Sonnet or Opus, messages cost about $250 a month in Beta and $2,500 at Growth, against about $750 and $7,500 if every one ran on Sonnet ("check"). A skill marked Deep still moves Haiku up to Sonnet, at Sonnet's credits.
