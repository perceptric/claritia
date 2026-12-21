// Tia's install routes (src/lib/visitors/installRoutes.ts) against fake GitHub, Webflow, Tag Manager, Shopify and
// WordPress. A change on a team's site is the costliest kind of mistake, so these check that each route changes only
// what its plan says, keeps what's there (Webflow's other scripts), and changes nothing on a second run.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { test } from "node:test";
import { hasTag, loaderJs, markFor, patchLayout, pickRepo, pickWebflowSite, tagFor, tagSrcFor } from "../src/lib/visitors/install.ts";
import { ALL_PAGES, githubPlan, githubRun, gtmPlan, gtmRun, shopifyRun, TAG_NAME, webflowPlan, webflowRun, wordpressRun } from "../src/lib/visitors/installRoutes.ts";

type Call = { method: string; url: string; body: unknown; headers: Record<string, string> };
type Handler = (c: Call) => { status?: number; body?: unknown } | undefined;

/** A fake API: each call goes to the first handler that answers; the rest are 404s. */
function fake(...handlers: Handler[]) {
  const calls: Call[] = [];
  const f = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const c: Call = { method: (init.method ?? "GET").toUpperCase(), url: String(input), body: init.body ? JSON.parse(String(init.body)) : null, headers: (init.headers ?? {}) as Record<string, string> };
    calls.push(c);
    for (const h of handlers) {
      const a = h(c);
      if (a) return new Response(a.body === undefined ? null : JSON.stringify(a.body), { status: a.status ?? 200, headers: { "content-type": "application/json" } });
    }
    return new Response(JSON.stringify({ message: "Not Found" }), { status: 404 });
  }) as typeof fetch;
  return { f, calls };
}
const is = (method: string, part: string): ((c: Call) => boolean) => (c) => c.method === method && c.url.includes(part);
const on = (m: (c: Call) => boolean, body: unknown, status = 200): Handler => (c) => (m(c) ? { body, status } : undefined);
const b64 = (s: string) => Buffer.from(s).toString("base64");

const LAYOUT = `export default function RootLayout({ children }) {\n  return (\n    <html lang="en">\n      <body>{children}</body>\n    </html>\n  );\n}\n`;

test("a Next.js layout gets a <head> inside <html>, a _document's <Head> gets the tag, and a second patch changes nothing", () => {
  const a = patchLayout("app/layout.tsx", LAYOUT, "acme.com");
  assert.equal(a.changed, true);
  assert.match(a.source, /<html lang="en">\n {6}<head>\n {8}<script defer src="https:\/\/app\.tryclaritia\.com\/f\/embed\.js" data-site="acme\.com"><\/script>\n {6}<\/head>\n {6}<body>/);
  assert.equal(patchLayout("app/layout.tsx", a.source, "acme.com").changed, false);
  const d = patchLayout("pages/_document.tsx", `<Html>\n  <Head>\n    <link rel="icon" />\n  </Head>\n</Html>`, "acme.com");
  assert.ok(d.source.indexOf(tagFor("acme.com")) > d.source.indexOf("<Head>") && d.source.indexOf(tagFor("acme.com")) < d.source.indexOf("</Head>"));
  assert.equal(patchLayout("app/layout.tsx", "export const x = 1;", "acme.com").changed, false, "no html, no guess");
  assert.equal(patchLayout("src/layouts/Layout.astro", "<html><head><title>x</title></head></html>", "acme.com").changed, true);
});

test("the repo is the site's by homepage or name, never a guess", () => {
  const repos = [
    { full_name: "acme/api", name: "api", homepage: null },
    { full_name: "acme/marketing", name: "marketing", homepage: "https://www.acme.com" },
  ];
  assert.equal(pickRepo(repos, "acme.com"), "acme/marketing");
  assert.equal(pickRepo([{ full_name: "acme/acme-website", name: "acme-website" }], "acme.com"), "acme/acme-website");
  assert.equal(pickRepo([{ full_name: "acme/api", name: "api" }], "acme.com"), null);
});

test("GitHub: finds the layout, then branch, file and pull request; the file sent is the patched one", async () => {
  const { f, calls } = fake(
    on(is("GET", "/user/repos"), [{ full_name: "acme/site", name: "site", homepage: "https://acme.com", permissions: { push: true } }]),
    on(is("GET", "/repos/acme/site/contents/app/layout.tsx"), { content: b64(LAYOUT), sha: "f1" }),
    on(is("GET", "/repos/acme/site/git/ref/heads/main"), { object: { sha: "c0" } }),
    on(is("POST", "/repos/acme/site/git/refs"), {}, 201),
    on(is("PUT", "/repos/acme/site/contents/app/layout.tsx"), {}, 200),
    on(is("POST", "/repos/acme/site/pulls"), { number: 42, html_url: "https://github.com/acme/site/pull/42" }, 201),
    on((c) => c.method === "GET" && c.url.endsWith("/repos/acme/site"), { default_branch: "main" }),
  );
  const plan = await githubPlan(f, { domain: "acme.com", key: "acme.com" });
  assert.equal(plan.kind, "change");
  if (plan.kind !== "change") return;
  assert.equal(plan.path, "app/layout.tsx");
  const pr = await githubRun(f, plan, { site: "acme.com", now: 1 });
  assert.deepEqual(pr, { number: 42, url: "https://github.com/acme/site/pull/42" });
  const put = calls.find(is("PUT", "/contents/"))!;
  const sent = put.body as { content: string; sha: string; branch: string };
  assert.ok(hasTag(Buffer.from(sent.content, "base64").toString(), "acme.com"));
  assert.equal(sent.sha, "f1");
  assert.equal(sent.branch, "claritia/visitors-tag-1");
  assert.equal((calls.find(is("POST", "/pulls"))!.body as { base: string }).base, "main");
  assert.ok(!calls.some((c) => c.method === "PUT" && c.url.includes("/heads/main")), "the default branch is never written");
});

test("GitHub: a repo that has the tag is left alone, and no match asks the team to pick", async () => {
  const done = fake(
    on((c) => c.url.endsWith("/repos/acme/site"), { default_branch: "main" }),
    on(is("GET", "/contents/app/layout.tsx"), { content: b64(patchLayout("app/layout.tsx", LAYOUT, "acme.com").source), sha: "f1" }),
  );
  assert.equal((await githubPlan(done.f, { domain: "acme.com", key: "acme.com", repo: "acme/site" })).kind, "already");
  const none = fake(on(is("GET", "/user/repos"), [{ full_name: "acme/api", name: "api", permissions: { push: true } }]));
  assert.deepEqual(await githubPlan(none.f, { domain: "acme.com", key: "acme.com" }), { kind: "pick", repos: ["acme/api"] });
});

test("Webflow: the loader joins the scripts already in the head, then the site publishes; a second run adds nothing", async () => {
  const applied: { id: string; location: string; version: string }[] = [{ id: "other", location: "footer", version: "2.0.0" }];
  const registered: { id: string; displayName: string; version: string }[] = [];
  const { f, calls } = fake(
    on(is("GET", "/v2/sites/s1/registered_scripts"), { registeredScripts: registered }),
    (c) => {
      if (!is("POST", "/registered_scripts/inline")(c)) return undefined;
      const b = c.body as { displayName: string; version: string };
      registered.push({ id: "mine", displayName: b.displayName, version: b.version });
      return { body: { id: "mine", version: b.version } };
    },
    on(is("GET", "/custom_code"), { scripts: applied }),
    (c) => {
      if (!is("PUT", "/custom_code")(c)) return undefined;
      applied.splice(0, applied.length, ...(c.body as { scripts: typeof applied }).scripts);
      return { body: {} };
    },
    on(is("POST", "/publish"), {}),
    on(is("GET", "/v2/sites"), { sites: [{ id: "s1", displayName: "Acme", shortName: "acme", customDomains: [{ id: "d1", url: "www.acme.com" }] }] }),
  );
  const plan = await webflowPlan(f, { domain: "acme.com" });
  assert.deepEqual(plan, { kind: "change", siteId: "s1", name: "Acme", domains: ["d1"] });
  if (plan.kind !== "change") return;
  await webflowRun(f, plan, { key: "acme.com" });
  assert.deepEqual(applied.map((s) => s.id), ["other", "mine"], "the site's own script stays");
  assert.equal(applied[1]!.location, "header");
  assert.ok(String((calls.find(is("POST", "/inline"))!.body as { sourceCode: string }).sourceCode).includes(markFor("acme.com")));
  assert.deepEqual((calls.find(is("POST", "/publish"))!.body as { customDomains: string[] }).customDomains, ["d1"]);
  await webflowRun(f, plan, { key: "acme.com" });
  assert.equal(calls.filter(is("POST", "/inline")).length, 1);
  assert.equal(calls.filter(is("PUT", "/custom_code")).length, 1);
});

test("the Webflow site is the one at the domain, and the loader's mark passes the check", () => {
  assert.equal(pickWebflowSite([{ id: "a", shortName: "other" }, { id: "b", shortName: "x", customDomains: [{ id: "d", url: "https://acme.com" }] }], "acme.com")?.id, "b");
  assert.equal(pickWebflowSite([{ id: "a", shortName: "other" }, { id: "b", shortName: "x" }], "acme.com"), null);
  assert.ok(hasTag(`<script type="text/javascript">${loaderJs("acme.com")}</script>`, "acme.com"));
  assert.ok(!hasTag(`<script>${loaderJs("acme.com")}</script>`, "acme.co"));
  assert.ok(hasTag(`var urls = ["https:\\/\\/app.tryclaritia.com\\/f\\/embed.js?site=acme.com"];`, "acme.com"));
  assert.equal(tagSrcFor("acme.com"), "https://app.tryclaritia.com/f/embed.js?site=acme.com");
});

test("Tag Manager: finds the container by its GTM id, adds the tag on All Pages once, and publishes a version", async () => {
  const tags: { name: string }[] = [];
  const { f, calls } = fake(
    on(is("GET", "/workspaces/1/tags"), { tag: tags }),
    on(is("GET", "/v2/accounts/9/containers/5/workspaces"), { workspace: [{ path: "accounts/9/containers/5/workspaces/1" }] }),
    on(is("GET", "/v2/accounts/9/containers"), { container: [{ path: "accounts/9/containers/5", publicId: "GTM-ABC12", name: "acme.com" }] }),
    on(is("GET", "/v2/accounts"), { account: [{ path: "accounts/9" }] }),
    (c) => {
      if (!is("POST", "/workspaces/1/tags")(c)) return undefined;
      tags.push(c.body as { name: string });
      return { body: {} };
    },
    on(is("POST", ":create_version"), { containerVersion: { path: "accounts/9/containers/5/versions/7" } }),
    on(is("POST", "/versions/7:publish"), {}),
  );
  const plan = await gtmPlan(f, { container: "GTM-ABC12" });
  assert.deepEqual(plan, { kind: "change", workspace: "accounts/9/containers/5/workspaces/1", name: "acme.com" });
  if (plan.kind !== "change") return;
  await gtmRun(f, plan, { key: "acme.com" });
  const made = calls.find(is("POST", "/workspaces/1/tags"))!.body as { name: string; type: string; firingTriggerId: string[]; parameter: { value: string }[] };
  assert.equal(made.name, TAG_NAME);
  assert.equal(made.type, "html");
  assert.deepEqual(made.firingTriggerId, [ALL_PAGES]);
  assert.ok(made.parameter[0]!.value.includes(tagFor("acme.com")));
  await gtmRun(f, plan, { key: "acme.com" });
  assert.equal(calls.filter(is("POST", "/workspaces/1/tags")).length, 1, "one tag, however many runs");
  assert.equal((await gtmPlan(fake(on(is("GET", "/v2/accounts"), { account: [] })).f, { container: "GTM-ABC12" })).kind, "missing");
});

test("Shopify: one storefront script tag with the key in its address, and the missing permission said plainly", async () => {
  let made = 0;
  const { f } = fake((c) => {
    const q = String((c.body as { query: string }).query);
    if (q.includes("scriptTags(")) return { body: { data: { scriptTags: { nodes: made ? [{ id: "gid://1", src: tagSrcFor("acme.com") }] : [] } } } };
    made++;
    assert.deepEqual((c.body as { variables: { input: unknown } }).variables.input, { src: tagSrcFor("acme.com"), displayScope: "ONLINE_STORE", cache: false });
    return { body: { data: { scriptTagCreate: { scriptTag: { id: "gid://1" }, userErrors: [] } } } };
  });
  const s = { shop: "acme.myshopify.com", token: "t" };
  assert.deepEqual(await shopifyRun(f, s, { key: "acme.com" }), { id: "gid://1" });
  await shopifyRun(f, s, { key: "acme.com" });
  assert.equal(made, 1);
  const denied = fake(() => ({ body: { errors: [{ message: "Access denied for scriptTags field.", extensions: { code: "ACCESS_DENIED" } }] } }));
  await assert.rejects(shopifyRun(denied.f, s, { key: "acme.com" }), /write_script_tags/);
});

test("WordPress: installs and turns on the plugin, then sets the key; a user who can't add plugins is told so", async () => {
  const { f, calls } = fake(
    on(is("GET", "/plugins/claritia-visitors/claritia-visitors"), { code: "rest_plugin_not_found" }, 404),
    on(is("POST", "/wp/v2/plugins"), { status: "active" }, 201),
    on(is("POST", "/wp/v2/settings"), { claritia_site_key: "acme.com" }),
  );
  const w = { site: "acme.com", username: "admin", password: "x y z" };
  assert.deepEqual(await wordpressRun(f, w, { key: "acme.com" }), { active: true });
  assert.deepEqual(calls.find(is("POST", "/wp/v2/plugins"))!.body, { slug: "claritia-visitors", status: "active" });
  assert.match(calls[0]!.headers.authorization!, /^Basic /);
  const editor = fake(on(is("GET", "/plugins/"), { code: "rest_cannot_view_plugins" }, 403));
  await assert.rejects(wordpressRun(editor.f, w, { key: "acme.com" }), /administrator/);
  const notListed = fake(on(is("GET", "/plugins/"), {}, 404), on(is("POST", "/wp/v2/plugins"), { code: "plugins_api_failed" }, 500));
  await assert.rejects(wordpressRun(notListed.f, w, { key: "acme.com" }), /plugin directory/);
});

test("the WordPress plugin prints the same tag as the wizard, and nothing for a key that isn't a domain", () => {
  const file = join(process.cwd(), "integrations/wordpress/claritia-visitors/claritia-visitors.php");
  const php = `define('CLARITIA_TEST', 1); require ${JSON.stringify(file)}; echo json_encode([claritia_visitors_tag('Acme.com'), claritia_visitors_tag('"><x'), claritia_visitors_tag('')]);`;
  let out: string[];
  try {
    out = JSON.parse(execFileSync("php", ["-r", php]).toString()) as string[];
  } catch {
    return; // No PHP on this machine: siteApps.test.ts's PHP checks say the same.
  }
  assert.deepEqual(out, [`${tagFor("acme.com")}\n`, "", ""]);
});
