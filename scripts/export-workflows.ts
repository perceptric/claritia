// Writes the complete workflows for the website (claritia-site), which turns them into /workflow-templates: the words,
// the days and the forms in tools/workflows.json, and each email as it arrives in assets/workflow-templates.
//   node --conditions=react-server scripts/export-workflows.ts ../claritia-site
// The first email also comes in four other styles, for the style picker on its page: tools/.styles there, which only
// tools/email-pictures.js reads.
// Every blank is filled with the workflow's own example, and the sender is a made-up company.
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { compileEmail } from "../src/lib/design/email/compile.ts";
import { emailTokens } from "../src/lib/design/email/look.ts";
import { designFonts, fontUrl, tokenFonts } from "../src/lib/design/fonts.ts";
import { readSystem } from "../src/lib/design/model.ts";
import { themeById } from "../src/lib/forms/gallery/themes.ts";
import { fillBlanks } from "../src/lib/workflows/blanks.ts";
import { addressOf, asksProduct, lastDay, moments, RECIPES, startsOf, type Recipe, type RecipeStep } from "../src/lib/workflows/recipes/index.ts";
import { recipeBody } from "../src/lib/workflows/recipes/make.ts";
import { emailSteps, withFooter } from "../src/lib/workflows/stepEmails.ts";

const site = process.argv[2];
if (!site) throw new Error("Say where the website is: node --conditions=react-server scripts/export-workflows.ts ../claritia-site");
const dir = `${site}/assets/workflow-templates`;
mkdirSync(dir, { recursive: true });
const looks = `${site}/tools/.styles`;
rmSync(looks, { recursive: true, force: true });
mkdirSync(looks, { recursive: true });

/** Styles to show beside a workflow's own: four that look nothing like each other, or like it. */
const OTHERS = ["ultraviolet", "meadow", "ember", "corporate", "citron", "orchid", "cobalt"];
const NEAR: Record<string, string[]> = {
  ultraviolet: ["prism", "orbit", "dusk", "orchid", "glacier"],
  meadow: ["terrace", "lagoon", "canopy", "vault", "sprint"],
  ember: ["saffron", "fieldnotes", "sundown"],
  corporate: ["advisory", "slate", "cobalt", "meridian"],
  citron: ["fieldnotes"],
  orchid: ["ultraviolet", "prism", "orbit", "dusk"],
  cobalt: ["corporate", "dusk", "prism", "orbit", "meridian"],
};
const othersOf = (own: string) => {
  const out: string[] = [];
  for (const id of OTHERS) if (out.length < 4 && id !== own && !NEAR[id]!.includes(own) && !out.some((o) => NEAR[id]!.includes(o) || NEAR[o]!.includes(id))) out.push(id);
  return out;
};
/** What its alert says: the plain one, when a larger or late one has its own words. */
const alertsIn = (steps: RecipeStep[]): string[] =>
  steps.flatMap((s) => ("alert" in s ? [s.alert] : "when" in s ? [...alertsIn(s.no), ...alertsIn(s.yes)] : "clicked" in s ? [...alertsIn(s.clicked), ...alertsIn(s.quiet)] : "sent" in s ? [...alertsIn(s.sent), ...alertsIn(s.late)] : []));

const SENDER: Record<string, string> = { "Software companies": "Acme Software", Agencies: "Acme Studio", "Consulting firms": "Acme Advisory", "IT and security providers": "Acme IT", Manufacturers: "Acme Industrial", "Recruiting firms": "Acme Talent" };
const senderOf = (r: Recipe) => SENDER[r.who] ?? "Acme";
const ADDRESS = "100 Example Street, Springfield";
/** Merge tags as a reader sees them. */
const read = (html: string) => html.replace(/\{\{\s*([a-z_.]+)\s*(?:\|([^}]*))?\}\}/g, (_m, k: string, f?: string) => (k === "first_name" ? "Maya" : k === "company_address" ? ADDRESS : k === "unsubscribe_url" ? "#" : (f ?? "")));

// The same data the form gallery is built from, for the forms these start with or link to.
const all = JSON.parse(execFileSync(process.execPath, ["scripts/export-templates.ts"], { maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] }).toString()) as { templates: { id: string }[] };
const forms = new Map(all.templates.map((t) => [t.id, t]));

const tokens = emailTokens(null);
const system = readSystem({}, tokens);
let mails = 0;
const workflows = RECIPES.map((r) => {
  const madeIn = (look: string) => {
    const body = fillBlanks(recipeBody(r, { start: { kind: "event", name: "x" }, style: look, calendar: "https://cal.com/", form: "https://app.tryclaritia.com/", product: "https://app.tryclaritia.com/", lead: "x" }), r.blanks);
    return new Map(emailSteps(body).map((s) => [s.email.subject, s.email]));
  };
  const htmlOf = (m: ReturnType<typeof madeIn> extends Map<string, infer E> ? E : never) =>
    read(compileEmail(system, withFooter(m.doc!), { tokens, brandName: senderOf(r), fontUrl: fontUrl([...designFonts(system, m.doc!.styles ?? null), ...tokenFonts(tokens)]) }).html);
  const made = madeIn(r.style);
  const emails = r.emails.map((e, i) => {
    // Each email once, by its subject: two paths can end on the same one.
    const m = [...made.values()].find((x) => x.subject === e.subject) ?? [...made.values()][i]!;
    writeFileSync(`${dir}/${r.key}-${i + 1}.html`, htmlOf(m));
    mails++;
    return { subject: read(m.subject), preheader: read(m.preheader), to: e.to ?? "calendar" };
  });
  const picked = (id: string) => (({ name, accent, soft }) => ({ id, name, accent, soft }))(themeById(id));
  const others = othersOf(r.style);
  for (const id of others) writeFileSync(`${looks}/${r.key}-${id}.html`, htmlOf(madeIn(id).get(r.emails[0]!.subject)!));
  const id = r.form ?? r.linked;
  const at = new Map(r.emails.map((e, i) => [e.subject, i]));
  return {
    key: r.key,
    name: r.name,
    who: r.who,
    line: r.line,
    clients: !!r.clients,
    product: asksProduct(r),
    address: asksProduct(r) ? addressOf(r).name : null,
    starts: startsOf(r),
    stops: r.stops,
    style: picked(r.style),
    others: others.map(picked),
    alert: alertsIn(r.steps)[0]!,
    sender: senderOf(r),
    form: id ? { ...forms.get(id)!, trigger: !!r.form } : null,
    days: lastDay(r.steps),
    moments: moments(r).map((m) => ({ ...m, ...(m.kind === "mail" ? { email: at.get(m.label)! } : {}) })),
    emails,
  };
});
writeFileSync(`${site}/tools/workflows.json`, `${JSON.stringify({ workflows }, null, 1)}\n`);
console.log(`wrote ${workflows.length} workflows and ${mails} emails`);
