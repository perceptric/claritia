// Putting the Visitors tag on a team's site (docs/visitors-plan.md, Part 3b). The wizard reads the site's home page,
// names what it's built with, and offers the ways Tia can add the tag for the team: through a sign-in held on Composio
// (GitHub, Webflow, Google Tag Manager) or a site connection Claritia already keeps (Shopify, WordPress, 213). A team
// Tia can't reach sends the tag to their developer or copies it. Pure functions here: the demo runs them on sample
// pages, and the real install will run the same ones on the server.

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
    label: "Your own code",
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
    short: "Adds it with a small plugin",
    promise: "Tia installs a small Claritia plugin that adds the tag.",
    label: "WordPress",
    logo: "wordpress",
    via: "Apps",
    plan: ["Install the Claritia plugin", "Turn it on with your site key"],
    steps: [
      "Connected to WordPress",
      "Installed the Claritia plugin",
      "Turned it on",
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

/** Whether a page already loads the tag for this site key (the check after an install, and before adding twice). */
export function hasTag(html: string, key: string): boolean {
  return [...html.matchAll(/<script\b[^>]*>/gi)].some(
    ([s]) =>
      s.includes("/f/embed.js") &&
      new RegExp(
        `data-site=["']${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["']`,
      ).test(s),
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

/** A sample home page per builder, for the demo (the real wizard fetches the site's own page on the server). */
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

/** The demo's guess for a domain: steady for the same domain, so a reload shows the same builder. */
export function demoGuess(domain: string): {
  platform: Platform;
  gtm: string | null;
} {
  // Only builders Tia can reach, so the demo shows her at work; the picker still offers every builder.
  const order: Platform[] = ["webflow", "nextjs", "wordpress", "shopify"];
  let h = 0;
  for (const c of domain) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const platform = order[h % order.length];
  const gtm =
    h % 2 === 0
      ? `GTM-${(h % 0xfffff).toString(36).toUpperCase().padStart(5, "K")}`
      : null;
  return detect(samplePage(platform, gtm));
}
