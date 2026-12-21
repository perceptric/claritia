# Tia's skills and the sidebar's utilities

Learned from Omniscient's Skills (Otto) and the top of Claude's sidebar. Plan only; nothing is built yet.

## 1. Utilities at the top of the sidebar

Like Claude's New, Search, Projects, Library, Plugins. Claritia already has Projects (Campaigns) and Plugins (Apps), so the top row holds only what's missing:

| Item | Icon | Opens | Key |
|---|---|---|---|
| New chat | Pencil | A fresh chat on the Chat page | ⌘⇧O |
| Search | Search | The ⌘K palette (as now), with "Ask Tia: <words>" on top | ⌘K |
| Chats | Chat | The Chat page with every chat (PR 219) | |
| Skills | Box | The Skills page (Part 2) | |
| Library | Books | What Tia knows about the team (Part 4) | |

- They sit under the logo and above "Marketing". Folded, they're icons with the name on hover.
- Create (the black + button) stays as is.

## 2. Skills page

Like Omniscient's Skills page:
- **Tree on the left:** Workspace, Personal, then Claritia's own skills in their groups.
- **Explore:** tabs All, Your skills, then each group, with a search and a grid of cards.
- **A skill's page** has:
  - Quick or Deep, What you get, and the tools it uses
  - Use in chat
  - Copy and edit (for Claritia's own skills)
  - Preview and Edit, which saves as you type
  - Personal or Workspace
  - Delete

**Format.** A skill is a `SKILL.md` with `name`, `description`, `speed` and `result` at the top, then the steps, plus up to 12 extra files. This is the same Agent Skills format as Omniscient, so a skill can be copied between the two apps.

## 3. Using a skill

1. **`/` in any Tia box** (the Chat page, the box at the foot of each page, the panel) opens the skill menu: your skills first, then Claritia's. The pick shows as a chip, and the box reads "Ask with <skill>". Backspace takes it off.
2. **Cards on a new chat:** the Chat page's empty state shows the groups as a switch and their skills as cards, in place of today's four ideas.
3. **Tia picks one herself:** today's `read_skill` becomes `use_skill`. The system prompt lists up to 40 skills by name and one line (cached), and Tia loads at most one per question. Quick questions load none.

- The picked skill's text goes last in the system prompt, so the cached part stays cached.
- A Deep skill moves a Haiku question up to Sonnet. The model the person picked is never moved down.
- Each turn saves which skill it used.

## 4. Library

The one place for what Tia reads about the team:
- **Brand and Voice:** moved here from Settings, which keeps a link to them.
- **Notes:** Tia's memory from Campaigns, which you can see and edit.
- **Files:** offers, prices, case studies and FAQs, as text Tia reads when a question needs them. Uploads keep today's one-file Attach limits.

## 5. Claritia's skills

Today's 8 skills (`src/lib/agent/skills.ts`) and the 12 writing skills (`src/lib/writing`) move into this format. New skills fill the gaps. **Bold** marks the new ones.

| Group | Skills |
|---|---|
| Get leads | **Build a lead form** (Quick), **Write a lead magnet** (Deep), Find the right people (Quick), **Clean a list** (Quick) |
| Email | Write an email (Quick), **Welcome workflow** (Deep), **Win back the quiet ones** (Deep), **Fix low opens** (Quick), **Check before sending** (Quick) |
| Campaigns and social | Plan a campaign (Deep), Run it as a project (Quick), Write social posts (Quick), Build the pieces (Deep), **Launch an event** (Deep) |
| Blog and writing | **Write a post from notes** (Deep), **Edit in our voice** (Quick), **Check the claims** (Quick), **Proofread** (Quick) |
| Results | Report results (Quick), **Weekly digest** (Quick), **Where people stop** (Quick), **Which source brings sign-ups** (Quick) |
| Helpers | **Create a skill** (makes one through a Confirm card), **Build a workflow from words** (Deep) |

"Respect edits" stays a rule in every skill (Omniscient's "Always" section) and is not a skill of its own.

## 6. Data

- `230_tia_skills.sql` creates `tia_skills` with `id`, `workspace_id`, `scope` (workspace or personal), `owner_id`, `files jsonb` (600 KB at most), `created_at` and `updated_at`.
- Access works like Omniscient's 123:
  - everyone in the workspace reads Workspace skills
  - only the owner reads a Personal one
  - owners and admins write Workspace skills
  - a guard keeps the owner and the workspace from changing
- Claritia's own skills stay in code.
- `agent_chats.messages` gets the skill used on each turn.
- Library files: `tia_library` (title, text, kind, up to 200 per workspace).

## 7. Order

1. Sidebar utilities, the Skills page with Claritia's skills, `/` in every Tia box, and cards on a new chat.
2. Your own skills (230): New skill, Copy and edit, Create a skill.
3. Library.

## Checks

- **Tests:**
  - `SKILL.md` reading and writing (missing header, too long, 12 files)
  - the slash menu's ranking
  - the catalog is kept to 40
  - a Deep skill never moves a question down a model
  - a Personal skill is never read by a teammate (database access test)
- **Browser:** the slash menu, cards and the Skills page, in light and dark, at two widths.

## Running cost

There are no new servers or services. The catalog adds about 1,000 cached tokens per question. A skill in use adds about 2,000 tokens, plus a Sonnet turn in place of a Haiku one when it's Deep. Prices are in `docs/tia-chat-box.md`, all "check".

At 200 skill uses per team a month:

| Stage | Teams | Skill uses a month | Extra tokens | Change |
|---|---|---|---|---|
| Beta | 50 | 10,000 | about 20M in | about $40 ("check") |
| Growth | 500 | 100,000 | about 200M in | about $400 ("check") |

Deep skills that would have run on Haiku add about $0.05 each. If 1 in 10 uses is one of those, that's about $50 at Beta and $500 at Growth ("check").
