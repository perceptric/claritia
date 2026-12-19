// The brand reader through the jobs queue (docs/brand-reader.md): a scan saves each step as it goes, the measured
// facts and saved photos, and the guides; a second read replays the guides from the step cache and leaves a guide a
// person edited alone; Start over lets the next read write it fresh; a writer that fails marks the voice step and
// keeps the scan; members edit guides, others can't; the runner's functions are closed to people.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import pg from "pg";
import type { SupabaseClient } from "@supabase/supabase-js";
import { uuid7 } from "./ids.ts";
import { DEFAULT_TOKENS } from "../../src/lib/forms/brand.ts";
import type { Scan } from "../../src/lib/brand/scan.ts";
import type { RawFacts } from "../../src/lib/brand/readFacts.ts";
import type { GuideWriter } from "../../src/lib/brand/guides.ts";
import type { Job } from "../../src/lib/jobs.ts";
import { pgRpc } from "../../worker-intel/rpc.ts";
import { handleBrandScan } from "../../worker/brandScan.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const POOL_SIZE = 4;
const pool = new pg.Pool({ connectionString: url, max: POOL_SIZE });
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows;
after(() => pool.end());
const sb = { rpc: pgRpc(pool) } as unknown as SupabaseClient;

const PAGE_AREA = 900;
const TEXT_LEN = 400;
const BUTTONS = 5;
const PHOTO_SIDE = 800;
const NO_USAGE = { input_tokens: 0, output_tokens: 0 };

async function setup() {
  const ws = uuid7();
  const user = uuid7();
  await q(`insert into workspaces (id, name) values ($1, 'brand')`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2)`, [user, `${user}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')`, [ws, user]);
  const kit = (await q(`select brand_scan_start($1, $2, 'https://www.acme.com/', null, null) as id`, [user, ws]))[0].id as string;
  const job = (await q(`select * from jobs where kind = 'brand_scan' and key = $1`, [kit]))[0] as Job;
  return { ws, user, kit, job: { ...job, attempts: 1 } as Job };
}

const raw: RawFacts = {
  colors: [
    { color: "rgb(255, 255, 255)", kind: "bg", weight: PAGE_AREA },
    { color: "rgb(17, 24, 39)", kind: "text", weight: TEXT_LEN },
    { color: "rgb(37, 99, 235)", kind: "button", weight: BUTTONS },
  ],
  themeColor: null,
  fonts: [{ family: "Inter, sans-serif", kind: "body", weight: TEXT_LEN }],
  parts: { button: { bg: "rgb(37, 99, 235)", color: "#fff", radius: "999px", padding: "12px 24px", shadow: null, weight: "600", size: "15px", family: "Inter", transform: null, border: null }, field: null, heading: null, body: null },
  logos: { svg: null, img: "https://acme.com/logo.png", darkImg: null, touch: null },
  photos: [{ src: "https://acme.com/hero.jpg", alt: "Team at work", width: PHOTO_SIDE, height: PHOTO_SIDE }],
  animations: [],
  next: [],
};
const scan = (async () => ({
  tokens: { ...DEFAULT_TOKENS, buttonBg: "#2563eb" },
  notes: [],
  logo: null,
  forms: [{ url: "https://acme.com/contact", fields: [{ label: "Work email", type: "email" }], button: "Talk to sales" }],
  pages: ["https://www.acme.com/"],
  brand: { palette: [], headings: [], shadow: null, social: [], address: null, copy: "" },
  read: { pages: [{ url: "https://www.acme.com/", raw }], shots: [{ url: "https://www.acme.com/", type: "image/jpeg", data: "AAAA" }], text: "Acme makes rockets." },
})) as unknown as () => Promise<Scan>;
const saveAsset = () => async (src: string) => ({ id: uuid7(), url: `https://cdn.test/${encodeURIComponent(src)}`, width: PHOTO_SIDE, height: PHOTO_SIDE });

function writer(design: string) {
  const w = { calls: 0, fn: (async () => {
    w.calls++;
    return { guides: { design, image: "Soft daylight photos of real teams.", voice: "Calm and direct." }, usage: NO_USAGE };
  }) as unknown as GuideWriter };
  return w;
}
const kitRow = async (kit: string) => (await q(`select read_steps, read_facts, read_photos, design_guide, image_guide, voice_line, guides_edited, scan_status from brand_kits where id = $1`, [kit]))[0];

test("a read saves its steps, facts, photos and guides", async () => {
  const { kit, job } = await setup();
  const w = writer("## Brand feel\nCalm.");
  await handleBrandScan(sb, job, { scan, guideWriter: w.fn, saveAsset });
  const k = await kitRow(kit);
  assert.equal(k.scan_status, "done");
  assert.deepEqual(Object.fromEntries(Object.entries(k.read_steps).map(([id, s]) => [id, (s as { state: string }).state])), { site: "done", colors: "done", parts: "done", assets: "done", voice: "done" });
  assert.equal(k.read_facts.colors[0].hex, "#2563eb");
  assert.equal(k.read_facts.savedLogo.light, "https://cdn.test/https%3A%2F%2Facme.com%2Flogo.png");
  assert.equal(k.read_photos[0].alt, "Team at work");
  assert.deepEqual([k.design_guide, k.voice_line], ["## Brand feel\nCalm.", "Calm and direct."]);
});

test("a second read replays the guides from the cache and keeps a person's edit; Start over writes it fresh", async () => {
  const { user, kit, job } = await setup();
  const w = writer("## Brand feel\nFirst.");
  await handleBrandScan(sb, job, { scan, guideWriter: w.fn, saveAsset });
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user]);
    await c.query(`select brand_guide_save($1, 'design', '## Brand feel\nMine.')`, [kit]);
    await c.query("commit");
  } finally {
    c.release();
  }
  await handleBrandScan(sb, job, { scan, guideWriter: w.fn, saveAsset });
  assert.equal(w.calls, 1, "the same site replays from the step cache");
  let k = await kitRow(kit);
  assert.equal(k.design_guide, "## Brand feel\nMine.");
  assert.deepEqual(k.guides_edited, ["design"]);

  await q(`select set_config('request.jwt.claim.sub', $1, false)`, [user]);
  await q(`select brand_read_reset($1, true)`, [kit]);
  await q(`select set_config('request.jwt.claim.sub', '', false)`);
  await handleBrandScan(sb, job, { scan, guideWriter: w.fn, saveAsset });
  k = await kitRow(kit);
  assert.equal(k.design_guide, "## Brand feel\nFirst.");
  assert.deepEqual(k.guides_edited, []);
});

test("a writer that fails marks the voice step and keeps the scan", async () => {
  const { kit, job } = await setup();
  const failing = (async () => ({ guides: null, usage: NO_USAGE })) as unknown as GuideWriter;
  await handleBrandScan(sb, job, { scan, guideWriter: failing, saveAsset });
  const k = await kitRow(kit);
  assert.equal(k.scan_status, "done");
  assert.equal(k.read_steps.voice.state, "failed");
  assert.equal(k.read_steps.assets.state, "done");
  assert.equal(k.design_guide, null);
});

test("only members edit guides, and the runner's functions are closed to people", async () => {
  const { kit } = await setup();
  const stranger = uuid7();
  await q(`insert into auth.users (id, email) values ($1, $2)`, [stranger, `${stranger}@t.io`]);
  await q(`select set_config('request.jwt.claim.sub', $1, false)`, [stranger]);
  // The refusal a stranger gets. Matches "Brand not found"; rejects "Brand kit not found".
  // https://regex101.com/?regex=Brand%20not%20found&testString=Brand%20not%20found
  const NOT_FOUND = /Brand not found/;
  await assert.rejects(q(`select brand_guide_save($1, 'design', 'x')`, [kit]), NOT_FOUND);
  await q(`select set_config('request.jwt.claim.sub', '', false)`);
  const closed = await q(`select has_function_privilege('authenticated', 'public.brand_read_guides(uuid, text, text, text)', 'execute') as ok`);
  assert.equal(closed[0].ok, false);
});
