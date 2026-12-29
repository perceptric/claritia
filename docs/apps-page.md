# Apps page

`/apps`: every tool Claritia connects to. Laid out with Emil Kowalski's design skills (github.com/emilkowalski/skills) and `docs/brand.md`.

## Layout

- **One list on the left**, like Settings: All apps, Recommended, Connected; nine shelves; Migrate. On a phone it is a menu over the search.
- **Nine shelves** (`src/lib/sources/shelves.ts`) in place of the sixteen categories. Setup and Form › Sync still use the categories in `appGroups.ts`.
- **Addresses:** `/apps/<shelf>`, `/apps/recommended`, `/apps/connected`, `/apps/migrate`. `/apps/move` opens Migrate, and an unknown one opens every app. Back returns to the part before.
- **An app shows once on All apps.** Connected ones are on top with their status, last sync and Manage or Fix; ones picked in setup are under Finish connecting; the rest are on their shelves. A shelf opened on its own holds all of its apps, with a green dot on connected ones.
- **One line for the plan** over the apps, on Free: CRM sync is on Growth and up. Each card that needs a higher plan has its tag (CRMs on Growth, Salesforce on Scale).
- **A card** is a logo, a name and a few words (`APP_LINES`, 34 characters at most, never the app's name again). The whole card opens the app; Connect shows on hover or focus. On a touch screen the app's own page has it.
- **Search** looks through every app from any part: names first, then kinds of app ("tickets"). Escape clears it.

## Motion

People switch shelves and search many times a visit, so neither animates. A card only gives a little when pressed, and not with reduced motion. The page shows placeholders until the connections and the plan are read, so nothing moves once the apps show.

## Adding an app

Add it to the catalog as before, then its few words to `APP_LINES`. `tests/appsPage.test.ts` fails without them.

## Files

`AppsView.tsx` (the page), `AppsDirectory.tsx` (layout), `AppPieces.tsx` (card, rows), `SourcesSettings.tsx` (connecting), `MoveApps.tsx` (Migrate). `scripts/apps-check.ts` checks it in a browser.
