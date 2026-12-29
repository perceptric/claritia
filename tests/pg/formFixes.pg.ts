// The fixes of 263 on a real database: a form's response limit, repeats, an older version's access, files that stay
// with their answer or with a saved draft, payments that couldn't be opened, and the cap on API keys.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import pg from "pg";
import { startFormCheckout } from "../../src/lib/forms/pay.ts";
import { checkForm, emptyForm, type Field, type Form } from "../../src/lib/forms/schema.ts";
import { acceptFill, type PublicForm } from "../../src/lib/forms/submit.ts";
import type { Rpc } from "../../src/lib/jobs.ts";
import { pgRpc } from "../../worker-intel/rpc.ts";
import { uuid7 } from "./ids.ts";

const url = process.env.PG_URL;
if (!url) throw new Error("PG_URL is not set");
const pool = new pg.Pool({ connectionString: url, max: 8 });
after(() => pool.end());
const q = async <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows as T[];
const rpc = pgRpc(pool) as Rpc;

const EMAIL: Field = { id: "e", key: "email", type: "email", label: "Email", required: true };
const CV: Field = { id: "cv", key: "q.cv", type: "file", label: "CV", required: false, file: { maxMb: 5, kinds: ["pdf"] } };
const PAY: Field = { id: "pay", key: "c.pay", type: "payment", label: "Fee", required: false, pay: { amount: 50, currency: "USD" } };

async function workspace() {
  const [ws, user] = [uuid7(), uuid7()];
  await q(`insert into workspaces (id, name) values ($1, 'Fixes')`, [ws]);
  await q(`insert into workspace_billing (workspace_id, plan) values ($1, 'scale') on conflict (workspace_id) do update set plan = 'scale'`, [ws]);
  await q(`insert into auth.users (id, email) values ($1, $2)`, [user, `${user}@t.io`]);
  await q(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')`, [ws, user]);
  return { ws, user };
}
type W = Awaited<ReturnType<typeof workspace>>;
async function publish(w: W, id: string, more: Partial<Form>, fields: Field[] = [EMAIL]): Promise<PublicForm> {
  const r = checkForm({ ...emptyForm(), steps: [{ id: "s1", fields }], ...more });
  if ("errors" in r) throw new Error(r.errors.join(" "));
  const [v] = await q<{ v: number }>(`select form_publish($1, $2, $3) v`, [id, w.user, r.form]);
  return { id, workspace_id: w.ws, version: v!.v, status: "live", body: r.form, logo_url: null };
}
const form = async (w: W) => (await q<{ id: string }>(`insert into forms (workspace_id, name, draft) values ($1, 'Demo', '{}') returning id`, [w.ws]))[0]!.id;
const fill = (f: PublicForm, email = "ana@acme.com", answers: Record<string, unknown> = {}) => ({ v: 1, version: f.version, key: uuid7(), answers: { e: email, ...answers }, ms: 9000 });
const send = (f: PublicForm, raw: ReturnType<typeof fill>, o: Parameters<typeof acceptFill>[4] = {}, r = rpc) => acceptFill(r, f, raw, { custom: [] }, o);
const saved = async (id: string) => (await q<{ n: number }>(`select count(*)::int n from submissions where form_id = $1 and not spam`, [id]))[0]!.n;

test("a response limit holds, for sends at the same moment too, and the last one in can be sent again", async () => {
  const w = await workspace();
  const f = await publish(w, await form(w), { access: { limit: 2, message: "All places are taken." } });
  const raws = Array.from({ length: 6 }, (_, i) => fill(f, `a${i}@acme.com`));
  const got = await Promise.all(raws.map((r) => send(f, r)));
  assert.deepEqual(got.map((r) => r.status).sort(), [200, 200, 410, 410, 410, 410]);
  assert.equal(got.find((r) => r.status === 410)!.body.error, "All places are taken.");
  assert.equal(await saved(f.id), 2);
  assert.equal((await rpc("form_fills_taken", { p_form: f.id })).data, 2);
  const i = got.findIndex((r) => r.status === 200);
  assert.deepEqual([(await send(f, raws[i]!)).status, await saved(f.id)], [200, 2], "its own retry isn't told the form is closed");
  const may = await q(`select has_function_privilege('service_role', 'form_fills_taken(uuid)', 'execute') s, has_function_privilege('authenticated', 'form_fills_taken(uuid)', 'execute') a`);
  assert.deepEqual(may[0], { s: true, a: false });
});

test("a form that closed takes no send from an older version of itself", async () => {
  const w = await workspace();
  const id = await form(w);
  const old = await publish(w, id, {});
  const live = await publish(w, id, { access: { closes: "2020-01-01T00:00:00Z" } });
  assert.equal((await send(live, fill(old))).status, 410);
  const full = await publish(w, id, { access: { limit: 1 } });
  assert.equal((await send(full, fill(old))).status, 200, "an older version of an open form still sends");
  assert.equal((await send(full, fill(old, "bo@acme.com"))).status, 410, "and counts toward the limit it has now");
  assert.equal(await saved(id), 1);
});

test("a saved answer sent again past the hourly limit, or with a used bot check, isn't spam", async () => {
  const w = await workspace();
  const f = await publish(w, await form(w), { spam: { ...emptyForm().spam, perHour: 1 } });
  const raw = fill(f);
  const args = (spam: string | null) => ({ p_form: f.id, p_version: f.version, p_idem: raw.key, p_values: {}, p_hidden: {}, p_contact: null, p_consent: {}, p_country: null, p_spam: spam, p_test: false });
  const first = (await rpc("form_submit_all", args(null))).data as { id: string };
  for (const spam of [null, "turnstile"]) {
    const again = (await rpc("form_submit_all", args(spam))).data as Record<string, unknown>;
    assert.deepEqual([again.id, again.repeat, again.spam], [first.id, true, null]);
  }
  const next = (await rpc("form_submit_all", { ...args(null), p_idem: uuid7() })).data as { spam: string };
  assert.equal(next.spam, "rate", "a new one past the limit still is");
});

const upload = async (f: PublicForm, hours = 0) => {
  const id = (await rpc("form_upload_add", { p_form: f.id, p_field: "cv", p_path: `${f.workspace_id}/${uuid7()}`, p_name: "cv.pdf", p_kind: "application/pdf", p_bytes: 10 })).data as string;
  if (hours) await q(`update form_uploads set created_at = now() - make_interval(hours => $2) where id = $1`, [id, hours]);
  return { id, token: `up_${id}:cv.pdf`, path: (await q<{ path: string }>(`select path from form_uploads where id = $1`, [id]))[0]!.path };
};
const of = async (id: string) => (await q<{ submission_id: string | null }>(`select submission_id from form_uploads where id = $1`, [id]))[0];
const stale = async () => (await rpc("form_uploads_stale", {})).data as string[];

test("a file is linked as its answer is saved", async () => {
  const w = await workspace();
  const [f, other] = [await publish(w, await form(w), {}, [EMAIL, CV]), await publish(w, await form(w), {}, [EMAIL, CV])];
  const [mine, theirs] = [await upload(f), await upload(other)];
  // No second call to lose: linking it on its own fails.
  const flaky: Rpc = async (fn, a) => (fn === "form_uploads_attach" ? { data: null, error: { message: "timeout", code: "57014" } } : rpc(fn, a));
  const r = await send(f, fill(f, undefined, { cv: mine.token }), {}, flaky);
  assert.equal((await of(mine.id))!.submission_id, r.body.id);
  await send(f, fill(f, "bo@acme.com", { cv: theirs.token }));
  assert.equal((await of(theirs.id))!.submission_id, null, "another form's file is never taken");
});

test("a saved draft keeps its files while its link works, and a deleted form's files are cleared from storage", async () => {
  const w = await workspace();
  const f = await publish(w, await form(w), {}, [EMAIL, CV]);
  const [kept, loose, sent] = [await upload(f, 48), await upload(f, 48), await upload(f, 48)];
  const token = uuid7().replaceAll("-", "");
  await rpc("form_draft_save", { p_form: f.id, p_token: token, p_email: "ana@acme.com", p_answers: { e: "ana@acme.com", cv: kept.token }, p_step: 0, p_page: null });
  const r = await send(f, fill(f, undefined, { cv: sent.token }));
  await stale();
  assert.ok(await of(kept.id));
  assert.equal(await of(loose.id), undefined);
  assert.equal((await of(sent.id))!.submission_id, r.body.id);
  await q(`update form_drafts set expires_at = now() - interval '1 minute' where token = $1`, [token]);
  await stale();
  assert.equal(await of(kept.id), undefined, "gone once the link is");
  await q(`delete from forms where id = $1`, [f.id]);
  // Another test's clean-up may take the path first: either way it's handed out once and no longer waits.
  const gone = await stale();
  assert.ok(gone.includes(sent.path) || !(await q(`select 1 from form_files_gone where path = $1`, [sent.path])).length);
});

test("the clean-up links a file a saved answer names, and never deletes it", async () => {
  const w = await workspace();
  const f = await publish(w, await form(w), {}, [EMAIL, CV]);
  const held = await upload(f, 48);
  // Held as spam: the send doesn't link its file.
  const r = await send(f, fill(f, undefined, { cv: held.token }), { turnstileFailed: true });
  assert.equal((await of(held.id))!.submission_id, null);
  await stale();
  assert.equal((await of(held.id))!.submission_id, r.body.id);
});

test("a payment that can't be opened is said, kept on the answer, and tells the owner once a day", async () => {
  const w = await workspace();
  const f = await publish(w, await form(w), {}, [EMAIL, PAY]);
  const pay: NonNullable<NonNullable<Parameters<typeof acceptFill>[4]>["pay"]> = (p) => startFormCheckout(rpc, null, { form: f.body, formId: f.id, formName: "Demo", workspaceId: w.ws, submissionId: p.submissionId, answers: p.answers, email: p.email, hosted: "https://a.co/f", account: null });
  for (const email of ["ana@acme.com", "bo@acme.com"]) {
    const r = await send(f, fill(f, email), { pay });
    assert.equal(r.status, 200);
    assert.match((r.body.pay as { error: string }).error, /couldn't be opened/);
    assert.deepEqual((await q(`select payment from submissions where id = $1`, [r.body.id]))[0]!.payment, { amount: 5000, currency: "usd", status: "failed" });
    await q(`update submissions set payment = payment || '{"status": "paid"}' where id = $1`, [r.body.id]);
    await rpc("submission_pay_failed", { p_sid: r.body.id, p_due: {} });
    assert.equal(((await q(`select payment from submissions where id = $1`, [r.body.id]))[0]!.payment as { status: string }).status, "paid", "a paid one stays paid");
  }
  assert.deepEqual(await q(`select user_id, href from user_alerts where workspace_id = $1`, [w.ws]), [{ user_id: w.user, href: `/forms/${f.id}` }]);
});

test("20 API keys a workspace, also when they're made at once", async () => {
  const w = await workspace();
  const add = () => q(`insert into api_keys (workspace_id, name, prefix, key_hash, created_by) values ($1, 'k', 'clr_1234', encode(sha256(gen_random_uuid()::text::bytea), 'hex'), $2)`, [w.ws, w.user]);
  for (let i = 0; i < 18; i++) await add();
  const r = await Promise.allSettled(Array.from({ length: 6 }, add));
  assert.equal(r.filter((x) => x.status === "fulfilled").length, 2);
  assert.match(String((r.find((x) => x.status === "rejected") as PromiseRejectedResult).reason), /20 keys/);
});
