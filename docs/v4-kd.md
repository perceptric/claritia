# Newsletters v4, stage K-D: signup forms, website, custom domain

Built from `docs/transactional-newsletter-v4-plan.md` K11 and K12. Migration: `supabase/migrations/203_newsletter_site.sql`.

## What was built

### K11. Signup forms (Grow › Signup forms)

- A gallery card in Grow (`SignupForms.tsx`). It has four shapes: Inline, Modal, Slide-in and Sticky bar. Each tile shows a small drawing, its views, joins and join rate (90 days), and Edit, Copy code, Report and Archive.
- The editor is a side sheet with a live preview. It sets:
  - the words;
  - fields: email, first name and up to 6 custom field keys, each with Required;
  - consent with its own words;
  - when it shows: after N seconds, past N% of the page, or on leaving the page (Modal and Slide-in);
  - top or bottom (Sticky bar) and left or right corner (Slide-in).
- **Returning subscribers:** Show the form, Hide it, or Show a message. A reader is known by a mark the script keeps after a join, or by `?cl=` on the address.
- **After joining:** a message, a page (with an option to add email and first name to the address), or a download.
- **Download after confirming:** the upload goes to the private `newsletter-files` bucket.
  - Allowed files: PDF, Word, Excel or PowerPoint, and pictures. The type is read from the file's bytes, up to 25 MB.
  - The joined page shows a Download button once the reader is subscribed. The button goes to `/n/<slug>/download?t=<token>`.
  - The token is signed and lasts 7 days. That route sends the reader to a storage address signed for 5 minutes.
- **Spam:** every form has a hidden field and a signed time stamp. A fill under 2 seconds or over a day old is refused. A Cloudflare Turnstile check can be turned on per form.
- **Hidden tag:** every reader who joins through the form gets a tag. It goes to the tags table when one exists (K9), else to `contacts.fields.tags`.
- **Report:** views, joins and rate a day for 90 days.
- **The script:** forms are drawn by their own small script at `/api/newsletter-forms/script`, as `<claritia-newsletter form="<id>">`.
  - It draws in a shadow root and sets every word as text.
  - The API: GET `/api/newsletter-forms/[id]` (settings and a stamp), POST `…/seen`, POST `…/join` (JSON or a plain form post), and POST or DELETE `…/file` (members only).
- **Sticky bar in `src/lib/share/embed.ts`:** a new `sticky` mode, `sticky="top|bottom" popup="delay:0"`.
  - Forms › Share has a Sticky bar tile and a Top or Bottom setting.
  - `<claritia-form>` (`src/lib/forms/element.ts`) draws it as a bar along that edge that is never full screen on phones.
- **Landing pages:** a new Newsletter signup block (`newsletter` in `src/lib/pages/blocks.ts`) with a heading, a line and a signup form.
  - The editor shows a stand-in. `/l/<slug>` draws the form with the newsletter script.
  - `newsletter_forms_on_page` (203) lets through only the page's own team's forms that aren't archived.
  - Tia keeps a page's newsletter block with its form, and never adds one.

### K12. The website (Website › General, Design, Pages, Posts, Domain, Report)

- **Design** (`SiteDesign.tsx`):
  - 5 themes: Letter, Magazine, Minimal, Studio and Notebook;
  - 4 colors (background, text, links, buttons) through a color picker (`ColorPick.tsx`: swatches and a hex box);
  - 12 font pairs, with their files served from `public/newsletter-fonts` (OFL);
  - logo and cover;
  - Custom CSS with a Pro badge;
  - a preview of the home page in Light and Dark, drawn with the same code as the public page.
- **Menu:** up to 5 links to an outside address or one of the newsletter's pages. When a page gets a new address, its link follows. When a page is deleted, its link goes.
- **Featured post:** pinned to the top of the home page.
- **Pages:** up to 3 pages at `/n/<slug>/p/<page>`, written in the post writer (`PostEditor` got a `saveWith` prop). Each page has its own address, title and description. Starters: About, Sponsor us, Start here.
- **Posts:**
  - categories (up to 20) at `/n/<slug>/c/<category>`, with up to 3 a post;
  - who can read: Everyone, Subscribers (the first part, then a subscribe box and sign-in) or Paid;
  - SEO per post: title, address, description and share picture. These are filled from the post when left empty. Publish has a "SEO and categories" button that opens the same sheet.
- **Old addresses:** a post's address carries its id, so any old address sends readers (301) to the current one. `slug_history` keeps the old slugs, shown in the sheet.
- **Domain:**
  - The owner enters `news.acme.com` and is shown the CNAME to `newsletters.tryclaritia.com`.
  - claritia-intel checks it every 10 minutes for 48 hours (`worker-intel/jobs/newsletterDomains.ts`). Check now runs the same check at once.
  - Pointing here makes it Live. Still pending after 48 hours makes it Not found.
  - `src/proxy.ts` serves a verified domain by rewriting it to `/n/<slug>/…`, with the `x-claritia-nl-host` header so links stay on the domain.
  - The Caddy ask endpoint is `GET /api/newsletters/domain-check?domain=`. It answers 200 for a verified or pending newsletter domain and 404 for anything else.
- **Report:** visits and joins a day for 90 days, top referrers, UTM tags and a CSV export. Visits are counted on the home, page, category and post pages, with scanners left out.
- **Public pages** stay server-made HTML under the same headers (`script-src 'none'`, sandbox, `frame-ancestors 'none'`). Every word goes through `esc` and every address through `safeHref`. Custom CSS is cleaned in the app, in the database (`site_css_ok`) and again on the page.

## Caddy change needed on the OVH server (not done here)

Add to the global options block:

```
{
  on_demand_tls {
    ask https://app.tryclaritia.com/api/newsletters/domain-check
  }
}
```

Add a catch-all site block after the named sites:

```
https:// {
  tls {
    on_demand
  }
  reverse_proxy claritia-web:3000
}
```

Set `NEWSLETTER_DOMAIN_TARGET` only if the CNAME target is not `newsletters.tryclaritia.com`. Add a DNS record for `newsletters.tryclaritia.com` that points at the server.

## Files

- **Migration:** `supabase/migrations/203_newsletter_site.sql`.
- **Libraries:** in `src/lib/newsletters/`, the files `site.ts`, `siteRender.ts`, `siteServer.ts`, `domainResolve.ts`, `forms.ts`, `formSign.ts`, `formJoin.ts` and `formScript.ts`.
- **Routes:**
  - `src/app/api/newsletter-forms/**`;
  - `src/app/api/newsletters/domain-check/route.ts` and `src/app/api/newsletters/[topic]/domain/route.ts`;
  - in `src/app/n/[pub]/`: `p/[page]`, `c/[cat]` and `download`.
- **Worker:** `worker-intel/jobs/newsletterDomains.ts`.
- **Screens:** in `src/components/app/emails/newsletter/`, the files `ColorPick.tsx`, `SignupForms.tsx`, `SiteDesign.tsx`, `SitePages.tsx` and `SiteDomain.tsx`.
- **Fonts:** `public/newsletter-fonts/` (12 woff2 files, about 470 KB, with LICENSE.txt).
- **Changed files:**
  - `src/app/n/[pub]/route.ts`, `[issue]/route.ts` and `joined/route.ts`;
  - in `src/lib/newsletters/`: `archive.ts` and `postPage.ts`;
  - `src/proxy.ts` and `worker-intel/index.ts`;
  - in `src/components/app/emails/newsletter/`: `PostEditor.tsx`, `WebsiteTab.tsx`, `GrowTab.tsx`, `Publish.tsx` and `data.ts`;
  - `src/lib/share/embed.ts`, `src/lib/forms/element.ts` and `src/components/app/forms/Share.tsx`;
  - `src/lib/pages/blocks.ts` and `src/lib/pages/tia.ts`;
  - in `src/components/app/pages/`: `render.tsx`, `BlockSettings.tsx`, `PageEditor.tsx` and `data.ts`;
  - `src/app/l/[slug]/page.tsx`.
- **Tests:** `tests/newsletterSite.test.ts` and `tests/pg/newsletterSite.pg.ts`.

## Left out or changed, and why

- **Forms are built in Grow, not in the Forms builder.** The `<claritia-form>` bundle is held to 45 KB, and a newsletter form needs only a few fields. So newsletter forms have their own small editor and script. The sticky bar was still added to Forms' embed, as the plan asked.
- **Download link in the confirm email:** not added. The confirm email's button leads to the joined page, and the Download button is there. That gives the same result without changing the send pipeline.
- **Subscribers-only from Publish:** Publish still offers Everyone or Paid, because `publication_publish` (191) allows only those. Subscribers-only is set in Website › Posts, or with "SEO and categories" after publishing.
- **Live preview:** the public pages can't be shown in a frame (`frame-ancestors 'none'`). So the Design preview draws the same HTML in the browser, with its links off.
- **RSS and sitemap on a custom domain:** these addresses have file extensions, so the proxy skips them. They keep their Claritia address.
- **Custom CSS after a downgrade:** CSS a team already has stays. A new or changed CSS needs Pro. Nothing was added to `plans.ts`, because the database already holds this rule.
- **Turnstile:** it works only when `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET` are set. Without them the check is off, and the hidden field and stamp still work.
- **Older post pages** keep their own look. The site adds its menu, heading font, categories and Custom CSS on top.

## Running cost

- **Fonts:** served from the app. About 470 KB of static files, so no font service.
- **Turnstile:** free (check).
- **Certificates:** Caddy uses Let's Encrypt, which is free.
- **DNS checks:** at most 50 every 10 minutes on claritia-intel.
- **Form files:** up to 25 MB each, on the server's existing storage.
- **Claude tokens:** none.

| Stage | Added each month |
|---|---|
| Beta (50 teams) | $0 |
| Growth (500 teams) | $0, until files pass the server's free disk. At about 10 GB (500 teams × 2 files × 10 MB) it stays on the current disk. |
