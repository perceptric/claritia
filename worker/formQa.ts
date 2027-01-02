// The daily form check on the runner (docs/form-builder.md Part 10): the form_qa job. Open the form's own page in a
// real browser with the day's check token, fill every field a visitor would see the way a visitor would (typing,
// picking from the list, ticking boxes, Next through the steps), send it, then wait for the fill to reach Claritia
// and each destination. The fill is marked as a test, so it never counts as a lead.

import type pw from "playwright-core";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sampleAnswers } from "../src/lib/forms/sample.ts";
import { allFields, everyOption, type Field, type Form } from "../src/lib/forms/schema.ts";
import { qaToken, type PublicForm } from "../src/lib/forms/submit.ts";
import { JobError, type Job } from "../src/lib/jobs.ts";
import { guardedBrowser } from "../src/lib/guardedBrowser.ts";
import { isUuid } from "../src/lib/uuid.ts";
import { isLocalHost } from "./tunnel.ts";
import { setTimeout as wait } from "node:timers/promises";

export type QaOpts = { appUrl: string; secret: string; chromiumPath?: string; loadMs?: number; actMs?: number; reachMs?: number; deliverMs?: number; pollMs?: number; log?: (...a: unknown[]) => void };
type Step = { name: string; ok: boolean; detail?: string };
type Progress = { submission_id: string; deliveries: { name: string; status: string; error: string | null }[] } | null;

const OPEN = new Set(["queued", "sending", "retrying", "held"]);

async function rpc<T>(sb: SupabaseClient, fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data as T;
}

// Questions only a person can answer: a recording, a picture to crop, a place.
const BY_HAND = new Set(["record", "crop", "map", "location"]);
const byHand = (f: Field) => f.required && (BY_HAND.has(f.ui ?? "") || (f.type === "file" && !f.file?.kinds?.some((k) => k === "pdf" || k === "image")));
const PDF = { name: "test.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF\n") };
const PNG = { name: "test.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64") };
const regions = new Intl.DisplayNames(["en"], { type: "region" });
const labelOf = (f: Field, x: unknown) => (f.type === "country" ? (regions.of(String(x)) ?? String(x)) : (everyOption(f).find((o) => o.value === x)?.label ?? String(x)));

/** Tick a radio or a check box. Some looks hide the box itself and draw its label, so the label is what's clicked. */
async function tick(page: pw.Page, css: string) {
  const box = page.locator(`claritia-form ${css}`).first();
  if (await box.isChecked()) return;
  if (await box.check({ timeout: 1500 }).then(() => true, () => false)) return;
  if (!(await box.isChecked())) await page.locator("claritia-form label").filter({ has: page.locator(css) }).first().click({ position: { x: 6, y: 6 } });
  if (!(await box.isChecked())) throw new Error("A choice can't be selected.");
}

/**
 * Type in a box of a drawn question and leave it, as a person does. Leaving keeps the answer and draws the question
 * again on the next frame, so the next box waits for that: what's typed in the middle of it would be lost.
 */
async function type(page: pw.Page, box: pw.Locator, text: string) {
  await box.fill(text);
  await settle(page);
}
const settle = (page: pw.Page) =>
  page.evaluate(async () => {
    let at = document.activeElement;
    while (at?.shadowRoot?.activeElement) at = at.shadowRoot.activeElement;
    (at as HTMLElement | null)?.blur?.();
    for (let i = 0; i < 2; i++) await new Promise((r) => requestAnimationFrame(r));
  });

/** A question the form script draws (every one on an older form, the blocks on a Studio page), inside its own box. */
async function fillDrawn(page: pw.Page, f: Field, v: unknown) {
  const host = page.locator(`claritia-form [data-id="${f.id}"]`);
  const box = host.locator(`#clr-${f.id}`);
  const o = v as Record<string, string>;
  const first = f.options?.[0]?.label ?? "";
  if (f.ui === "amounts") await host.getByRole("radio").first().click();
  else if (f.ui === "duration") await type(page, host.getByRole("spinbutton", { name: "Minutes" }), "30");
  else if (f.ui === "birth") {
    for (const [i, part] of ["year", "month", "day"].entries()) await type(page, host.locator(`[autocomplete="bday-${part}"]`), String(v).split("-")[i]!);
  } else if (f.type === "multi" && f.ui === "dropdown") {
    await box.click();
    for (const val of v as string[]) await host.getByRole("option", { name: labelOf(f, val), exact: true }).getByRole("checkbox").check();
    await host.getByRole("button", { name: "Done" }).click();
  } else if (f.type === "dropdown" || f.type === "country") {
    await box.click();
    const search = host.locator(".ls input");
    if (await search.count()) {
      await search.fill(labelOf(f, v));
      await search.press("Enter");
    } else await host.locator("[role=option]", { hasText: labelOf(f, v) }).first().click();
  } else if (f.type === "choice") await host.getByRole("radio", { name: labelOf(f, v), exact: true }).check();
  else if (f.type === "multi") {
    for (const val of v as string[]) await host.getByRole("checkbox", { name: labelOf(f, val), exact: true }).check();
  } else if (f.type === "rating") await host.getByRole("radio").last().click();
  else if (f.type === "checkbox") await box.check();
  else if (f.type === "address") {
    for (const [k, auto] of [["line1", "address-line1"], ["city", "address-level2"], ["region", "address-level1"], ["postal", "postal-code"], ["country", "country-name"]] as const) await type(page, host.locator(`[autocomplete="${auto}"]`), o[k]!);
  } else if (f.type === "daterange") {
    await type(page, host.locator("input").nth(0), o.from!);
    await type(page, host.locator("input").nth(1), o.to!);
  } else if (f.type === "range") await type(page, host.getByRole("spinbutton").first(), String(Number(o.from) + (f.valid?.step ?? 1)));
  else if (f.type === "sum") await type(page, host.getByRole("spinbutton", { name: first, exact: true }), String(f.total ?? 100));
  else if (f.type === "products") await type(page, host.getByRole("spinbutton", { name: `How many ${first}`, exact: true }), "1");
  else if (f.type === "table") await type(page, host.locator("input").first(), "Test");
  else if (f.type === "grid") {
    for (let i = 0; i < (f.grid?.rows.length ?? 0); i++) await host.locator(`input[name="clr-${f.id}-${i}"]`).first().check();
  } else if (f.type === "slots") await host.getByRole("checkbox").first().check();
  else if (f.type === "group") {
    for (const [i, x] of (f.group?.fields ?? []).entries()) {
      const cell = host.locator(".gr").first().locator(".gf").nth(i);
      if (x.type === "dropdown") await cell.getByRole("button").first().click();
      else await type(page, cell.locator("input"), String((v as Record<string, unknown>[])[0]?.[x.id] ?? "Test"));
    }
  } else if (f.type === "signature") {
    const pad = host.locator("canvas").first();
    await pad.scrollIntoViewIfNeeded();
    const r = (await pad.boundingBox())!;
    await page.mouse.move(r.x + 20, r.y + 20);
    await page.mouse.down();
    await page.mouse.move(r.x + 90, r.y + 50, { steps: 5 });
    await page.mouse.up();
    await host.getByText(/^(Signed|Drawing saved)$/).waitFor();
  } else if (f.type === "file") {
    const file = f.file?.kinds?.includes("pdf") ? PDF : PNG;
    await host.locator("input[type=file]").setInputFiles(file);
    await host.getByText(file.name).waitFor();
  } else if (f.type === "ranking") return; // The order shown is the answer until it's changed.
  else await type(page, box, String(v));
  // A pick draws the question again too.
  await settle(page);
}

/** A question a Studio page writes itself: plain inputs under their name on the page, with the page's own limits. */
async function fillWritten(page: pw.Page, f: Field, name: string, v: unknown) {
  const css = `[name=${JSON.stringify(name)}]`;
  const host = page.locator("claritia-form");
  if (f.type === "choice" || f.type === "multi") {
    for (const x of Array.isArray(v) ? v : [v]) await tick(page, `input${css}[value=${JSON.stringify(x)}]`);
    return;
  }
  if (f.type === "checkbox") return tick(page, `input${css}`);
  if (f.type === "dropdown") {
    // The page's own list, beside the select it stands in for, comes with the script's second part.
    await host.locator(`select${css} + button`).click();
    return host.locator(`select${css} + button + [role=listbox]`).getByRole("option", { name: labelOf(f, v), exact: true }).click();
  }
  const box = host.locator(`:is(input, textarea)${css}`).first();
  const at = await box.evaluate((x: HTMLInputElement) => ({ type: x.type, min: x.min, max: x.max, least: Number(x.getAttribute("minlength")), most: Number(x.getAttribute("maxlength")), pattern: x.getAttribute("pattern"), example: x.placeholder }));
  // A slider always has an answer.
  if (at.type === "range") return;
  let text = String(v);
  if (at.type === "number") text = String(Math.min(at.max ? Number(at.max) : Infinity, Math.max(at.min ? Number(at.min) : -Infinity, Number(v) || 0)));
  else if (f.type === "text" || f.type === "textarea") {
    if (at.least > 0) text = text.padEnd(at.least, `.${text}`);
    if (at.most > 0) text = text.slice(0, at.most).trim();
    if (at.pattern && at.example && !new RegExp(`^(?:${at.pattern})$`).test(text)) text = at.example;
  }
  await box.fill(text);
}

/** Fill one step of an older form: only fields the step shows for the answers so far, so a list that follows another field is filled after it. */
async function fillStep(page: pw.Page, form: Form, step: number, answers: Record<string, unknown>) {
  for (const f of form.steps[step].fields) if (answers[f.id] !== undefined && !UNASKED.has(f.type)) await fillDrawn(page, f, answers[f.id]);
}
const UNASKED = new Set<string>(["hidden", "calc", "payment", "result", "video"]);

/** Whether what `css` finds is on the page in view, by the page's own rules (src/lib/studio/runtime.ts). */
const inView = (page: pw.Page, css: string) => page.locator(`claritia-form ${css}`).evaluateAll((all) => all.some((x) => !x.closest("[hidden]")));
/** The Studio page in view, by its place on the form; -1 when the form is one page. */
const pageAt = (page: pw.Page) => page.locator("claritia-form [data-cl-step]").evaluateAll((all) => all.findIndex((x) => !(x as HTMLElement).hidden));
/** What the form says is wrong, in its own words. "Still sending" is the form trying again by itself. */
const problems = async (page: pw.Page) =>
  (await page.locator("claritia-form :is(.al, .er, .cl-alert, [data-cl-error-for])").allTextContents()).map((x) => x.trim()).filter((x) => x && !x.startsWith("Still sending"));

/**
 * Fill a Studio page as a visitor would: Start, then every question in view, then Next, until the page with the send
 * button. The form itself is one step; its pages, and what an answer shows or skips, are the page's own.
 */
async function fillPages(page: pw.Page, form: Form, answers: Record<string, unknown>, sending: () => boolean, ready: () => Promise<void>) {
  const start = page.locator("claritia-form [data-cl-start]:visible");
  if (await start.count()) await start.first().click();
  const names = new Map(Object.entries(form.page!.ids).map(([n, id]) => [id, n]));
  const left = new Map(form.steps.flatMap((s) => s.fields).filter((f) => answers[f.id] !== undefined && !UNASKED.has(f.type)).map((f) => [f.id, f]));
  for (;;) {
    // Again while an answer brings another question into view.
    for (let more = true; more; ) {
      more = false;
      for (const f of left.values()) {
        const drawn = await inView(page, `[data-id="${f.id}"]`);
        const name = names.get(f.id)!;
        if (!drawn && !(await inView(page, `[name=${JSON.stringify(name)}]:not([type=hidden])`))) continue;
        left.delete(f.id);
        more = true;
        if (drawn) await fillDrawn(page, f, answers[f.id]);
        else await fillWritten(page, f, name, answers[f.id]);
      }
    }
    if (await inView(page, "#clr-consent")) await tick(page, "#clr-consent");
    const at = await pageAt(page);
    const next = page.locator("claritia-form [data-cl-step]").nth(Math.max(at, 0)).locator("[data-cl-next]:visible").first();
    if (at < 0 || !(await next.count())) {
      if (!(await inView(page, "[type=submit]"))) throw new Error(`Page ${at + 1} has no button to go on.`);
      return;
    }
    // The last page for these answers sends with its Next.
    if (await next.getAttribute("data-cl-sends")) await ready();
    // One question at a time moves on by itself after a pick, so the page may already be the next one.
    await next.click({ timeout: 5000 }).catch(async (e) => {
      if ((await pageAt(page)) === at) throw e;
    });
    const until = Date.now() + 5000;
    while (!sending() && (await pageAt(page)) === at) {
      if (Date.now() > until) throw new Error((await problems(page)).join(" ") || `Page ${at + 1} doesn't go on to the next page.`);
      await wait(50);
    }
    if (sending()) return;
  }
}

export async function handleFormQa(sb: SupabaseClient, job: Job, o: QaOpts): Promise<"passed" | "failed" | "skipped"> {
  const formId = String(job.payload.form_id ?? "");
  if (!isUuid(formId)) throw new JobError("form_qa needs a form", { retry: false });
  const f = await rpc<PublicForm | null>(sb, "form_public", { p_id: formId });
  if (!f || f.status !== "live" || f.body.capture || allFields(f.body).some(byHand)) return "skipped";
  const start = await rpc<{ id: string; domain: string | null } | null>(sb, "form_check_start", { p_form: formId });
  if (!start) return "skipped";
  const since = new Date(Date.now() - 2000).toISOString();
  const steps: Step[] = [];
  const step = (name: string, ok: boolean, detail?: string) => steps.push({ name, ok, ...(detail ? { detail: detail.slice(0, 300) } : {}) });
  let submission: string | null = null;
  const browser = await guardedBrowser({ executablePath: o.chromiumPath, allowPrivate: isLocalHost(new URL(o.appUrl).hostname) });
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 900 }, locale: "en-US" });
    page.setDefaultTimeout(o.actMs ?? 30_000);
    // The form as this visitor got it: an older one goes out as a Studio page. Without its codes, which nobody is there
    // to read (the server asks a check for none).
    let body = f.body;
    await page.route(`**/api/forms/${formId}`, async (r) => {
      const res = await r.fetch();
      const got = (await res.json()) as { body?: Form; codes?: unknown };
      if (got.body) body = got.body;
      await r.fulfill({ response: res, json: { ...got, codes: undefined } });
    });
    let sending = false;
    let accepted = false;
    const isSend = (u: string) => new URL(u).pathname === `/api/forms/${formId}/submit`;
    page.on("request", (r) => void (sending ||= isSend(r.url())));
    page.on("response", (r) => void (accepted ||= isSend(r.url()) && r.request().method() === "POST" && r.ok()));
    const token = qaToken(formId, new Date().toISOString().slice(0, 10), o.secret);
    try {
      await page.goto(`${o.appUrl.replace(/\/+$/, "")}/f/${formId}?clr_qa=${token}`, { waitUntil: "load", timeout: o.loadMs ?? 30_000 });
      await page.locator("claritia-form :is(form, [data-cl-start]):visible").first().waitFor({ timeout: o.loadMs ?? 30_000 });
      step("The form loads", true);
    } catch (e) {
      step("The form loads", false, (e as Error).message);
      throw new Error("stop");
    }
    const answers = sampleAnswers(body, `qa+${start.id.slice(0, 8)}@${start.domain || "example.com"}`);
    // A form with a minimum fill time: a visitor takes at least that long.
    const ready = () => wait(Math.max(0, body.spam.minSeconds * 1000 + 300));
    try {
      if (body.page) await fillPages(page, body, answers, () => sending, ready);
      else
        for (let i = 0; i < body.steps.length; i++) {
          await fillStep(page, body, i, answers);
          if (i === body.steps.length - 1) {
            if (await page.locator("claritia-form #clr-consent").count()) await page.locator("claritia-form #clr-consent").check();
            break;
          }
          await page.locator("claritia-form button[type=submit]").click();
          // The progress line's words (element.ts progress()): on screen, or only for screen readers.
          await page.locator("claritia-form .st, claritia-form .sr", { hasText: `Page ${i + 2} of` }).first().waitFor({ state: "attached", timeout: 5000 });
        }
      if (!sending) {
        await ready();
        await page.locator("claritia-form [type=submit]:visible").first().click();
        // Nothing went out: a question on the page refused its answer, whether or not the page has words for it.
        for (let i = 0; i < 50 && !sending && !(await problems(page)).length; i++) await wait(100);
        if (!sending && !(await problems(page)).length) {
          const names = await page.locator("claritia-form [aria-invalid=true]").evaluateAll((all) => [...new Set(all.map((x) => (x as HTMLInputElement).name || x.id))]);
          throw new Error(`The form doesn't send${names.length ? `: ${names.join(", ")} isn't accepted` : ""}.`);
        }
      }
      // The server's own yes: the page may already be on its way to another site. A send that's refused says why.
      const until = Date.now() + 30_000;
      while (!accepted) {
        const wrong = await problems(page);
        if (wrong.length) throw new Error(wrong.join(" "));
        if (Date.now() > until) throw new Error("The form didn't confirm the submission within 30 seconds.");
        await wait(100);
      }
      step("The submission is accepted", true);
    } catch (e) {
      step("The submission is accepted", false, (e as Error).message);
      throw new Error("stop");
    }
    // The fill in Claritia, then each destination.
    let p: Progress = null;
    const until = Date.now() + (o.reachMs ?? 30_000);
    while (!p && Date.now() < until) {
      p = await rpc<Progress>(sb, "form_check_progress", { p_form: formId, p_since: since });
      if (!p) await wait(o.pollMs ?? 1000);
    }
    if (!p) {
      step("The submission reached Claritia", false, "No submission arrived within 30 seconds.");
      throw new Error("stop");
    }
    submission = p.submission_id;
    step("The submission reached Claritia", true);
    const done = Date.now() + (o.deliverMs ?? 120_000);
    while (p && p.deliveries.some((d) => OPEN.has(d.status)) && Date.now() < done) {
      await wait(o.pollMs ?? 2000);
      p = await rpc<Progress>(sb, "form_check_progress", { p_form: formId, p_since: since });
    }
    for (const d of p?.deliveries ?? []) {
      const ok = d.status === "done" || d.status === "skipped";
      step(`Sent to ${d.name}`, ok, ok ? undefined : d.status === "held" ? "Paused" : OPEN.has(d.status) ? `Still ${d.status} after 2 minutes` : (d.error ?? d.status));
    }
  } catch (e) {
    if ((e as Error).message !== "stop") step("The check ran", false, (e as Error).message);
  } finally {
    await browser.close().catch(() => undefined);
  }
  const passed = steps.length > 0 && steps.every((s) => s.ok);
  await rpc(sb, "form_check_finish", { p_id: start.id, p_status: passed ? "passed" : "failed", p_steps: steps, p_submission: submission, p_error: passed ? null : (steps.find((s) => !s.ok)?.detail ?? steps.find((s) => !s.ok)?.name ?? null) });
  o.log?.(`Form check ${formId}: ${passed ? "passed" : "failed"}`);
  return passed ? "passed" : "failed";
}

