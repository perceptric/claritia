// Putting the Visitors tag on a team's site (docs/visitors-plan.md, Part 3b). The wizard reads the site's home page,
// names what it's built with, and offers the ways Tia can add the tag for the team: through a sign-in held on Composio
// (GitHub, Webflow, Google Tag Manager) or a site connection Claritia already keeps (Shopify, WordPress, 213). A team
// Tia can't reach sends the tag to their developer or copies it. The tag carries the site's random key (227). Pure
// functions here, run by the server (installServer.ts) and the tests.

export type Platform =
  | "webflow"
  | "wordpress"
  | "shopify"
  | "framer"
  | "wix"
  | "squarespace"
  | "nextjs"
  | "html";
export type Route = "github" | "webflow" | "shopify" | "wordpress" | "gtm";

export const PLATFORMS: Record<
  Platform,
  { label: string; logo: string; where: string }
> = {
  webflow: {
    label: "Webflow",
    logo: "webflow",
    where: "Site settings › Custom code › Head code",
  },
  wordpress: {
    label: "WordPress",
    logo: "wordpress",
    where: "Your theme's header, or a header and footer plugin",
  },
  shopify: {
    label: "Shopify",
    logo: "shopify",
    where: "Online Store › Themes › Edit code › theme.liquid, before </head>",
  },
  framer: {
    label: "Framer",
    logo: "framer",
    where: "Site settings › General › Custom code › Start of <head> tag",
  },
  wix: {
    label: "Wix",
    logo: "wix",
    where: "Settings › Custom code › Add custom code › Head, all pages",
  },
  squarespace: {
    label: "Squarespace",
    logo: "squarespace",
    where: "Settings › Developer tools › Code injection › Header",
  },
  nextjs: {
    label: "Next.js",
    logo: "nextjs",
    where: "app/layout.tsx, inside <head>",
  },
  html: {
    label: "Custom code",
    logo: "",
    where: "Every page, inside <head>",
  },
};

/** How Tia gets in, and what she'll change. `via` is who holds the sign-in. */
export const ROUTES: Record<
  Route,
  {
    label: string;
    logo: string;
    via: "Composio" | "Apps";
    short: string;
    promise: string;
    plan: string[];
    steps: string[];
  }
> = {
  github: {
    short: "Opens a pull request",
    promise:
      "Tia adds the tag in a pull request. Nothing changes until you merge it.",
    label: "GitHub",
    logo: "github",
    via: "Composio",
    plan: [
      "Find the layout every page uses",
      "Add the tag to its <head>",
      "Open a pull request for you to merge",
    ],
    steps: [
      "Connected to GitHub",
      "Found the layout",
      "Added the tag",
      "Opened a pull request",
    ],
  },
  webflow: {
    short: "Adds it and publishes",
    promise: "Tia adds the tag to your site's head code and publishes it.",
    label: "Webflow",
    logo: "webflow",
    via: "Composio",
    plan: ["Add the tag to the site's head code", "Publish the site"],
    steps: [
      "Connected to Webflow",
      "Added the tag to the head code",
      "Published the site",
    ],
  },
  shopify: {
    short: "Adds it to every store page",
    promise:
      "Tia adds the tag to your store's pages. Checkout stays untouched.",
    label: "Shopify",
    logo: "shopify",
    via: "Apps",
    plan: ["Add the tag to every store page", "Leave checkout untouched"],
    steps: [
      "Connected to Shopify",
      "Added the tag to the store",
      "Checked the store's home page",
    ],
  },
  wordpress: {
    short: "Adds it with a plugin",
    promise: "Tia installs a Claritia plugin that adds the tag.",
    label: "WordPress",
    logo: "wordpress",
    via: "Apps",
    plan: ["Install the Claritia plugin", "Activate it with your site key"],
    steps: [
      "Connected to WordPress",
      "Installed the Claritia plugin",
      "Activated the plugin",
    ],
  },
  gtm: {
    short: "Adds it on all pages",
    promise:
      "Tia adds the tag on all pages in your container and publishes it.",
    label: "Google Tag Manager",
    logo: "googletagmanager",
    via: "Composio",
    plan: [
      "Add the tag on all pages in your container",
      "Publish a new version",
    ],
    steps: [
      "Connected to Tag Manager",
      "Added the tag on all pages",
      "Published a new version",
    ],
  },
};

// The signs each builder leaves in the page it serves, checked in this order (Shopify themes can carry a Webflow
// export, and many builders serve a Next.js front end, so Next.js goes last).
const SIGNS: [Platform, RegExp][] = [
  ["shopify", /cdn\.shopify\.com|Shopify\.theme|myshopify\.com/i],
  [
    "webflow",
    /data-wf-(?:page|site)|website-files\.com|assets\.website-files|<meta[^>]+generator[^>]+Webflow/i,
  ],
  [
    "framer",
    /framerusercontent\.com|data-framer-|<meta[^>]+generator[^>]+Framer/i,
  ],
  [
    "wix",
    /static\.wixstatic\.com|static\.parastorage\.com|<meta[^>]+generator[^>]+Wix/i,
  ],
  [
    "squarespace",
    /static1\.squarespace\.com|assets\.squarespace\.com|<!-- This is Squarespace/i,
  ],
  [
    "wordpress",
    /\/wp-content\/|\/wp-includes\/|<meta[^>]+generator[^>]+WordPress/i,
  ],
  ["nextjs", /__NEXT_DATA__|\/_next\/static\//],
];

const GTM = /GTM-[A-Z0-9]{4,10}/;

/** What a home page is built with, and its Tag Manager container if it loads one. */
export function detect(html: string): {
  platform: Platform;
  gtm: string | null;
} {
  const platform = SIGNS.find(([, re]) => re.test(html))?.[0] ?? "html";
  const gtm = /googletagmanager\.com/i.test(html)
    ? (html.match(GTM)?.[0] ?? null)
    : null;
  return { platform, gtm };
}

/** The ways Tia can add the tag, best first. None means the team copies it or sends it to their developer. */
export function routesFor(platform: Platform, gtm: string | null): Route[] {
  const own: Partial<Record<Platform, Route>> = {
    webflow: "webflow",
    shopify: "shopify",
    wordpress: "wordpress",
    nextjs: "github",
    html: "github",
  };
  const first = own[platform];
  // A builder without an API for site code (Framer, Wix, Squarespace) is still reachable through its Tag Manager.
  return [
    ...(gtm && !first ? ["gtm" as const] : []),
    ...(first ? [first] : []),
    ...(gtm && first ? ["gtm" as const] : []),
  ];
}

export const TAG_SRC = "https://app.tryclaritia.com/f/embed.js";
export const tagFor = (key: string) =>
  `<script defer src="${TAG_SRC}" data-site="${key}"></script>`;

const esc = (k: string) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The tag's address with the key in it, for places that take only an address (Shopify's script tags). */
export const tagSrcFor = (key: string) =>
  `${TAG_SRC}?site=${encodeURIComponent(key)}`;

/** A mark in the code Tia adds where there's no <script> tag to see (Webflow's inline script, Tag Manager's tag). */
export const markFor = (key: string) => `claritia-visitors:${key}`;

/**
 * Whether a page already loads the tag for this site key: the <script> tag with data-site, the address with ?site=
 * (Shopify lists it in its own loader, with its slashes escaped), or the mark in Webflow's loader.
 */
export function hasTag(html: string, key: string): boolean {
  const k = esc(key);
  const page = html.replace(/\\\//g, "/");
  const tag = [...page.matchAll(/<script\b[^>]*>/gi)].some(
    ([t]) =>
      t.includes("/f/embed.js") && new RegExp(`data-site=["']${k}["']`).test(t),
  );
  return (
    tag ||
    new RegExp(
      `/f/embed\\.js\\?site=${esc(encodeURIComponent(key))}(?![\\w.%-])`,
    ).test(page) ||
    new RegExp(`${esc(markFor(key))}(?![\\w.-])`).test(page)
  );
}

/** The page with the tag just before `</head>`; unchanged when it's there already or the page has no head. */
export function addToHead(
  html: string,
  key: string,
): { html: string; changed: boolean } {
  if (hasTag(html, key)) return { html, changed: false };
  const at = html.search(/<\/head>/i);
  if (at < 0) return { html, changed: false };
  const indent = html.slice(0, at).match(/\n([ \t]*)[^\n]*$/)?.[1] ?? "";
  return {
    html: `${html.slice(0, at)}  ${tagFor(key)}\n${indent}${html.slice(at)}`,
    changed: true,
  };
}

/** A sample home page per builder, for the tests of `detect` (the wizard reads the site's own page on the server). */
export function samplePage(platform: Platform, gtm: string | null): string {
  const head: Record<Platform, string> = {
    webflow: `<html data-wf-page="64f" data-wf-site="64e"><head><link href="https://assets.website-files.com/64e/site.css" rel="stylesheet">`,
    wordpress: `<html><head><meta name="generator" content="WordPress 6.7"><link rel="stylesheet" href="/wp-content/themes/acme/style.css">`,
    shopify: `<html><head><script src="https://cdn.shopify.com/s/files/1/theme.js"></script>`,
    framer: `<html><head><meta name="generator" content="Framer 2f1"><link href="https://framerusercontent.com/sites/1/a.css">`,
    wix: `<html><head><meta name="generator" content="Wix.com Website Builder"><link href="https://static.parastorage.com/a.css">`,
    squarespace: `<html><head><!-- This is Squarespace. --><link href="https://static1.squarespace.com/static/a.css">`,
    nextjs: `<html><head><script src="/_next/static/chunks/main.js" defer></script>`,
    html: `<html><head><link rel="stylesheet" href="/site.css">`,
  };
  const tm = gtm
    ? `<script>(function(w,d,s,l,i){})(window,document,'script','dataLayer','${gtm}');</script><script src="https://www.googletagmanager.com/gtm.js?id=${gtm}"></script>`
    : "";
  return `${head[platform]}${tm}\n</head><body></body></html>`;
}

// What the real install uses -----------------------------------------------------------------------------------------

/**
 * The tag as a few lines of JavaScript, for places that take code rather than a <script> tag (Webflow's inline
 * scripts). It adds the same tag to the head once, and carries the mark so the check can see it in the page.
 */
export function loaderJs(key: string): string {
  const k = JSON.stringify(key);
  return `/* ${markFor(key)} */(function(d){if(d.querySelector('script[data-site=${k.replace(/"/g, '\\"')}]'))return;var s=d.createElement("script");s.defer=true;s.src=${JSON.stringify(TAG_SRC)};s.setAttribute("data-site",${k});d.head.appendChild(s)})(document);`;
}

/** Files that hold every page's <head>, in the order Tia looks for them. */
export const LAYOUT_FILES = [
  "app/layout.tsx",
  "app/layout.jsx",
  "app/layout.js",
  "src/app/layout.tsx",
  "src/app/layout.jsx",
  "src/app/layout.js",
  "pages/_document.tsx",
  "pages/_document.jsx",
  "pages/_document.js",
  "src/pages/_document.tsx",
  "src/pages/_document.jsx",
  "src/pages/_document.js",
  "src/layouts/Layout.astro",
  "src/layouts/BaseLayout.astro",
  "index.html",
  "public/index.html",
  "src/index.html",
] as const;

// JSX's <head> or Next's <Head>, opening: "<head>" and "<Head lang='en'>" match; "<header>" doesn't.
const HEAD_OPEN = /<(head|Head)(\s[^>]*)?>/;
// The <html> element's opening tag: '<html lang="en">' and '<html lang={x}>' match.
const HTML_OPEN = /<html(\s[^>]*)?>/;

/**
 * One layout file with the tag in its head: an HTML or Astro file before </head>; a Next.js layout or _document
 * right after its <head> or <Head> opens, or in a new <head> just inside <html>. `changed` is false when the tag is
 * there already or the file has nowhere to put it, so Tia never adds it twice or guesses.
 */
export function patchLayout(
  path: string,
  source: string,
  key: string,
): { source: string; changed: boolean } {
  if (source.includes("/f/embed.js")) return { source, changed: false };
  if (/\.(html|astro)$/.test(path)) {
    const r = addToHead(source, key);
    return { source: r.html, changed: r.changed };
  }
  const tag = tagFor(key);
  const indentAt = (i: number) =>
    source.slice(0, i).match(/(?:^|\n)([ \t]*)[^\n]*$/)?.[1] ?? "";
  const head = HEAD_OPEN.exec(source);
  if (head) {
    const at = head.index + head[0].length;
    const pad = `${indentAt(head.index)}  `;
    return {
      source: `${source.slice(0, at)}\n${pad}${tag}${source.slice(at)}`,
      changed: true,
    };
  }
  const html = HTML_OPEN.exec(source);
  if (html) {
    const at = html.index + html[0].length;
    const pad = `${indentAt(html.index)}  `;
    return {
      source: `${source.slice(0, at)}\n${pad}<head>\n${pad}  ${tag}\n${pad}</head>${source.slice(at)}`,
      changed: true,
    };
  }
  return { source, changed: false };
}

const label = (domain: string) =>
  domain.replace(/^www\./, "").split(".")[0] ?? "";
const hostOfUrl = (u: string) =>
  u
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/[/?#].*$/, "")
    .replace(/^www\./, "");

/**
 * The repository that is most likely the site: its homepage is the domain, or its name is the domain or the domain's
 * first word with "site", "web" or "www". Null when nothing fits well, so the team picks instead of Tia guessing.
 */
export function pickRepo(
  repos: { full_name: string; name: string; homepage?: string | null }[],
  domain: string,
): string | null {
  const d = hostOfUrl(domain);
  const word = label(d);
  const byHome = repos.find((r) => r.homepage && hostOfUrl(r.homepage) === d);
  if (byHome) return byHome.full_name;
  const names = [
    d,
    d.replace(/\./g, "-"),
    word && `${word}-website`,
    word && `${word}-site`,
    word && `${word}-web`,
    word && `${word}-www`,
    word && `${word}.com`,
  ].filter(Boolean);
  const byName = repos.find((r) => names.includes(r.name.toLowerCase()));
  return byName?.full_name ?? null;
}

/**
 * Every repository, the ones that look like the site first: homepage on the domain, then the domain's word as the
 * whole name or part of it, then the rest in the order given (most recently pushed). `matched` are the ones that look
 * like it, best first.
 */
export function rankRepos(
  repos: { full_name: string; name: string; homepage?: string | null }[],
  domain: string,
): { repos: string[]; matched: string[] } {
  const d = hostOfUrl(domain);
  const word = label(d).toLowerCase();
  const score = (r: (typeof repos)[number]) => {
    const name = r.name.toLowerCase();
    const home = r.homepage ? hostOfUrl(r.homepage) : "";
    if (home && home === d) return 4;
    if (word.length < 3) return 0;
    if (name === word || name === d || name === d.replace(/\./g, "-")) return 3;
    if (name.split(/[^a-z0-9]+/).includes(word)) return 2;
    if (name.includes(word) || (home && home.includes(word))) return 1;
    return 0;
  };
  const ranked = repos
    .map((r, i) => ({ r, i, s: score(r) }))
    .sort((a, b) => b.s - a.s || a.i - b.i);
  return {
    repos: ranked.map((x) => x.r.full_name),
    matched: ranked.filter((x) => x.s > 0).map((x) => x.r.full_name),
  };
}

/** The Webflow site served at the domain, from GET /v2/sites (customDomains, or its webflow.io name). */
export function pickWebflowSite(
  sites: {
    id: string;
    displayName?: string;
    shortName?: string;
    customDomains?: { id: string; url: string }[];
  }[],
  domain: string,
): { id: string; name: string; domains: string[] } | null {
  const d = hostOfUrl(domain);
  const site =
    sites.find((s) =>
      (s.customDomains ?? []).some((c) => hostOfUrl(c.url) === d),
    ) ??
    sites.find(
      (s) =>
        s.shortName &&
        (d === `${s.shortName}.webflow.io` || s.shortName === label(d)),
    ) ??
    (sites.length === 1 ? sites[0] : undefined);
  return site
    ? {
        id: site.id,
        name: site.displayName || site.shortName || d,
        domains: (site.customDomains ?? []).map((c) => c.id),
      }
    : null;
}

const ESC: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
const html = (t: string) => t.replace(/[&<>"']/g, (c) => ESC[c]!);

/** The email Send to developer sends: what to add, where for this builder, and who asked. */
export function developerMail(o: {
  team: string;
  from: string;
  site: string;
  key: string;
  platform: Platform;
}): { subject: string; text: string; html: string } {
  const where = PLATFORMS[o.platform].where;
  const tag = tagFor(o.key);
  const subject = `Add Claritia's tag to ${o.site}`;
  const lines = [
    `${o.from} at ${o.team} asked for this.`,
    `Add this line to the <head> of every page on ${o.site}:`,
  ];
  const text = [
    ...lines,
    "",
    tag,
    "",
    `On ${PLATFORMS[o.platform].label}: ${where}.`,
    "",
    "It loads after the page, sets no cookies, and skips visitors who opt out with Global Privacy Control.",
  ].join("\n");
  const body = `<div style="font-family:Inter,Arial,sans-serif;font-size:14px;line-height:22px;color:#171717">${lines.map((l) => `<p style="margin:0 0 12px">${html(l)}</p>`).join("")}<pre style="margin:0 0 12px;padding:12px;background:#f5f5f5;border-radius:8px;white-space:pre-wrap;word-break:break-all;font-family:Inter,Arial,sans-serif;font-size:13px">${html(tag)}</pre><p style="margin:0 0 12px">On ${html(PLATFORMS[o.platform].label)}: ${html(where)}.</p><p style="margin:0;color:#737373">It loads after the page, sets no cookies, and skips visitors who opt out with Global Privacy Control.</p></div>`;
  return { subject, text, html: body };
}

const DID: Record<string, string> = {
  Add: "Added",
  Open: "Opened",
  Publish: "Published",
  Install: "Installed",
  Activate: "Activated",
  Leave: "Left",
  Find: "Found",
};

/** A step Tia plans ("Open a pull request for you to merge") as she reports it once done ("Opened a pull request"). */
export function doneText(step: string): string {
  const [first, ...rest] = step.split(" ");
  const said = DID[first] ? [DID[first], ...rest].join(" ") : step;
  return said.replace(/ for you to merge$/, "");
}

/** The site as people know it: its name and icon, read from its home page. The icon is always a full https address. */
export function siteFace(
  html: string,
  pageUrl: string,
): { name: string; icon: string } {
  const head = html.slice(0, 200_000);
  const attr = (tag: string, name: string) =>
    new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, "i").exec(tag)?.[1];
  const abs = (href: string | undefined) => {
    if (!href) return "";
    try {
      const u = new URL(href.replace(/&amp;/g, "&"), pageUrl);
      return u.protocol === "https:" ? u.href : "";
    } catch {
      return "";
    }
  };
  const links = head.match(/<link\b[^>]*>/gi) ?? [];
  const rel = (r: RegExp) =>
    links.find((l) => r.test(attr(l, "rel") ?? "") && attr(l, "href"));
  const iconTag =
    rel(/apple-touch-icon/i) ??
    links.find(
      (l) =>
        /(^|\s)icon(\s|$)/i.test(attr(l, "rel") ?? "") &&
        /\.(svg|png)(\?|$)/i.test(attr(l, "href") ?? ""),
    ) ??
    rel(/(^|\s)icon(\s|$)/i);
  const icon =
    abs(iconTag ? attr(iconTag, "href") : undefined) || abs("/favicon.ico");
  const meta = (head.match(/<meta\b[^>]*>/gi) ?? []).find(
    (m) => (attr(m, "property") ?? attr(m, "name")) === "og:site_name",
  );
  const title = /<title[^>]*>([^<]*)<\/title>/i.exec(head)?.[1] ?? "";
  const clean = (s: string) =>
    s
      .replace(/&amp;/g, "&")
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/\s+/g, " ")
      .trim();
  const name =
    clean(meta ? (attr(meta, "content") ?? "") : "") ||
    clean(title.split(/\s+[|\-–—·:]\s+/)[0] ?? "");
  return { name, icon };
}
