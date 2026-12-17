# Landing pages on your own site

Landing pages lived only at `app.tryclaritia.com/l/<slug>`. Now a team publishes each page to the place it wants:

| Where | Address | How |
| --- | --- | --- |
| Your domain | `go.acme.com/<slug>` | The workspace's link domain (`link_domains`, 118): one CNAME to `app.tryclaritia.com`. |
| A path on your site | `acme.com/spring` | Their own Cloudflare Worker, Vercel, Netlify or Next.js rewrite fetches our page's plain copy. |
| Your web builder | a page in WordPress or Shopify | We create and update a real page there through their API. |
| Embed | any page | One snippet (an iframe that sizes itself) for Webflow, Framer, Wix, Squarespace or any site. |

`/l/<slug>` keeps working for every live page. The approved demo is the "Landing pages" page of
https://claude.ai/artifact/H8i3RtwFAWj6tz6jyyQGS6 (boards LandingStart, LandingList, LandingPublish, LandingDomain).

## 1. Data (213_landing_sites.sql)

- `landing_pages` gets:
  - `target text not null default 'claritia'`, one of `claritia`, `domain`, `path`, `wordpress`, `shopify`, `embed`
  - `target_url text` (≤ 500): where it lives, written without `https://`, like `go.acme.com/webinar` or `acme.com/audit`
  - `remote_id text` (≤ 200): the WordPress page id or the Shopify page id, so publishing again updates the same page
  - `target_checked_at timestamptz`, `target_ok boolean`, `target_error text` (≤ 300): the last check of the address
- `site_connections`: a workspace's WordPress site and Shopify store for pages.
  - Columns: `workspace_id`, `kind` (`wordpress` | `shopify`), `site` (the site address or `x.myshopify.com`),
    `username` (WordPress only), `secret` (sealed with `src/lib/seal.ts`, never readable by members), `created_at`.
  - Primary key `(workspace_id, kind)`. Members read every column except `secret`. Writes go through the server.
- `landing_page_set_target(p_id, p_target, p_url, p_remote)`: a member of the page's workspace sets where it lives.
  The URL is cleaned to host and path, lower-case host, no trailing slash.
- The sign-up trigger (197) also counts a fill when its page address (`hidden.page`), as host and path, equals the
  page's `target_url`. A fill inside the embed is on `/l/<slug>` and already counts.
- `landing_page_visit` is also reached by a 1x1 picture, `/api/pages/v/<slug>`, which the plain copy carries. That's
  how pages on WordPress, Shopify and a path get counted. The `/l/<slug>` route keeps counting its own visits; the plain
  copy has no server-side count, so nothing counts twice.

## 2. Serving

- **Your domain:** on an active link domain, `/<x>` opens the workspace's live page with slug `x` when there is one,
  else the form with that ending, as before. `/` stays the booking page.
- **Plain copy:** `/l/<slug>/html` is a full HTML document with absolute addresses only:
  - a stylesheet at `/pages/site.css`, built at build time from the page blocks' classes and the tokens
  - the forms script from the app's host
  - the visit picture
  - `<meta name="claritia-page" content="<page id>">`, which Check now looks for

  `?part=body` returns the part that goes inside a WordPress or Shopify page: the stylesheet link, the blocks, the
  script and the picture.
- **Embed:** `/pages/embed.js` turns `<div data-claritia-page="<slug>"></div>` into an iframe of
  `/l/<slug>?embed=1`. That page posts its height, and the iframe grows to fit.
- **Certificates on our server (Traefik):** the Fly code is gone, since the app runs on OVH behind Traefik.
  - `GET /api/domains/traefik?key=<TRAEFIK_PROVIDER_KEY>` answers with Traefik's dynamic configuration: one router per
    link domain whose DNS points at us, `Host(...)` on the `websecure` entry point, with `tls.certResolver` from
    `TRAEFIK_RESOLVER` (default `letsencrypt`), to the service in `TRAEFIK_SERVICE` (default `claritia-web@docker`).
  - Traefik polls it (once, on the server: `providers.http.endpoint` and `pollInterval: 30s`) and gets the
    certificate from Let's Encrypt.
  - "Secure link ready" means `https://<host>/api/version` answers with a valid certificate.
  - The CNAME target is `LINK_DOMAIN_TARGET`, default `app.tryclaritia.com`, which points straight at the server.

## 3. Publishing

`POST /api/pages/<id>/publish` with `{ target, url? }` publishes the page (`landing_page_publish`), then:

- **domain:** needs an active link domain. Sets `target_url` to `<host>/<slug>`.
- **path:** saves the address the team typed. The answer carries the four snippets, each pointing at `/l/<slug>/html`.
- **wordpress:** `POST` (or, with a `remote_id`, update) `<site>/wp-json/wp/v2/pages` with Basic auth (username and
  an Application Password), `{ title, slug, status: "publish", content }`. The content is `?part=body`. Saves the id
  and the page's `link`.
- **shopify:** Admin GraphQL `pageCreate` or `pageUpdate`, `{ title, handle, body, isPublished: true }`. This needs
  the `write_online_store_pages` scope; without it the answer says which permission to add. Saves the id and
  `https://<shop>/pages/<handle>`.
- **embed:** saves the address the team typed, if any. The answer carries the snippet.

Every later Publish of that page goes to the same place. `POST /api/pages/<id>/check` fetches the target address and
looks for the meta tag, saving `target_ok`, `target_error` and `target_checked_at`.

`POST /api/pages/sites` with `{ kind, site, username?, secret }` checks the keys first. For WordPress that's
`GET /wp-json/wp/v2/users/me`; for Shopify, a `shop { name }` query. Then it saves them. A workspace with a Shopify
app connection can pass `{ kind: "shopify", useApp: true }` to reuse that store and token.
`DELETE /api/pages/sites?kind=` removes a connection. `GET /api/pages/sites` lists them without secrets.

## 4. Screens (the demo)

- **Landing pages, first screen:** the drawing, "Make your first page", one line, four cards (your own domain, a path
  on your site, your web builder, embed) and New page.
- **List:**
  - A "Live on" column with the place's icon and address (cut short with the full text on hover), or "Not
    published".
  - The header shows the domain with its status, opening Where pages live, or "Connect a domain" when there's none,
    beside New page.
- **Publish:**
  - A dialog with the four choices, each with its own field: the page's ending on the domain, the address on your
    site, which builder, the address of the page it's embedded on.
  - A choice that isn't set up yet shows Connect.
  - After publishing it shows the link, plus the code to copy for a path or an embed.
- **Where pages live** (`/pages/sites`), three cards (replaced by Publishing, section 9):
  - **Your domain:** the address, the DNS record with copy buttons, three steps with check marks, Check now and a menu
    with Remove. It uses `/api/link-domain`: owners only, paid plans.
  - **A path on your site:** a page picker, the address, and Cloudflare, Vercel, Netlify and Next.js tabs, each with
    code to copy.
  - **Web builders:** WordPress and Shopify each Connect in a sheet, or show Connected with Remove. Webflow and Framer
    show Get embed.

## 5. Tests

- pg (`tests/pg/landingSites.pg.ts`):
  - `landing_page_set_target` (members only, the URL cleaned)
  - the sign-up counted from a `target_url` page and once only
  - `site_connections` never shows `secret` to members
- Unit tests:
  - the host's `/<x>` rule
  - the Traefik config
  - the snippets
  - WordPress and Shopify calls with a fake fetch, including an error answer and the missing Shopify scope
  - the plain copy having only absolute addresses
  - the embed script's sizing message
- Browser (`scripts/landing-sites-check.ts`): the first screen, the list, the Publish dialog and Where pages live, in
  light and dark at 1440 and 1024. The plain copy opens with its stylesheet.

## 6. Setup on the server, once

1. Run `213_landing_sites.sql`.
2. Set `TRAEFIK_PROVIDER_KEY` (a long random value) on `claritia-web`.
3. Add to Traefik's static configuration:
   `--providers.http.endpoint=http://claritia-web:3000/api/domains/traefik?key=<that value>` and
   `--providers.http.pollInterval=30s`.
4. Restart Traefik.

Until then, custom domains wait at "Secure link" with a plain line saying so. The other three ways work without it.

## 7. Running cost

| | Beta (50 teams) | Growth (500 teams) |
| --- | --- | --- |
| Certificates (Let's Encrypt through Traefik) | $0 | $0 |
| WordPress and Shopify API calls | $0 | $0 |
| Serving pages on our server (a little more traffic) | about $0 | about $0 (check) |
| Claude tokens | $0, no AI calls added | $0 |
| **Total added** | **about $0 a month** | **about $0 a month (check)** |

## 8. As built (server)

- **Where things are:** `supabase/migrations/213_landing_sites.sql`; `src/lib/pages/siteServer.ts` (publish, check,
  connections), `sites.ts` (WordPress and Shopify calls), `snippets.ts`, `check.ts` (Check now), `plain.ts`,
  `plainCopy.tsx`, `markup.ts` (renders the blocks to HTML: route handlers can't use `react-dom/server`), `embed.ts`;
  `scripts/build-pages-css.mts` (the stylesheet, `npm run build:pages` for dev); `src/lib/domains/traefik.ts`,
  `src/app/api/domains/traefik`; the host rule's deciding route is `src/app/lp/[ws]/[x]`.
- **claritia:** "publish at `/l/<slug>` only" sets `target_url` to the app's host and `/l/<slug>`.
- **Sign-ups:** besides `target_url`, a fill on `<active link domain>/<slug>` counts for that page, so a page opened
  on the domain without being published there still gets its sign-ups.
- **Answers:**
  - `POST /api/pages/<id>/publish` `{ workspaceId, target, url? }` → `{ id, status, target, target_url, remote_id,
    link, snippets? (path), snippet? (embed) }`, or `{ error, code? }` with 4xx.
  - `POST /api/pages/<id>/check` `{ workspaceId }` → `{ ok, error, checked_at, target, target_url }`.
  - `GET /api/pages/sites?workspaceId=` → `{ sites: [{ kind, site, username, created_at }] }`;
    `POST` → `{ ok: true, site }`; `DELETE ?workspaceId=&kind=` → `{ ok: true }`.
  - The editor's Publish (`/api/pages`, action publish) also pushes again to WordPress or Shopify, and its answer
    carries `site: { error }` when that failed.
- **The stylesheet** is scoped under `:is(.claritia-page,#claritia-page-scope)`, so it weighs as an id and wins over a
  theme's own `p`, `h2` and margins; rem sizes are turned to px, so a theme's `html { font-size: 62.5% }` doesn't
  shrink the page. Light only: the plain copy and `?embed=1` have no dark mode.
- **Traefik's list** also carries tracking domains whose DNS points at us.
- **Not done:** Unpublish leaves the WordPress or Shopify page in place; the browser check
  (`scripts/landing-sites-check.ts`) is the screens' part.
- **To check against the vendors' docs** (each also marked "check" in a comment in the code):
  - Cloudflare keeps the Worker's own `x-forwarded-for` on its subrequest (else visits count the Worker's address).
  - Traefik reads `{}` as no routers, and keeps its last configuration when the endpoint answers 500.
  - WordPress: the error codes for a wrong password or user; `wpautop` leaving a `wp:html` block alone; users without
    `unfiltered_html` getting the script stripped; `/wp-json` under plain permalinks.
  - Shopify: the shape of `ACCESS_DENIED`; the `pageCreate` and `pageUpdate` inputs; a page body keeping `<script>`
    and `<link>`; the `currentAppInstallation.accessScopes` query.
  - `inter.woff2` being the variable font with weights 100 to 900.

## 9. Publishing (replaces Where pages live)

The owner found Where pages live messy and its words ("Where pages live", "A path on your site") unclear. The page
is rebuilt for people with little technical skill: plain words first, the technical parts inside sheets. Every
server feature above stays.

- **The page** (`/pages/sites`, `SitesView.tsx`): "Landing pages / Publishing" in the header, one centered column
  (640px) on the white page.
  - The heading "Publishing", then a green bar, "Pages are live at **<address>**": the custom domain when it's
    active (every live page answers there), else the address of the newest live page (`liveAt` in `siteWords.ts`).
    No bar while nothing is published.
  - One card, three rows, each a 32px hue tile, a title, one line and its state:
    - **Claritia domain** (orange, page icon): "Default. Hosted and secured by Claritia." Active while no custom
      domain is working.
    - **Custom domain** (sky, globe): "Publish on a domain you own, such as go.acme.com". Connect, or its state
      (Active, Waiting, Not pointing) and Manage.
    - **Website integration** (teal, site icon): "Publish pages directly to your existing website". Set up, or
      Active and Manage once WordPress or Shopify is connected.
- **Connect custom domain** (`DomainCard.tsx`, a sheet): a Domain field. Once typed, `/api/pages/registrar` looks up
  who it's registered with and the sheet shows the registrar's logo and "Registered with **GoDaddy**". Then the one
  CNAME record to add, Open <the DNS host> when we know its DNS page, and Send instructions to your developer.
  Connect domain saves it through `/api/link-domain` (owners, paid plans; others see one line saying why). Once
  saved, the sheet shows whether the record is found, the three steps, Check now and Remove. Nothing claims to set
  the record up for the team.
- **Website integration** (`IntegrationSheet.tsx`, a sheet): "Select your website platform", six logo tiles
  (WordPress, Shopify, Webflow, Framer, Wix, Squarespace; the picked one has a 2px black ring), Other platform, and
  Continue with <platform>.
  - WordPress and Shopify continue to their keys (`site_connections`, as before), or to the connection with Remove.
  - Webflow, Framer, Wix and Squarespace continue to the embed code with one line on where to paste it.
  - Other platform, and Send instructions to your developer, open the developer step: "Send setup instructions to
    your developer", "Setup takes about 5 minutes.", Developer email, and "You'll be notified when the integration is
    live." Send instructions emails them (`DeveloperSheet.tsx`).
- **Old addresses** (`openingOf` in `siteWords.ts`): `?card=domain` opens the custom domain sheet, `?card=builders`
  and `?card=integration` the platform grid, `?card=path` the developer step, `?connect=wordpress|shopify` that
  builder's step, and `?page=` picks the page for the code.
- **Publish dialog** and the first screen use the same three names. Website integration in Publish picks a connected
  builder, Embed code, or Other platform (the address on the team's own site; the code shows after publishing).
- Logos are `NetworkLogo` everywhere on these screens.

### Server

- `GET /api/pages/registrar?workspaceId=&domain=` (any member, 30 a minute) → `{ registrar: { name, key, dnsKey,
  dnsUrl } | null }`. One RDAP lookup of the registered domain through `https://rdap.org/domain/<domain>`, 5 s at
  most, read for the registrar entity's name (`src/lib/pages/registrar.ts`). Failures answer null. The DNS link
  follows the name servers: Cloudflare's, GoDaddy's (`domaincontrol.com`) and Namecheap's (`registrar-servers.com`)
  are known; other name servers mean no link, since the DNS lives elsewhere; with none listed, the registrar's own
  page. Known pages: GoDaddy's DNS tab, Namecheap's Advanced DNS, Cloudflare's dashboard. rdap.org answers 403 to
  Node's own user agent ("node"), so the lookup sends its own; a `.com` answer takes 1 to 5 s, so some lookups time
  out and the row is left out.
- `POST /api/pages/developer { workspaceId, email, topic: "site" | "domain", platform?, pageId?, hostname? }` (any
  member, 3 a minute) → `{ ok: true }`. It emails the steps through `systemSend` from the alerts address
  (`src/lib/pages/developerEmail.ts`):
  - **site:** who asked and for which team, then Option 1, the code for Cloudflare, Vercel, Netlify and Next.js
    (`pathSnippet`, at `yoursite.com/<slug>`, to be changed to the address they want), Option 2, the embed code, and
    the page's Claritia link. The page is the one asked for, else the newest live one, else the newest.
  - **domain:** the one CNAME record (type, name, value) and what happens once it's found.
  - Each send is kept in `audit_log` as `pages.developer_instructions` (the address, topic, platform, page, domain,
    who asked).
- **Not built:** nothing tells the team yet when the integration goes live. The request is recorded so a later job
  can (for a domain: when `link_domains.status` turns active; for a site: when Check finds the page).

### Running cost

| | Beta (50 teams) | Growth (500 teams) |
| --- | --- | --- |
| RDAP lookups (rdap.org, free) | $0 | $0 |
| Developer emails (a few a month, on the existing sender) | about $0 | about $0 |
| Claude tokens | $0, no AI calls | $0 |
| **Total added** | **about $0 a month** | **about $0 a month** |

### Tests

- `tests/publishing.test.ts`: reading RDAP answers (registrar entity, name servers, no link for unknown ones), the
  lookup failing quietly, the developer email's code and escaping, the green bar's address and the old addresses.
- `scripts/landing-sites-check.ts`: Publishing and each sheet, light and dark.
