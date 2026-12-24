// The calls Tia makes to put the Visitors tag on a site (docs/visitors-plan.md, Part 3b). Each takes a fetch: for
// GitHub, Webflow and Tag Manager it's Composio's proxy for the workspace's connected account (composioFetch), so the
// sign-in never reaches Claritia; for Shopify and WordPress it's a plain fetch with the keys from the site
// connections landing pages already keep (213). Each one looks first (plan), shows what it will change, and only
// changes it when asked (run). Running twice changes nothing the second time.

import { UserError } from "../errors.ts";
import {
  LAYOUT_FILES,
  loaderJs,
  markFor,
  patchLayout,
  pickRepo,
  rankRepos,
  pickWebflowSite,
  tagFor,
  tagSrcFor,
} from "./install.ts";

type Fetch = typeof fetch;
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {};
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const text = (v: unknown): string =>
  typeof v === "string" ? v : typeof v === "number" ? String(v) : "";

const TIMEOUT_MS = 15_000;
/** What the tag is called in each tool, so a second run finds the first. */
export const TAG_NAME = "Claritia Visitors";

async function call(
  f: Fetch,
  url: string,
  init: RequestInit = {},
  who = "The site",
): Promise<{ status: number; body: unknown }> {
  let res: Response;
  try {
    res = await f(url, {
      ...init,
      signal: init.signal ?? AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        accept: "application/json",
        ...(init.body ? { "content-type": "application/json" } : {}),
        ...(init.headers as Record<string, string> | undefined),
      },
    });
  } catch {
    throw new UserError(`${who} didn't respond. Try again.`);
  }
  const raw = await res.text();
  let body: unknown = raw;
  try {
    body = raw ? JSON.parse(raw) : null;
  } catch {
    // Not JSON: kept as text.
  }
  return { status: res.status, body };
}

const ok = (s: number) => s >= 200 && s < 300;
/** A refusal as one plain line: what the tool said, or its status. Sign-ins that went bad ask to connect again. */
function refused(who: string, r: { status: number; body: unknown }): UserError {
  if (r.status === 401) return new UserError(`Connect ${who} again.`);
  const said =
    text(obj(r.body).message) ||
    text(obj(obj(r.body).error).message) ||
    text(obj(r.body).msg);
  return new UserError(
    said
      ? `${who} said: ${said.slice(0, 200)}`
      : `${who} answered ${r.status}.`,
  );
}

// GitHub: a pull request -----------------------------------------------------------------------------------------

const GH = "https://api.github.com";
const ghHeaders = {
  accept: "application/vnd.github+json",
  "x-github-api-version": "2022-11-28",
};
const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");
const unb64 = (s: string) =>
  Buffer.from(s.replace(/\s/g, ""), "base64").toString("utf8");
// A repository's full name as GitHub writes it: "acme/website" matches; "acme" and "../x" don't.
const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export type GithubPlan =
  | { kind: "pick"; repos: string[]; matched: string[] }
  | { kind: "already"; repo: string; path: string }
  | { kind: "none"; repo: string }
  | {
      kind: "change";
      repo: string;
      branch: string;
      path: string;
      sha: string;
      before: string;
      after: string;
    };

const REPO_PAGES = 5;

/** The repository (the one picked, else the best match), the layout file, and the file with the tag added. */
export async function githubPlan(
  f: Fetch,
  o: { domain: string; key: string; repo?: string | null },
): Promise<GithubPlan> {
  const gh = (path: string) =>
    call(f, `${GH}${path}`, { headers: ghHeaders }, "GitHub");
  let repo = o.repo && REPO.test(o.repo) ? o.repo : null;
  if (!repo) {
    // Up to 500, most recently pushed first: a team with many repositories still finds its site.
    const all: unknown[] = [];
    for (let page = 1; page <= REPO_PAGES; page++) {
      const r = await gh(
        `/user/repos?per_page=100&page=${page}&sort=pushed&affiliation=owner,collaborator,organization_member`,
      );
      if (!ok(r.status)) {
        if (page === 1) throw refused("GitHub", r);
        break;
      }
      const got = arr(r.body);
      all.push(...got);
      if (got.length < 100) break;
    }
    const repos = all
      .map(obj)
      .filter((x) => obj(x.permissions).push !== false && !x.archived)
      .map((x) => ({
        full_name: text(x.full_name),
        name: text(x.name),
        homepage: text(x.homepage) || null,
      }));
    repo = pickRepo(repos, o.domain);
    if (!repo) return { kind: "pick", ...rankRepos(repos, o.domain) };
  }
  const info = await gh(`/repos/${repo}`);
  if (!ok(info.status)) throw refused("GitHub", info);
  const branch = text(obj(info.body).default_branch) || "main";
  for (const path of LAYOUT_FILES) {
    const r = await gh(
      `/repos/${repo}/contents/${path}?ref=${encodeURIComponent(branch)}`,
    );
    if (r.status === 404) continue;
    if (!ok(r.status)) throw refused("GitHub", r);
    const file = obj(r.body);
    const before = unb64(text(file.content));
    const p = patchLayout(path, before, o.key);
    if (before.includes("/f/embed.js")) return { kind: "already", repo, path };
    if (!p.changed) continue;
    return {
      kind: "change",
      repo,
      branch,
      path,
      sha: text(file.sha),
      before,
      after: p.source,
    };
  }
  return { kind: "none", repo };
}

/** A branch off the default one, the file changed on it, and a pull request back. Nothing merges by itself. */
export async function githubRun(
  f: Fetch,
  plan: Extract<GithubPlan, { kind: "change" }>,
  o: { site: string; key: string; now?: number },
): Promise<{ number: number; url: string }> {
  const gh = (path: string, init: RequestInit = {}) =>
    call(f, `${GH}${path}`, { ...init, headers: ghHeaders }, "GitHub");
  const head = await gh(
    `/repos/${plan.repo}/git/ref/heads/${encodeURIComponent(plan.branch)}`,
  );
  if (!ok(head.status)) throw refused("GitHub", head);
  const branch = `claritia/visitors-tag-${(o.now ?? Date.now()).toString(36)}`;
  const made = await gh(`/repos/${plan.repo}/git/refs`, {
    method: "POST",
    body: JSON.stringify({
      ref: `refs/heads/${branch}`,
      sha: text(obj(obj(head.body).object).sha),
    }),
  });
  if (!ok(made.status)) throw refused("GitHub", made);
  const put = await gh(`/repos/${plan.repo}/contents/${plan.path}`, {
    method: "PUT",
    body: JSON.stringify({
      message: `Add Claritia's Visitors tag to ${plan.path}`,
      content: b64(plan.after),
      sha: plan.sha,
      branch,
    }),
  });
  if (!ok(put.status)) throw refused("GitHub", put);
  const pr = await gh(`/repos/${plan.repo}/pulls`, {
    method: "POST",
    body: JSON.stringify({
      title: "Add Claritia's Visitors tag",
      head: branch,
      base: plan.branch,
      body: `Adds one line to the <head> in \`${plan.path}\` so Claritia can show visits to ${o.site}.\n\n\`\`\`html\n${tagFor(o.key)}\n\`\`\`\n\nOpened by Tia, from Claritia's Visitors setup.`,
    }),
  });
  if (!ok(pr.status)) throw refused("GitHub", pr);
  return {
    number: Number(obj(pr.body).number) || 0,
    url: text(obj(pr.body).html_url),
  };
}

// Webflow: an inline script in the site's head, then publish -----------------------------------------------------

const WF = "https://api.webflow.com/v2";

export type WebflowPlan =
  | { kind: "change"; siteId: string; name: string; domains: string[] }
  | { kind: "missing" };

export async function webflowPlan(
  f: Fetch,
  o: { domain: string },
): Promise<WebflowPlan> {
  const r = await call(f, `${WF}/sites`, {}, "Webflow");
  if (!ok(r.status)) throw refused("Webflow", r);
  const sites = arr(obj(r.body).sites).map((s) => {
    const x = obj(s);
    return {
      id: text(x.id),
      displayName: text(x.displayName),
      shortName: text(x.shortName),
      customDomains: arr(x.customDomains).map((c) => ({
        id: text(obj(c).id),
        url: text(obj(c).url),
      })),
    };
  });
  const site = pickWebflowSite(sites, o.domain);
  return site
    ? {
        kind: "change",
        siteId: site.id,
        name: site.name,
        domains: site.domains,
      }
    : { kind: "missing" };
}

/** Register the loader (or find it), apply it to the head with the scripts already there, then publish. */
export async function webflowRun(
  f: Fetch,
  plan: Extract<WebflowPlan, { kind: "change" }>,
  o: { key: string },
): Promise<{ published: boolean }> {
  const wf = (path: string, init: RequestInit = {}) =>
    call(f, `${WF}${path}`, init, "Webflow");
  const site = encodeURIComponent(plan.siteId);
  const listed = await wf(`/sites/${site}/registered_scripts`);
  if (!ok(listed.status)) throw refused("Webflow", listed);
  // Webflow keeps a registered script's version for good, so the key is in its name: a new key is a new script.
  const display = `${TAG_NAME} ${o.key}`.slice(0, 50);
  let script = arr(obj(listed.body).registeredScripts)
    .map(obj)
    .find((s) => text(s.displayName) === display);
  if (!script) {
    const made = await wf(`/sites/${site}/registered_scripts/inline`, {
      method: "POST",
      body: JSON.stringify({
        sourceCode: loaderJs(o.key),
        version: "1.0.0",
        displayName: display,
      }),
    });
    if (!ok(made.status)) throw refused("Webflow", made);
    script = obj(made.body);
  }
  const id = text(script.id);
  const version = text(script.version) || "1.0.0";
  const applied = await wf(`/sites/${site}/custom_code`);
  if (!ok(applied.status) && applied.status !== 404)
    throw refused("Webflow", applied);
  // PUT replaces the whole list, so the site's other scripts go back with ours.
  const scripts = arr(obj(applied.body).scripts)
    .map(obj)
    .map((s) => ({
      id: text(s.id),
      location: text(s.location),
      version: text(s.version),
    }));
  if (!scripts.some((s) => s.id === id)) {
    const put = await wf(`/sites/${site}/custom_code`, {
      method: "PUT",
      body: JSON.stringify({
        scripts: [...scripts, { id, location: "header", version }],
      }),
    });
    if (!ok(put.status)) throw refused("Webflow", put);
  }
  const pub = await wf(`/sites/${site}/publish`, {
    method: "POST",
    body: JSON.stringify({
      customDomains: plan.domains,
      publishToWebflowSubdomain: true,
    }),
  });
  if (!ok(pub.status)) throw refused("Webflow", pub);
  return { published: true };
}

// Google Tag Manager: a Custom HTML tag on All Pages, then a published version ----------------------------------

const TM = "https://tagmanager.googleapis.com/tagmanager/v2";
/** Tag Manager's built-in All Pages trigger. */
export const ALL_PAGES = "2147479553";

export type GtmPlan =
  | { kind: "change"; workspace: string; name: string }
  | { kind: "missing" };

/** The workspace of the container the site loads (its GTM- id), in any account the sign-in can see. */
export async function gtmPlan(
  f: Fetch,
  o: { container: string },
): Promise<GtmPlan> {
  const tm = (path: string) => call(f, `${TM}/${path}`, {}, "Tag Manager");
  const accounts = await tm("accounts");
  if (!ok(accounts.status)) throw refused("Tag Manager", accounts);
  for (const a of arr(obj(accounts.body).account).map(obj)) {
    const cs = await tm(`${text(a.path)}/containers`);
    if (!ok(cs.status)) continue;
    const c = arr(obj(cs.body).container)
      .map(obj)
      .find((x) => text(x.publicId) === o.container);
    if (!c) continue;
    const ws = await tm(`${text(c.path)}/workspaces`);
    if (!ok(ws.status)) throw refused("Tag Manager", ws);
    const w = arr(obj(ws.body).workspace).map(obj)[0];
    if (!w) throw new UserError("That container has no workspace.");
    return {
      kind: "change",
      workspace: text(w.path),
      name: text(c.name) || o.container,
    };
  }
  return { kind: "missing" };
}

export async function gtmRun(
  f: Fetch,
  plan: Extract<GtmPlan, { kind: "change" }>,
  o: { key: string },
): Promise<{ version: string }> {
  const tm = (path: string, init: RequestInit = {}) =>
    call(f, `${TM}/${path}`, init, "Tag Manager");
  const tags = await tm(`${plan.workspace}/tags`);
  if (!ok(tags.status)) throw refused("Tag Manager", tags);
  const html = `<!-- ${markFor(o.key)} -->\n${tagFor(o.key)}`;
  if (
    !arr(obj(tags.body).tag)
      .map(obj)
      .some((t) => text(t.name) === TAG_NAME)
  ) {
    const made = await tm(`${plan.workspace}/tags`, {
      method: "POST",
      body: JSON.stringify({
        name: TAG_NAME,
        type: "html",
        parameter: [{ type: "template", key: "html", value: html }],
        firingTriggerId: [ALL_PAGES],
      }),
    });
    if (!ok(made.status)) throw refused("Tag Manager", made);
  }
  const v = await tm(`${plan.workspace}:create_version`, {
    method: "POST",
    body: JSON.stringify({
      name: TAG_NAME,
      notes: "Added by Tia, from Claritia's Visitors setup.",
    }),
  });
  if (!ok(v.status)) throw refused("Tag Manager", v);
  const version = text(obj(obj(v.body).containerVersion).path);
  if (!version)
    throw new UserError(
      "Tag Manager didn't create a version. Publish it in Tag Manager.",
    );
  const pub = await tm(`${version}:publish`, { method: "POST" });
  if (!ok(pub.status)) throw refused("Tag Manager", pub);
  return { version };
}

// Shopify: a script tag on the storefront (never checkout) --------------------------------------------------------

/** Shopify's Admin API version, as landing pages use it. */
const SHOPIFY_API = "2025-01";
export const SHOPIFY_TAG_SCOPE = "write_script_tags";

export async function shopifyRun(
  f: Fetch,
  s: { shop: string; token: string },
  o: { key: string },
): Promise<{ id: string }> {
  const src = tagSrcFor(o.key);
  const gql = async (query: string, variables: Obj = {}) => {
    const r = await call(
      f,
      `https://${s.shop}/admin/api/${SHOPIFY_API}/graphql.json`,
      {
        method: "POST",
        headers: { "x-shopify-access-token": s.token },
        body: JSON.stringify({ query, variables }),
      },
      "Shopify",
    );
    const errors = arr(obj(r.body).errors).map(obj);
    const denied =
      r.status === 403 ||
      errors.some(
        (e) =>
          /ACCESS_DENIED/.test(text(obj(e.extensions).code)) ||
          text(e.message).includes(SHOPIFY_TAG_SCOPE),
      );
    if (denied)
      throw new UserError(
        `Your Shopify app needs the ${SHOPIFY_TAG_SCOPE} permission.`,
      );
    if (r.status === 401) throw new UserError("Connect Shopify again.");
    if (!ok(r.status) || errors.length)
      throw new UserError(
        `Shopify said: ${text(errors[0]?.message).slice(0, 200) || `it answered ${r.status}`}`,
      );
    return obj(obj(r.body).data);
  };
  const found = await gql(
    "query($src: URL) { scriptTags(first: 5, src: $src) { nodes { id src } } }",
    { src },
  );
  const have = arr(obj(found.scriptTags).nodes)
    .map(obj)
    .find((n) => text(n.src) === src);
  if (have) return { id: text(have.id) };
  const d = await gql(
    "mutation($input: ScriptTagInput!) { scriptTagCreate(input: $input) { scriptTag { id } userErrors { field message } } }",
    { input: { src, displayScope: "ONLINE_STORE", cache: false } },
  );
  const res = obj(d.scriptTagCreate);
  const err = arr(res.userErrors).map(obj)[0];
  if (err)
    throw new UserError(`Shopify said: ${text(err.message).slice(0, 200)}`);
  return { id: text(obj(res.scriptTag).id) };
}

// WordPress: the Claritia plugin (integrations/wordpress/claritia-visitors), turned on with the site key ----------

export const WP_PLUGIN = "claritia-visitors";

export async function wordpressRun(
  f: Fetch,
  w: { site: string; username: string; password: string },
  o: { key: string },
): Promise<{ active: boolean }> {
  const auth = `Basic ${Buffer.from(`${w.username}:${w.password}`, "utf8").toString("base64")}`;
  const wp = (path: string, init: RequestInit = {}) =>
    call(
      f,
      `https://${w.site}/wp-json/wp/v2/${path}`,
      { ...init, headers: { authorization: auth } },
      "WordPress",
    );
  const cant = () =>
    new UserError(
      "This WordPress user can't add plugins. Connect WordPress with an administrator's Application Password.",
    );
  const installed = await wp(`plugins/${WP_PLUGIN}/${WP_PLUGIN}`);
  if (installed.status === 401 || installed.status === 403) throw cant();
  if (installed.status === 404) {
    const add = await wp("plugins", {
      method: "POST",
      body: JSON.stringify({ slug: WP_PLUGIN, status: "active" }),
    });
    if (add.status === 401 || add.status === 403) throw cant();
    if (text(obj(add.body).code) === "plugins_api_failed")
      throw new UserError(
        "The Claritia plugin isn't in the WordPress plugin directory yet. Send the tag to your developer instead.",
      );
    if (!ok(add.status) && text(obj(add.body).code) !== "folder_exists")
      throw refused("WordPress", add);
  }
  if (!ok(installed.status) || text(obj(installed.body).status) !== "active") {
    const on = await wp(`plugins/${WP_PLUGIN}/${WP_PLUGIN}`, {
      method: "POST",
      body: JSON.stringify({ status: "active" }),
    });
    if (!ok(on.status)) throw refused("WordPress", on);
  }
  const set = await wp("settings", {
    method: "POST",
    body: JSON.stringify({ claritia_site_key: o.key }),
  });
  if (!ok(set.status)) throw refused("WordPress", set);
  if (text(obj(set.body).claritia_site_key) !== o.key)
    throw new UserError(
      "WordPress didn't save the site key. Update the Claritia plugin and try again.",
    );
  return { active: true };
}
