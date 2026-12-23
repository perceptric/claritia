# Templates

One page in the sidebar for every template, with two sections: **Forms** (1,000) and **Emails** (112). Before, form
templates were inside Forms and email templates opened over Workflows, each with its own layout.

| Address | Opens |
| --- | --- |
| `/templates`, `/templates/forms` | Every form template |
| `/templates/forms/<template>?theme=<style>&pages=<one or multi>` | One form template |
| `/templates/forms?kit=<id>` | A starter kit |
| `/templates/forms?view=kits`, `?view=season` | All starter kits, what's in season |
| `/templates/emails`, `/templates/emails/<template>` | Every email template, one of them |

Older addresses open in their section with their picks kept: `/forms/templates…`, `/emails/templates…`,
`/emails/automations/templates…` (`resolveRoute` in `src/lib/nav.ts`). The website's form pages and emails already sent
link to those.

## The layout

`src/components/app/templates/Gallery.tsx`, the same for both sections:

- **On the left**, what to browse, each with how many it holds: All templates, then two lists. Forms: Category and Industry,
  with Starter kits and In season above them. Emails: Use case and Industry. One pick a list; picked again it lets go. A
  picked form category or industry opens into its smaller groups. A long list shows its first 12, then Show all. Each
  category and use case has an icon (`rowIcons.tsx`); names are `body` and counts `muted`, never `faint`.
- **On the right**, one bar: what's shown and how many, the section's tools (Forms: One page or Multi-page, the sort, and
  Filters for Kind, Team, What it does next, Features and Length) and the search. Then the cards, 40 at a time as the page
  is scrolled.
- **Under 1,024 px** the two lists become two menus in the bar. On a phone the tools move behind Filters.
- **A card** (`Tile.tsx`) is the template itself, small, then its name, one line and its industry. Forms draw the picture
  the website draws; emails show in the workspace's own brand.

A card opens on a page of its own (`Wizard`): what it's for and its options on the left, the real form or email on the
right, on a computer or a phone. Where there's no room beside the words, the preview goes under them.

- Forms: `FormTemplatePage.tsx`. Look, Pages, then **Use template** makes the form and opens it in Form Studio.
- Starter kits: `KitPage.tsx`. Its forms, then **Add 5 forms** makes them all.
- Emails: `EmailTemplatePage` in `emails/templates/TemplateGallery.tsx`. **Use template** has Tia write it in the business's
  words, saves a draft and opens it in the email editor.

New workflow and an email step inside a workflow keep their own list of email templates, since they fill what's being
made there.

What's picked and what's open stay in the address, so a link shows the same thing. A click on Templates in the sidebar,
or on a section, starts it over.

## Cost

Nothing new runs. Browsing reads files that come with the app, plus the workspace's brand (one small read). Two parts used
AI before and still do, only when used: writing an email from a template, and matching a search that found nothing to the
form catalog (Claude Haiku, a fraction of a cent, and words matched before are free).

## Checks

`tests/nav.test.ts` holds the addresses. `scripts/templates-check.ts` runs the page in a real browser: both sections, the
lists and their counts, kits, filters, the search, scrolling, the older addresses and a phone.
`scripts/email-templates-check.ts` covers the email list inside New workflow and an email step.
