# A stronger look for the app: plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make text, boxes and first screens strong and clear on every screen of the app, in light and dark.

**Architecture:** Change the tokens in `globals.css`, then the shared parts (`ui.tsx`, `Sidebar.tsx`, `StatCards.tsx`, `Ai.tsx`), then what each screen draws by hand. `Drawing` keeps its name and `kind`s and becomes a lazy-loaded Hairline figure.

**Tech stack:** Next.js 16, React 19, Tailwind CSS 4, Hairline's engine (in the repo), `node --test`, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-22-stronger-ui-design.md`

## Global constraints
- Tokens only, never a hex in a component. No gradients, no emoji, no question marks in app copy.
- Names and titles never cut short; button rows wrap; no pop-ups; no browser controls.
- Every text color meets 4.5:1 on `card`, `paper` and `shell`, in light and dark.
- Motion stops under reduced motion. Hairline's MIT notice stays with every file taken from it.
- Running cost: $0 at 50 teams and $0 at 500 teams.

## Review focus
1. Long names in a 22px title: they wrap and the actions stay on screen (browser check at 1024 and 390).
2. A tab row wider than the page: it scrolls and the open tab's underline isn't clipped.
3. Dark mode: the open link and thumb still stand out when "white tile" isn't white (contrast test covers both themes).
4. A figure that fails to load, or leaves the screen while loading: an empty box and no error.
5. The last row of a long list with Tia's box at the foot: it can be scrolled clear.

### Task 1: Tokens and type
**Files:** `src/app/globals.css`, new `tests/contrast.test.ts`
- [ ] Test: read the tokens from `globals.css` for both themes; `ink`, `text`, `body`, `muted` and `faint` are each at least 4.5:1 on `card`, `paper`, `paper-deep` and `shell`; `html, body` doesn't set `tabular-nums`. See it fail.
- [ ] Set the new values for both themes; add `--color-tile`, `--shadow-tile`, `--font-weight-strong: 650`; tabular numbers only on `td`, `.num`, `.tabular-nums`. See it pass. Commit.

### Task 2: Shared parts
**Files:** `src/components/app/{ui,Sidebar,ChatsBar,StatCards,Ai}.tsx`, `src/components/app/campaigns/CampaignsView.tsx`, `src/components/app/skills/parts.tsx`, new `tests/oneBlack.test.ts`
- [ ] Test: no picked link, tab or segment in those files uses `bg-brand`. See it fail.
- [ ] Page header, titles, cards, tables, tabs, segments, open links, Create, number cards, the sparkle. See it pass. Commit.

### Task 3: One scale of text sizes
**Files:** `src/components/app/**`, new `tests/textSizes.test.ts`
- [ ] Test: every `text-[Npx]` in the app is 12, 13, 14, 16, 18, 22 or 34, apart from a named list of files that draw small pictures or a customer's own page. See it fail.
- [ ] Move each size to the nearest on the scale. See it pass. Commit.

### Task 4: Hairline
**Files:** new `src/lib/hairline/figures/{loupe,plot,plug,drawer,padlock,dish,slow}.ts`, new `src/components/app/Figure.tsx`, `src/components/app/{Drawing,ToolIntro}.tsx`, `scripts/redesign-check.ts`, new `tests/drawings.test.ts`
**Interfaces:** `Drawing({ kind: DrawingKind, size?: number })`; `DRAWINGS: Record<DrawingKind, () => Promise<{ figure: SkillFigure }>>`; `HairlineFigure({ id, load, play?, intensity?, className?, onRead? })`.
- [ ] Test: every kind loads a figure with a label, a rising range and a tour inside 400 by 320; each file from Hairline carries its notice. See it fail.
- [ ] Bring the figures in and swap `Drawing` over. See it pass. Commit.

### Task 5: Each screen's loose ends
- [ ] Columns, icons, Tia's box, Settings; then every screen in light and dark at 1440, 1024 and 390. Commit.

### Task 6: The guide and the final check
- [ ] `docs/brand.md` version 6 and the brand rules in `CLAUDE.md`. Full tests, types, lint, build and the browser checks. Commit and push.
