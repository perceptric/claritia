// A form's page or styles that carry a script (a teammate's, an AI's or a template's) never run it in Form Studio, in
// the editor, in Preview or in the form check, which draws the page a second time. In a real browser.
//   CHROMIUM_PATH=… node scripts/studio-safety-check.ts

import { createServer } from "node:http";
import { build } from "esbuild";
import pw from "playwright-core";

const root = new URL("..", import.meta.url).pathname;
const hit = (n: string) => `<img src=x onerror="window.hits=(window.hits||[]).concat('${n}')">`;
const form = (extra: string) => `<form class="page"><h1 class="heading">Hello</h1><label for="email">Email</label><input id="email" name="email" type="email" required>${extra}<button type="submit">Send</button><div data-cl-thanks><h2>Thanks</h2></div></form>`;
/** Each reads as harmless the first time it's parsed, or hides a closing tag from a check that runs once. */
const CHATS: Record<string, { html: string; css: string; langs?: Record<string, string> }> = {
  css: { html: form(""), css: `.a{}</sty</style>le></style>${hit("css")}` },
  math: { html: `${form("")}<form><math><mtext></form><form><mglyph><style></math>${hit("math")}</style></mglyph></form>`, css: "" },
  svg: { html: form(`<svg><style>${hit("svg")}</style></svg><noembed>${hit("noembed")}</noembed>`), css: "" },
  handler: { html: form(hit("handler")), css: "" },
  lang: { html: form(""), css: "", langs: { es: `<form><math><mtext></form><form><mglyph><style></math>${hit("lang")}</style></mglyph></form>` } },
};
const LINK = { html: form('<a id="bad" href="java\nscript:alert(1)">Go</a><a id="good" href="https://example.com/">Fine</a>'), css: "" };

const bundle = await build({ entryPoints: [`${root}scripts/studio/entry.ts`], bundle: true, write: false, format: "esm", logLevel: "error" });
const js = bundle.outputFiles[0]!.contents;
const server = createServer((req, res) =>
  req.url?.startsWith("/app.js")
    ? void res.writeHead(200, { "content-type": "text/javascript" }).end(js)
    : void res.writeHead(200, { "content-type": "text/html" }).end('<!doctype html><meta charset="utf-8"><style>html,body{height:100%;margin:0}#studio{height:100%;display:flex;flex-direction:column}</style><div id="studio"></div><script type="module" src="/app.js"></script>'),
);
await new Promise<void>((r) => server.listen(0, r));
const failures: string[] = [];
const check = (ok: boolean, what: string) => {
  if (!ok) failures.push(what);
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
};
const browser = await pw.chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  const open = async (body: object) => {
    const p = await browser.newPage({ viewport: { width: 1360, height: 860 } });
    await p.goto(`http://localhost:${(server.address() as { port: number }).port}/`);
    await p.waitForFunction(() => !!(window as unknown as { openStudio?: unknown }).openStudio);
    const id = "99999999-9999-4999-8999-999999999999";
    await p.evaluate(({ id, body }) => {
      const w = window as unknown as { saved: Record<string, unknown>; openStudio: (start: object) => void };
      w.saved[id] = { id, name: "Test", brandId: null, formId: null, state: "draft", at: Date.now(), body: { messages: [], after: { kind: "thanks" }, ids: {}, langs: {}, ...body } };
      w.openStudio({ chatId: id });
    }, { id, body });
    await p.waitForFunction(() => !!document.querySelector("#studio")!.shadowRoot!.querySelector("#host")!.shadowRoot!.querySelector("h1"));
    return p;
  };
  await Promise.all(
    Object.entries(CHATS).map(async ([name, body]) => {
      const p = await open(body);
      // The form check runs on its own a moment after the form opens.
      await p.waitForTimeout(3000);
      await p.evaluate(() => (document.querySelector("#hdrPreview") as HTMLButtonElement).click());
      await p.waitForTimeout(700);
      if (name === "lang") {
        await p.evaluate(() => (document.querySelector("#studio")!.shadowRoot!.querySelector("#langBtn") as HTMLButtonElement).click());
        await p.evaluate(() => ([...document.querySelector("#studio")!.shadowRoot!.querySelectorAll(".mi")].find((b) => /Spanish|Español/.test(b.textContent ?? "")) as HTMLButtonElement).click());
        await p.waitForTimeout(500);
      }
      const hits = await p.evaluate(() => (window as unknown as { hits?: string[] }).hits ?? []);
      check(hits.length === 0, `${name}: no script ran (${hits.length})`);
    }),
  );
  const p = await open(LINK);
  const hrefs = await p.evaluate(() => {
    const r = document.querySelector("#studio")!.shadowRoot!.querySelector("#host")!.shadowRoot!;
    return ["#bad", "#good"].map((s) => r.querySelector(s)!.getAttribute("href"));
  });
  check(hrefs[0] === null && hrefs[1] === "https://example.com/", `a script link split over two lines loses its address, an https one keeps it (${JSON.stringify(hrefs)})`);
} finally {
  await browser.close();
  server.close();
}
console.log(failures.length ? `\n${failures.length} failed` : "\nall passed");
process.exit(failures.length ? 1 : 0);
