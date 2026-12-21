import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { appBase } from "../billing.ts";
import { fetchText } from "../brand/fetchSite.ts";
import { UserError } from "../errors.ts";
import { hostIsPrivate } from "../privateNet.ts";
import { siteKeys } from "../pages/siteServer.ts";
import {
  composioBase,
  composioFetch,
  composioHeaders,
  composioKey,
  type ComposioTool,
} from "../sources/composio.ts";
import { authConfigFor } from "../sources/composioConnect.ts";
import {
  detect,
  siteFace,
  hasTag,
  routesFor,
  tagFor,
  type Platform,
  type Route,
} from "./install.ts";
import {
  githubPlan,
  githubRun,
  gtmPlan,
  gtmRun,
  shopifyRun,
  webflowPlan,
  webflowRun,
  wordpressRun,
} from "./installRoutes.ts";

// The server side of Visitors' setup wizard (docs/visitors-plan.md, Part 3b): reading the site, the sign-ins Composio
// holds (GitHub, Webflow, Tag Manager), and Tia's plan and change for each route. A plan is worked out again on the
// server before each change, so the browser never says what to write. Until Settings › Sites gives site keys, the
// site's domain is its key.

type Db = SupabaseClient;

/** The tools Tia signs in to through Composio. Tag Manager needs our own Google app on Composio (check). */
export const INSTALL_TOOLS: Record<
  Extract<Route, "github" | "webflow" | "gtm">,
  ComposioTool
> = {
  github: { toolkit: "github", scheme: "OAUTH2", managed: true },
  // Its managed app must ask for custom_code:write (check); if not, our own Webflow app in COMPOSIO_AUTH_CONFIG_WEBFLOW.
  webflow: { toolkit: "webflow", scheme: "OAUTH2", managed: true },
  gtm: { toolkit: "googletagmanager", scheme: "OAUTH2", managed: false },
};
const viaComposio = (r: Route): r is keyof typeof INSTALL_TOOLS =>
  r in INSTALL_TOOLS;

async function composio<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${composioBase()}${path}`, {
    ...init,
    headers: composioHeaders(),
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await res.json().catch(() => null)) as T & {
    error?: { message?: string };
  };
  if (!res.ok)
    throw new UserError(
      res.status === 401
        ? "The server's Composio key was turned down."
        : `Composio: ${body?.error?.message ?? res.status}`.slice(0, 200),
    );
  return body;
}

/** The workspace's working sign-in for a tool, or null. Composio's user is the workspace, as for Apps. */
async function accountFor(
  r: keyof typeof INSTALL_TOOLS,
  ws: string,
): Promise<string | null> {
  if (!composioKey()) return null;
  const q = new URLSearchParams({
    user_ids: ws,
    toolkit_slugs: INSTALL_TOOLS[r].toolkit,
    statuses: "ACTIVE",
    limit: "5",
  });
  const d = await composio<{ items?: { id: string; status?: string }[] }>(
    `/api/v3.1/connected_accounts?${q}`,
  );
  return d.items?.find((a) => !a.status || a.status === "ACTIVE")?.id ?? null;
}

async function toolFetch(
  r: keyof typeof INSTALL_TOOLS,
  ws: string,
): Promise<typeof fetch> {
  const account = await accountFor(r, ws);
  if (!account)
    throw new UserError(
      `Connect ${r === "gtm" ? "Tag Manager" : r === "github" ? "GitHub" : "Webflow"} first.`,
    );
  return composioFetch({ account, user: ws });
}

/** Composio's sign-in page for the tool, coming back to the wizard. */
export async function connectUrl(r: Route, ws: string): Promise<string> {
  if (!viaComposio(r)) throw new UserError("Connect it in Apps.");
  if (!composioKey())
    throw new UserError("Sign-ins aren't set up on this server yet.");
  const auth_config_id = await authConfigFor(INSTALL_TOOLS[r]);
  const d = await composio<{ redirect_url?: string }>(
    "/api/v3.1/connected_accounts/link",
    {
      method: "POST",
      body: JSON.stringify({
        auth_config_id,
        user_id: ws,
        callback_url: `${appBase()}/api/visitors/install/back?route=${r}`,
      }),
    },
  );
  if (!d.redirect_url)
    throw new UserError("Composio didn't open a sign-in page.");
  return d.redirect_url;
}

/** Which routes the workspace can use now. */
export async function connections(
  db: Db,
  ws: string,
): Promise<Record<Route, boolean>> {
  const [github, webflow, gtm, shopify, wordpress] = await Promise.all([
    accountFor("github", ws).catch(() => null),
    accountFor("webflow", ws).catch(() => null),
    accountFor("gtm", ws).catch(() => null),
    siteKeys(db, ws, "shopify"),
    siteKeys(db, ws, "wordpress"),
  ]);
  return {
    github: !!github,
    webflow: !!webflow,
    gtm: !!gtm,
    shopify: !!shopify,
    wordpress: !!wordpress,
  };
}

// A domain as typed: "acme.com" and "www.acme.co.uk" match; "localhost", "acme" and "a b.com" don't.
// https://regex101.com/?regex=%5E(%5Ba-z0-9%5D(%5Ba-z0-9-%5D%7B0%2C61%7D%5Ba-z0-9%5D)%3F%5C.)%2B%5Ba-z%5D%7B2%2C63%7D%24&testString=www.acme.co.uk
const DOMAIN = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

export function cleanDomain(raw: unknown): string {
  const d = (typeof raw === "string" ? raw : "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/[/?#].*$/, "");
  if (!DOMAIN.test(d))
    throw new UserError("Enter your site's address, like acme.com.");
  return d;
}

/** The home page, refusing private addresses at every redirect. */
export async function readSite(domain: string): Promise<string> {
  return (await readPage(domain)).text;
}

async function readPage(domain: string): Promise<{ url: string; text: string }> {
  if (await hostIsPrivate(domain))
    throw new UserError("That address isn't on the public internet.");
  const page = await fetchText(
    `https://${domain}/`,
    "text/html",
    600_000,
    10_000,
  );
  if (!page) throw new UserError(`${domain} didn't answer.`);
  return page;
}

export type Look = {
  platform: Platform;
  gtm: string | null;
  routes: Route[];
  found: boolean;
  name: string;
  icon: string;
};

export async function lookAt(domain: string): Promise<Look> {
  const page = await readPage(domain);
  const html = page.text;
  const d = detect(html);
  return {
    ...d,
    ...siteFace(html, page.url),
    routes: routesFor(d.platform, d.gtm),
    found: hasTag(html, domain),
  };
}

/** What Tia will change, shown before she changes it. */
export type Plan =
  | {
      route: Route;
      kind: "change";
      target: string;
      steps: string[];
      file?: { path: string; added: string };
    }
  | { route: "github"; kind: "pick"; repos: string[] }
  | { route: Route; kind: "already"; target: string }
  | { route: Route; kind: "missing"; message: string };

async function containerOf(domain: string): Promise<string> {
  const id = detect(await readSite(domain)).gtm;
  if (!id) throw new UserError(`${domain} doesn't load Tag Manager.`);
  return id;
}

export async function plan(
  db: Db,
  ws: string,
  r: Route,
  domain: string,
  repo?: string | null,
): Promise<Plan> {
  if (r === "github") {
    const p = await githubPlan(await toolFetch("github", ws), {
      domain,
      key: domain,
      repo,
    });
    if (p.kind === "pick") return { route: r, kind: "pick", repos: p.repos };
    if (p.kind === "already")
      return { route: r, kind: "already", target: `${p.repo} · ${p.path}` };
    if (p.kind === "none")
      return {
        route: r,
        kind: "missing",
        message: `Tia couldn't find a layout in ${p.repo}.`,
      };
    return {
      route: r,
      kind: "change",
      target: p.repo,
      steps: [
        `Add the tag to ${p.path}`,
        "Open a pull request for you to merge",
      ],
      file: { path: p.path, added: tagFor(domain) },
    };
  }
  if (r === "webflow") {
    const p = await webflowPlan(await toolFetch("webflow", ws), { domain });
    if (p.kind === "missing")
      return {
        route: r,
        kind: "missing",
        message: `None of your Webflow sites is ${domain}.`,
      };
    return {
      route: r,
      kind: "change",
      target: p.name,
      steps: ["Add the tag to the site's head code", `Publish ${p.name}`],
    };
  }
  if (r === "gtm") {
    const container = await containerOf(domain);
    const p = await gtmPlan(await toolFetch("gtm", ws), { container });
    if (p.kind === "missing")
      return {
        route: r,
        kind: "missing",
        message: `This Google account can't see ${container}.`,
      };
    return {
      route: r,
      kind: "change",
      target: `${p.name} (${container})`,
      steps: ["Add the tag on all pages", "Publish a new version"],
    };
  }
  const keys = await siteKeys(db, ws, r);
  if (!keys)
    return {
      route: r,
      kind: "missing",
      message: `Connect ${r === "shopify" ? "Shopify" : "WordPress"} in Apps first.`,
    };
  return r === "shopify"
    ? {
        route: r,
        kind: "change",
        target: keys.site,
        steps: ["Add the tag to every store page", "Leave checkout untouched"],
      }
    : {
        route: r,
        kind: "change",
        target: keys.site,
        steps: ["Install the Claritia plugin", "Turn it on with your site key"],
      };
}

export type Done = {
  route: Route;
  link?: string;
  label?: string;
  live: boolean;
};

/** Tia's change, after working out the plan again. `live` is whether the site shows the tag right away. */
export async function run(
  db: Db,
  ws: string,
  r: Route,
  domain: string,
  repo?: string | null,
): Promise<Done> {
  if (r === "github") {
    const p = await githubPlan(await toolFetch("github", ws), {
      domain,
      key: domain,
      repo,
    });
    if (p.kind === "already")
      return { route: r, live: false, label: `${p.repo} has it already` };
    if (p.kind !== "change") throw new UserError("Pick the repository first.");
    const pr = await githubRun(await toolFetch("github", ws), p, {
      site: domain,
    });
    return {
      route: r,
      link: pr.url,
      label: `${p.repo}#${pr.number}`,
      live: false,
    };
  }
  if (r === "webflow") {
    const f = await toolFetch("webflow", ws);
    const p = await webflowPlan(f, { domain });
    if (p.kind === "missing")
      throw new UserError(`None of your Webflow sites is ${domain}.`);
    await webflowRun(f, p, { key: domain });
    return { route: r, live: true };
  }
  if (r === "gtm") {
    const f = await toolFetch("gtm", ws);
    const p = await gtmPlan(f, { container: await containerOf(domain) });
    if (p.kind === "missing")
      throw new UserError("This Google account can't see that container.");
    await gtmRun(f, p, { key: domain });
    // The tag loads through gtm.js, so it isn't in the page's HTML: the first visit shows it's working.
    return { route: r, live: false, label: p.name };
  }
  const keys = await siteKeys(db, ws, r);
  if (!keys)
    throw new UserError(
      `Connect ${r === "shopify" ? "Shopify" : "WordPress"} in Apps first.`,
    );
  if (r === "shopify")
    await shopifyRun(
      fetch,
      { shop: keys.site, token: keys.secret },
      { key: domain },
    );
  else {
    if (await hostIsPrivate(keys.site.split("/")[0]!))
      throw new UserError("That address isn't on the public internet.");
    await wordpressRun(
      fetch,
      { site: keys.site, username: keys.username ?? "", password: keys.secret },
      { key: domain },
    );
  }
  return { route: r, live: true };
}
