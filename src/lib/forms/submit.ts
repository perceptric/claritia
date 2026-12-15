// A fill as the server takes it (docs/form-builder.md Parts 2 and 6). Everything the browser sent is checked again:
// the shape, the spam signals, every answer against the published version, and the email through identity
// cleaning. What comes out is either errors to show on the form, or the arguments for form_submit. Server only
// (email cleaning reads the domain lists).

import { accessShut, closedMessage } from "./access.ts";
import { createHmac } from "node:crypto";
import { cleanDomain } from "../company/domains.ts";
import { cleanPhone, nameCase } from "../contacts/clean.ts";
import { countryCode } from "../contacts/fields.ts";
import { customValue, type CustomField } from "../records/fields.ts";
import type { ContactInput } from "../contacts/import.ts";
import { cleanEmail, isRejected } from "../email/address.ts";
import { enqueueJob, type Rpc } from "../jobs.ts";
import type { Inputs, LiveRouter, SourceRef } from "../router/server.ts";
import { applyMappings } from "../routing/mapping.ts";
import { captureDisconnected, resolveSource, type SourceRow } from "../routing/sources.ts";
import { VISITOR, type AvailabilityFailure } from "../routing/states.ts";
import { within } from "../meetings/team.ts";
import { callNewer } from "./newer.ts";
import { siteAllowed } from "./notify.ts";
import { studioBody } from "../studio/liveForm.ts";
import { isChannel } from "../share/channels.ts";
import { readPersonal } from "../share/personal.ts";
import { offerForFill, type Booking } from "./booking.ts";
import { bookPageOn, bookPageUrl } from "./bookPage.ts";
import { APP_URL } from "../site.ts";
import { bookingUrl, claritiaPlan, emailsTimesLater, outside, routedBooks, showsMeeting, type RoutedAs } from "./schedule.ts";
import { regionOf } from "../contacts/region.ts";
import { queueTrack, serverTracked, trackInfoFor } from "../track/server.ts";
import { smsConsented, SMS_WORDING } from "../texts/consent.ts";
import { contactPolicy } from "./overwrite.ts";
import { regionsOf } from "./regions.ts";
import { uploadIds } from "./files.ts";
import { allFields, ENGINE, resultOf, utcDay, type Form, type Overwrite } from "./schema.ts";
import { checkAnswers, contactParts } from "./values.ts";

export type Incoming = {
  v?: unknown;
  version?: unknown;
  key?: unknown;
  answers?: unknown;
  hidden?: unknown;
  consent?: unknown;
  page?: unknown;
  referrer?: unknown;
  utm?: unknown;
  /** The visitor's first-touch UTMs and click ids, kept by the embed. */
  first?: unknown;
  ms?: unknown;
  trap?: unknown;
  /** The browser's time zone (an IANA name), kept as hidden.tz for the reader's zone (207). */
  tz?: unknown;
  turnstile?: unknown;
  /** The daily form check's token: its fills are marked as tests. */
  qa?: unknown;
  /** Field ids the form hid as known (fill before submit). The server checks them again before trusting them. */
  known?: unknown;
  /** The visitor's day (YYYY-MM-DD), for rules like "within 30 days". Taken only when it's within a day of ours. */
  today?: unknown;
  /** Where the fill came from, as the form script worked it out (src/lib/share/channels.ts). */
  channel?: unknown;
  /** A personal link's token (src/lib/share/personal.ts): checked here before it counts. */
  personal?: unknown;
  /** Settings › Tracking: Meta's cookies and the visitor's ad consent, from x1.js (src/lib/forms/track.ts). */
  t?: unknown;
};

/** The visitor's day when it's within a day of the server's (time zones), else the server's own. */
export function visitorDay(raw: unknown, now = Date.now()): string {
  if (typeof raw === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw) && [utcDay(now - 86_400_000), utcDay(now), utcDay(now + 86_400_000)].includes(raw)) return raw;
  return utcDay(now);
}

export type Ctx = { custom: CustomField[]; own_domains?: string[]; partner_domains?: string[] };

export type SubmitArgs = {
  p_version: number;
  p_idem: string;
  p_values: Record<string, unknown>;
  p_hidden: Record<string, string>;
  /** overwrite: what each contact value may do to one already there (src/lib/forms/overwrite.ts). */
  p_contact: (ContactInput & { overwrite?: Record<string, Overwrite> }) | null;
  p_consent: { given?: boolean; notice?: boolean; wording?: string };
  p_country: string | null;
  p_spam: string | null;
};

const KEY = /^[A-Za-z0-9_-]{16,64}$/;
const UTM = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"];
// Ad click ids, kept with the UTMs (latest and first touch).
const CLICK = ["gclid", "fbclid", "li_fat_id", "msclkid"];

/** A page address with only its UTM parameters kept: anything else in a query string can hold someone's data. */
export function pageOnly(raw: unknown): string | undefined {
  if (typeof raw !== "string" || !raw) return undefined;
  try {
    const u = new URL(raw);
    if (!/^https?:$/.test(u.protocol)) return undefined;
    const keep = new URLSearchParams();
    for (const k of UTM) if (u.searchParams.get(k)) keep.set(k, u.searchParams.get(k)!.slice(0, 200));
    const q = keep.toString();
    return `${u.origin}${u.pathname}${q ? `?${q}` : ""}`.slice(0, 1000);
  } catch {
    return undefined;
  }
}

/**
 * Check a fill. `form` and `version` are the live published version; `country` is the visitor's country from the
 * edge, when known. Returns field errors (by field id), a general error, or the form_submit arguments.
 */
export function prepareSubmit(
  form: Form,
  version: number,
  raw: Incoming,
  ctx: Ctx,
  opts: { country?: string | null; turnstileFailed?: boolean; known?: Set<string>; origin?: string | null; ownHost?: string | null; overLimit?: boolean; personal?: boolean } = {},
): { errors: Record<string, string> } | { error: string; status: number } | { args: SubmitArgs } {
  if (raw.v !== 1 || typeof raw.key !== "string" || !KEY.test(raw.key)) return { error: "Bad request.", status: 400 };
  if (raw.version !== version) return { error: "This form changed. Refresh the page and try again.", status: 409 };
  const answers = raw.answers && typeof raw.answers === "object" && !Array.isArray(raw.answers) ? (raw.answers as Record<string, unknown>) : {};
  if (Object.keys(answers).length > 60) return { error: "Bad request.", status: 400 };
  const hiddenIn = raw.hidden && typeof raw.hidden === "object" && !Array.isArray(raw.hidden) ? (raw.hidden as Record<string, unknown>) : {};
  const hidden: Record<string, string> = {};
  for (const f of allFields(form)) if (f.type === "hidden" && typeof hiddenIn[f.id] === "string") hidden[f.id] = (hiddenIn[f.id] as string).slice(0, 500);

  // Spam is kept (7 days, in its own tab) but never becomes a contact or a delivery.
  const ms = typeof raw.ms === "number" ? raw.ms : 0;
  // A captured form is the team's own, with its own spam checks, and its timer starts when our script loads, not
  // when the visitor starts typing: no timing check there.
  // A page off the form's list of sites, or past its hourly limit, is held the same way (docs/forms-plan.md Part 6).
  const spam =
    typeof raw.trap === "string" && raw.trap.trim()
      ? "trap"
      : !form.capture && ms < form.spam.minSeconds * 1000
        ? "too_fast"
        : opts.turnstileFailed
          ? "turnstile"
          : !ownPage(opts.origin, opts.ownHost) && !siteAllowed(form.spam.sites, opts.origin ?? pageOnly(raw.page) ?? null)
            ? "site"
            : opts.overLimit
              ? "rate"
              : null;

  const checked = checkAnswers(form, answers, { hidden, known: opts.known, today: visitorDay(raw.today), regions: regionsOf });
  const errors = { ...checked.errors };
  const parts = contactParts(checked.values);
  const emailField = allFields(form).find((f) => f.key === "email");
  const e = cleanEmail(parts.email ?? "", ctx);
  // A throwaway address on a form that holds them: kept in Spam with its reason, never a contact or a delivery.
  const throwaway = form.spam.throwaway === "hold" && isRejected(e) && e.rejected === "disposable";
  // An empty email that wasn't required (an optional email, or a step a path skipped) is no error: the fill is kept
  // with no contact. checkAnswers already refused an empty email the form needs.
  if (emailField && !errors[emailField.id] && !throwaway && (parts.email ?? "").trim()) {
    if (isRejected(e)) errors[emailField.id] = e.rejected === "disposable" ? "Use an email address you'll keep." : "Enter a valid email.";
    else if ((emailField.check === "work_email" || form.spam.blockFree) && e.class === "free") errors[emailField.id] = "Use your work email.";
  }
  const held = spam ?? (throwaway ? "throwaway" : null);
  if (Object.keys(errors).length && !held) return { errors };

  const consentIn = raw.consent && typeof raw.consent === "object" ? (raw.consent as Record<string, unknown>) : {};
  // A required box that shows for this visitor (an unknown country counts as strict) must come back ticked.
  if (!held && form.consent.required && consentIn.given !== true && (form.consent.mode === "always" || (form.consent.mode === "by_region" && ("given" in consentIn || consentShown(form, opts.country)))))
    return { error: "Tick the box to send the form.", status: 400 };

  const utmIn = raw.utm && typeof raw.utm === "object" ? (raw.utm as Record<string, unknown>) : {};
  const meta: Record<string, string> = {};
  const firstIn = raw.first && typeof raw.first === "object" ? (raw.first as Record<string, unknown>) : {};
  for (const k of [...UTM, ...CLICK]) {
    if (typeof utmIn[k] === "string" && utmIn[k]) meta[k] = (utmIn[k] as string).slice(0, 200);
    if (typeof firstIn[k] === "string" && firstIn[k]) meta[`first_${k}`] = (firstIn[k] as string).slice(0, 200);
  }
  const page = pageOnly(raw.page);
  const referrer = pageOnly(raw.referrer);
  if (page) meta.page = page;
  if (referrer) meta.referrer = referrer;
  // Where it came from: the site's own form, a personal link the server checked, or the channel the script saw. A
  // personal link sent by email stays Email; "personal" is never taken on the browser's word alone.
  const said = isChannel(raw.channel) && raw.channel !== "own" && raw.channel !== "personal" ? raw.channel : null;
  const channel = form.capture ? "own" : opts.personal && said !== "email" ? "personal" : said;
  if (channel) meta.channel = channel;
  if (opts.personal) meta.personal = "yes";
  const tz = zoneName(raw.tz);
  if (tz) meta.tz = tz;
  for (const f of allFields(form)) if (f.type === "hidden" && typeof checked.values[f.key] === "string") meta[f.key] = checked.values[f.key] as string;

  // The wording saved is the form's own, never what the browser says it showed.
  const asked = form.consent.mode === "always" || (form.consent.mode === "by_region" && "given" in consentIn);
  const consent = form.consent.mode === "notice" ? { notice: true, wording: form.consent.label } : asked ? { given: consentIn.given === true, wording: form.consent.label } : {};

  const country = (typeof parts.country === "string" && countryCode(parts.country)) || (opts.country && /^[A-Z]{2}$/.test(opts.country) ? opts.country : null);
  let contact: SubmitArgs["p_contact"] = null;
  if (!held && !isRejected(e)) {
    const fields: ContactInput["fields"] = {};
    for (const [k, v] of Object.entries(parts.fields)) {
      const def = ctx.custom.find((c) => c.key === k);
      if (!def) continue;
      const cv = customValue(def, Array.isArray(v) ? v.join(", ") : String(v));
      if (cv !== undefined && cv !== null) fields[k] = cv as string;
    }
    const site = parts.website ? cleanDomain(parts.website)?.domain : undefined;
    const fromEmail = e.class === "work" || e.class === "role" ? cleanDomain(e.domain ?? "")?.domain : undefined;
    contact = {
      email: e.raw,
      email_clean: e.clean,
      email_class: e.class,
      first_name: nameCase(parts.first_name),
      last_name: nameCase(parts.last_name),
      title: parts.title,
      phone: cleanPhone(parts.phone, country ?? undefined),
      country: country ?? undefined,
      region: parts.region,
      company_name: parts.company_name,
      company_domain: site ?? fromEmail,
      fields,
    };
    for (const k of Object.keys(contact) as (keyof ContactInput)[]) if (contact[k] === undefined) delete contact[k];
    const overwrite = contactPolicy(form, checked.values);
    if (Object.keys(overwrite).length) contact.overwrite = overwrite;
  }
  return {
    args: {
      p_version: version,
      p_idem: raw.key,
      p_values: checked.values,
      p_hidden: meta,
      p_contact: contact,
      p_consent: consent,
      p_country: country,
      p_spam: held,
    },
  };
}

// An IANA zone name: accepts "Europe/Paris" and "America/Argentina/Buenos_Aires", rejects "Paris; drop" and "GMT+2".
// https://regex101.com/?regex=%5E%5BA-Za-z%5D%5BA-Za-z0-9_%2B-%5D*%28%2F%5BA-Za-z0-9_%2B-%5D%2B%29%7B1%2C2%7D%24&testString=Europe%2FParis
const ZONE = /^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+){1,2}$/;
const ZONE_MAX = 60;
/** The browser's zone when it looks like an IANA name; the database checks it against the zones it knows. */
export const zoneName = (v: unknown): string | null => (typeof v === "string" && v.length <= ZONE_MAX && ZONE.test(v) ? v : null);

/** Whether the consent box shows for a visitor from this country (unknown counts as strict). */
export const consentShown = (form: Form, country: string | null | undefined) =>
  form.consent.mode === "always" || (form.consent.mode === "by_region" && regionOf(country ?? "", "") === "strict");

/**
 * The live form as the public routes load it (form_public, 123): its body is always a Form Studio page. A version made
 * before the Studio is turned into one as it's read (`studioPublic`), with its stored body kept as `older`, and the
 * kit's Studio stylesheet and notes that set its look.
 */
export type PublicForm = { id: string; workspace_id: string; version: number; status: "live" | "paused"; body: Form; logo_url: string | null; studio_css?: string | null; kit_notes?: string[] | null; older?: Form };

/** The daily form check's token for a form, good for the day it was made and the next (src/app/api/forms). */
export function qaToken(formId: string, day: string, secret: string): string {
  return createHmac("sha256", secret).update(`form-qa:${formId}:${day}`).digest("hex").slice(0, 32);
}

export function qaOk(formId: string, token: unknown, secret: string | undefined, now = Date.now()): boolean {
  if (!secret || typeof token !== "string" || token.length !== 32) return false;
  const day = (t: number) => new Date(t).toISOString().slice(0, 10);
  return [day(now), day(now - 86_400_000)].some((d) => qaToken(formId, d, secret) === token);
}

/**
 * Take a fill for a live form: check it, save it (form_submit), and work out the booking link when the form books a
 * meeting on an outside scheduler, or the times and booking token when it books with Claritia calendar. Shared by the public route and the tests, so both run the same steps. Answers status and JSON body.
 */
/** "Email times later": when the rep's times are emailed after their calendar had none free at the send. */
export const LATER_S = 86_400;
/** How long the send waits on routing before a job takes the lead. */
export const ROUTE_BUDGET_MS = 300;
/** Once the send's own router_commit has started, how long it may still take before the job is queued as well. */
export const COMMIT_GRACE_MS = 2000;

/** `run`: the routing run's id once it's committed (inline, or found by its key). */
export type FillRouting = { routed: RoutedAs; live: LiveRouter | null | undefined; run?: string };

/**
 * Route a fill: here within the budget, or by a route job (same key, `form:<submission>`), never both. Whichever side
 * claims the lead first owns it: the inline run asks `gate` just before router_commit, and once the budget is over
 * the job is queued only if the inline run hadn't claimed it yet. A commit already under way gets COMMIT_GRACE_MS;
 * past that the job is queued too, and the key makes its run a repeat that writes nothing. `live` is the router
 * already read, when there is one.
 */
export async function routeFillWith(
  rpc: Rpc,
  ws: string,
  contact: string,
  submission: string,
  o: {
    live?: LiveRouter | null;
    budgetMs?: number;
    graceMs?: number;
    /** The form's connection (stored on the run), its mapped answers, and the run's first booking state. */
    source?: SourceRef | null;
    inputs?: Inputs | null;
    booking?: "not_requested" | "awaiting_selection";
  } = {},
): Promise<FillRouting> {
  const key = `form:${submission}`;
  // The job routes with what this send captured: the connection, its mapped answers and the policy (Section 13).
  const captured = () => ({
    ...(o.source ? { source: o.source } : {}),
    ...(o.inputs ? { inputs: o.inputs } : {}),
    ...(o.booking ? { booking: o.booking } : {}),
    ...(live?.policy_id ? { policy: live.policy_id } : {}),
    submission,
  });
  const later = () => enqueueJob(rpc, { workspaceId: ws, kind: "route", key, payload: { contact, reason: "form", key, ...captured() } }).catch(() => undefined);
  let owner: "inline" | "job" | null = null;
  const gate = () => {
    if (owner === null) owner = "inline";
    return owner === "inline";
  };
  const toJob = async (live?: LiveRouter | null): Promise<FillRouting> => {
    owner = "job";
    await later();
    return { routed: null, live };
  };
  let live: LiveRouter | null | undefined = o.live;
  try {
    const { liveRouterCached, route } = await import("../router/server.ts");
    const done = (async () => {
      if (live === undefined) live = await liveRouterCached(rpc, ws);
      return { r: await route(rpc, { ws, contact, key, reason: "form", live, gate, source: o.source, inputs: o.inputs, booking: o.booking, submission }) };
    })();
    done.catch(() => undefined);
    let got = await within(done, o.budgetMs ?? ROUTE_BUDGET_MS);
    if (!got) {
      // Out of time. Not claimed yet: the job takes it, and the inline run stops at its gate.
      if (owner === null) return await toJob(live);
      // The inline run's commit is under way: it finishes, or the job (a repeat by key) makes sure.
      got = await within(done, o.graceMs ?? COMMIT_GRACE_MS);
      if (!got) {
        await later();
        return { routed: null, live };
      }
    }
    const v = got.value;
    const r = v.r;
    if (r.status === "late") return { routed: null, live };
    // A lead marked spam before isn't routed: it's held. A contact that's gone has no owner to book with.
    if (r.status === "spam") return { routed: { kind: "held" }, live };
    if (r.status === "gone") return { routed: { kind: "unassigned" }, live };
    if (r.status !== "ok" && r.status !== "dup") return { routed: null, live };
    const res = r.result;
    if (res.kind !== "owner") return { routed: { kind: res.kind }, live, run: r.run };
    // The meeting the rule names (docs/scheduling-plan.md 12.5); a lead no rule matched takes the fallback's.
    const body = live?.body;
    const rule = res.rule ? body?.rules.list.find((x) => x.id === res.rule) : undefined;
    const meet = rule ? rule.meet : res.by === "fallback" ? body?.fallback?.meet : undefined;
    // A Collective rule: everyone on its team attends; the team's turn still picked the owner. An older body keeps its
    // team's members itself; a newer one names a routing team, read when the times are offered.
    const all = rule?.book === "all" && rule.queue ? { key: rule.queue, ...(body?.queues.find((q) => q.id === rule.queue)?.members.length ? { hosts: body!.queues.find((q) => q.id === rule.queue)!.members.map((m) => m.user) } : {}) } : null;
    return { routed: { kind: "owner", rule: res.rule ?? null, by: res.by, user: res.user, ...(meet ? { meet } : {}), ...(all ? { all } : {}) }, live, run: r.run };
  } catch {
    // Failed before it claimed the lead, or while committing: the job routes it (a repeat by key writes nothing).
    if (owner !== "job") await later();
    owner = "job";
    return { routed: null, live };
  }
}

export async function routeFill(rpc: Rpc, ws: string, contact: string, submission: string): Promise<RoutedAs> {
  return (await routeFillWith(rpc, ws, contact, submission)).routed;
}

/**
 * Take a fill. `ctx` (the workspace's cleaning lists) and `turnstileFailed` may come as promises started with the
 * form's load, so they run alongside the known-fields check. form_submit_all saves the fill, applies the hourly limit
 * and queues the alerts in one call (090); before that migration, the old calls in order.
 */
export async function acceptFill(
  rpc: Rpc,
  f: PublicForm,
  raw: Incoming,
  ctx: Ctx | Promise<Ctx>,
  o: {
    country?: string | null;
    turnstileFailed?: boolean | Promise<boolean>;
    origin?: string | null;
    ownHost?: string | null;
    test?: boolean;
    secret?: string;
    now?: number;
    /** How many real fills the form has (Settings › Access limit); the route passes the real count. */
    fills?: () => Promise<number | null>;
    /** The visitor's address and browser, for Settings › Tracking's server events. */
    client?: { ip?: string; ua?: string | null };
    /** Opens Stripe Checkout for a form with a payment block (src/lib/forms/pay.ts); the route passes the real one. */
    pay?: (p: { submissionId: string; answers: Record<string, unknown>; email: string | null; page?: string }) => Promise<{ url: string } | null>;
  } = {},
): Promise<{ status: number; body: Record<string, unknown> }> {
  // A fill started on an older version (the form was published while they filled it, or it waited offline) is
  // checked against that version's questions. Before 109 there's no way to read it, so it's refused as before.
  if (typeof raw.version === "number" && Number.isInteger(raw.version) && raw.version >= 1 && raw.version < f.version) {
    const old = await Promise.resolve(rpc("form_version_body", { p_form: f.id, p_version: raw.version })).catch(() => null);
    if (old && !old.error && old.data && typeof old.data === "object") {
      const s = studioBody(old.data as Form, f);
      f = { ...f, body: s.body, older: s.older, version: raw.version };
    }
  }
  // Settings › Access: before its open date, after its close date or once full, a send is refused with the form's
  // closed message (a Funnel QA test still goes through, so a closed form isn't a false failure).
  if (o.test !== true && (await accessShut(f.body, o.now ?? Date.now(), o.fills))) return { status: 410, body: { error: closedMessage(f.body), closed: true } };
  const [c, turnstileFailed] = await Promise.all([ctx, o.turnstileFailed]);
  const personal = !!readPersonal(raw.personal, o.secret, f.workspace_id, o.now);
  const prepare = (overLimit: boolean) => prepareSubmit(f.body, f.version, raw, c, { country: o.country, turnstileFailed, origin: o.origin, ownHost: o.ownHost, overLimit, personal });
  let r = prepare(false);
  // A visitor who loaded the form before it became a page sends what that form asked: checked against it instead.
  if ("errors" in r && f.older) {
    const older = f.older;
    const r2 = prepareSubmit(older, f.version, raw, c, { country: o.country, turnstileFailed, origin: o.origin, ownHost: o.ownHost, overLimit: false, personal });
    if (!("errors" in r2)) r = r2;
  }
  if ("errors" in r) return { status: 400, body: { errors: r.errors } };
  if ("error" in r) return { status: r.status, body: { error: r.error } };
  let res = await callNewer(rpc, "form_submit_all", { p_form: f.id, ...r.args, p_test: o.test === true });
  const inOne = !!res;
  if (!res) {
    // Before 090: the hourly count first (a fill past it is held as spam), then the save.
    if (f.body.spam.perHour && !o.test && !r.args.p_spam && (await pastHourly(rpc, f.id, f.body.spam.perHour))) {
      const held = prepare(true);
      if ("args" in held) r = held;
    }
    res = await rpc("form_submit", { p_form: f.id, ...r.args, p_test: o.test === true });
  }
  const { data, error } = res;
  if (error) {
    if (/isn't taking answers|Unknown form version/.test(error.message)) return { status: 409, body: { error: "This form changed. Refresh the page and try again." } };
    // Retryable: the browser keeps the fill and sends it again with the same key.
    return { status: 503, body: { error: "Try again in a moment." } };
  }
  const saved = data as { id: string; contact_id?: string | null; repeat?: boolean; spam?: string | null };
  const sid = saved.id;
  const repeat = !!saved.repeat;
  // The database may hold it for the hourly limit ('rate'): then it's spam, with no contact.
  const spam = inOne ? (saved.spam ?? null) : r.args.p_spam;
  const cid = saved.contact_id;
  // Alerts and the auto-reply (their job waits for routing, so they name the rep). form_submit_all queued them; the
  // old way queues them here. The key is the submission's, so a repeat can't send twice.
  if (!inOne && !spam && !o.test && !repeat) await queueNotify(rpc, f.workspace_id, f.body, sid);
  // Settings › Tracking's server events, when the visitor's consent allows them (src/lib/track/server.ts).
  if (!spam && !o.test && !repeat && serverTracked(f.body.track)) {
    const info = trackInfoFor(raw.t, { ip: o.client?.ip, ua: o.client?.ua, page: raw.page, strict: regionOf(o.country ?? "", "") === "strict" });
    if (info) await queueTrack(rpc, sid, info).catch(() => undefined);
  }
  // A ticked Text consent box: the contact's mobile and their text consent (129_texts.sql), for workflow texts.
  const phone = r.args.p_contact?.phone;
  if (!spam && !o.test && !repeat && cid && phone && smsConsented(f.body, r.args.p_values))
    await Promise.resolve(rpc("text_consent_add", { p_ws: f.workspace_id, p_contact: cid, p_email: null, p_phone: phone, p_wording: SMS_WORDING, p_source: "form" })).catch(() => undefined);
  // The submission is saved: everything below may fail or be slow, and the fill is kept (Section 13).
  const sch = f.body.after.schedule;
  const lead = spam ? null : r.args.p_contact;
  // The checked answers by field id (a field a rule hid or a skipped one has none): who sees the calendar, and the
  // connection's mappings, read these, never what the browser claimed.
  const byId: Record<string, unknown> = {};
  for (const x of allFields(f.body)) if (r.args.p_values[x.key] !== undefined) byId[x.id] = r.args.p_values[x.key];
  // Files the visitor uploaded: linked to this submission (only this form's uploads, never one already linked).
  const files = spam ? [] : uploadIds(Object.values(byId));
  if (files.length && !repeat) await callNewer(rpc, "form_uploads_attach", { p_sid: sid, p_ids: files }).catch(() => null);
  // The result this fill reached, worked out here from the checked answers, never taken from the browser
  // (docs/interactive-forms-plan.md 3.6). Saved once per submission; a repeat keeps the first.
  const result = spam ? null : resultOf(f.body, byId);
  if (result && !o.test)
    await callNewer(rpc, "submission_result_save", {
      p_sid: sid,
      p_engine: ENGINE,
      p_outcome_id: result.outcome?.id ?? null,
      p_outcome_title: result.outcome?.title ?? null,
      p_values: result.values,
      p_constants: result.constants,
    }).catch(() => null);
  // A payment block: Checkout on the team's own Stripe account, for the amount worked out here. A failure to reach
  // Stripe never loses the fill; the visitor is told the payment didn't open.
  let pay: { url: string } | { error: string } | null = null;
  if (o.pay && !spam && !o.test && allFields(f.body).some((x) => x.type === "payment"))
    pay = await o.pay({ submissionId: sid, answers: byId, email: r.args.p_contact?.email ?? null, page: pageOnly(raw.page) }).catch(() => ({ error: "The payment page didn't open. We have your answers; we'll be in touch." }));
  const shown = {
    ...(result ? { result: { values: result.values, ...(result.outcome ? { outcome: { id: result.outcome.id, title: result.outcome.title, ...(result.outcome.text ? { text: result.outcome.text } : {}) } } : {}) } } : {}),
    ...(pay ? { pay } : {}),
    // A PDF copy of the answers, by a link only this fill knows (src/app/api/forms/[id]/copy).
    ...(f.body.copy && o.secret && !spam ? { copy: `/api/forms/${f.id}/copy/${sid}?k=${copyKey(f.id, sid, o.secret)}` } : {}),
  };
  // The form's connection and its live policy, resolved together (095): the run records both. Before 095, or when
  // the read fails, the workspace's router as before.
  const resolved = cid && !spam ? await resolveSource(rpc, f.id).catch(() => null) : null;
  const src: SourceRow | null = resolved?.source ?? null;
  const calendar = src ? src.outcome === "assign_and_calendar" : sch?.tool === "claritia";
  const inputs = src?.mappings?.length ? applyMappings(src.mappings, byId) : null;
  // The router picks the owner now (docs/router.md Part 7), so the calendar below shows that rep's times. It has
  // ROUTE_BUDGET_MS; slower, or failing, a job routes the lead with the same key and a calendar form says it's
  // finishing (the browser sends the same request again). Fields hidden as known are filled from the lookup the form
  // already made, before the router reads them. A repeat send asks again too: the key makes it read the first run
  // back (nothing new is written), so a retried send shows the same rep's times.
  const routing =
    cid && !spam
      ? await routeFillWith(rpc, f.workspace_id, cid, sid, {
          ...(resolved ? { live: resolved.live } : {}),
          source: src ? { id: src.id, revision: src.revision } : null,
          inputs,
          booking: calendar ? "awaiting_selection" : "not_requested",
        })
      : null;
  const routed = routing?.routed ?? null;
  // A form whose routing was disconnected with "send new leads to review" (Section 8): the lead is kept and one
  // review item with a responsible reviewer is opened, never a dangling form. Its calendar step is off (no owner).
  const off = !!src && !src.enabled && !src.follows_default;
  if (off && src!.when_off === "review" && cid && !spam && !o.test) await captureDisconnected(rpc, { ws: f.workspace_id, contact: cid, submission: sid, source: src!, lead: { name: [lead?.first_name, lead?.last_name].filter(Boolean).join(" ") || null, email: lead?.email ?? null } });
  // Book a meeting next: the contact owner's link when the form says so and they have one, else the form's link.
  let schedule: { tool: string; url: string } | null = null;
  // Who sees the calendar is decided here, on the server's email class: a work email is anything but free mail.
  const shows = () => !!lead && showsMeeting(sch!, byId, !!lead.email_class && lead.email_class !== "free");
  if (sch && lead && !spam && !outside(sch.tool)) {
    // Claritia calendar: Routing decides who, the form shows the result (claritiaPlan): the committed owner's times
    // for the connection's meeting type (a rule's own meeting first), or the message. A booking hiccup never loses
    // the fill: it's saved, and the lead gets the message. With Routing not live, an older form's "who sees times"
    // still holds.
    const routingOn = !!routing?.live && !routing.live.paused;
    // The outcome's meeting first (a quote over the line books a site visit), then the connection's, then the form's.
    const typeId = result?.outcome?.meeting ?? src?.meeting_type_id;
    const own = typeId ? { ...sch, meetingTypeId: typeId } : sch;
    const plan = off || (routingOn && !calendar) ? ({ kind: "message" } as const) : routingOn || shows() ? claritiaPlan(own, routed, routing?.live) : ({ kind: "message" } as const);
    if (plan.kind === "pending") return { status: 200, body: { id: sid, schedule: null, pending: true, message: VISITOR.slow, ...shown } };
    let booking: Booking | null = null;
    if (plan.kind === "times" && o.secret) {
      let why: AvailabilityFailure | null = null;
      try {
        booking = await offerForFill(rpc, { submission: sid, typeId: plan.type, secret: o.secret, now: o.now, live: routing?.live, rep: plan.rep, all: plan.all ?? null, report: (w) => (why = w) });
      } catch {
        booking = null;
        why = "unknown";
      }
      // Their rep has no free times: the owner stays, the lead sees the message, the run says why (a calendar that
      // can't be read is never "no free times"), and the owner gets one scheduling follow-up for this run.
      if (!booking && plan.rep && routing?.run) await noTimes(rpc, f.workspace_id, routing.run, sid, why ?? "unknown", src, !!o.test);
      // Times shown: the booking session starts now, and is marked abandoned after its quiet window (Section 13).
      if (booking && routing?.run && !o.test) await callNewer(rpc, "routing_booking_touch", { p_ws: f.workspace_id, p_key: `form:${sid}` }).catch(() => null);
      // With "Email times later" (the form's, or Routing's alert when there's no availability) the rep's times by
      // email once they have some (meeting_book_later, the same key as a shown booking's, so it's queued once).
      if (!booking && plan.rep && emailsTimesLater(sch, routing?.live) && !o.test)
        await enqueueJob(rpc, { workspaceId: f.workspace_id, kind: "meeting_book_later", key: `book_later:${sid}`, payload: { submission: sid, type: plan.type, owner: plan.rep, only: true }, delayS: LATER_S, maxAttempts: 3 }).catch(() => undefined);
    }
    // The meeting's own booking page in the form, where it's on (docs/ending-plan.md Part 4); the form falls back to
    // its own calendar with the same token when the page doesn't load.
    const page = booking && bookPageOn(f.workspace_id) ? { bookPage: bookPageUrl(APP_URL, booking.token) } : {};
    return { status: 200, body: { id: sid, schedule: null, ...(booking ? { booking, ...page } : {}), ...shown } };
  }
  if (sch && lead && !spam && shows() && routedBooks(sch, routed)) {
    let base = sch.url;
    if (sch.perOwner) {
      const own = await rpc("scheduler_for", { p_submission: sid, p_tool: sch.tool });
      if (typeof own.data === "string" && own.data) base = own.data;
    }
    let host: string | undefined;
    try {
      host = new URL(o.origin ?? "").hostname || undefined;
    } catch {}
    const url = base && outside(sch.tool) ? bookingUrl(sch.tool, base, { first: lead.first_name, last: lead.last_name, email: lead.email }, sid, host, sch.prefill !== false) : null;
    if (url) schedule = { tool: sch.tool, url };
  }
  return { status: 200, body: { id: sid, schedule, ...shown } };
}

/**
 * The committed owner has no times to show (Sections 13 and 19): the run's booking is unavailable, with the internal
 * reason, and the owner gets one scheduling follow-up task for this run (a retry reuses it). Never fails the send.
 */
async function noTimes(rpc: Rpc, ws: string, run: string, submission: string, why: AvailabilityFailure, src: SourceRow | null, test: boolean): Promise<void> {
  try {
    await callNewer(rpc, "routing_run_booking", { p_ws: ws, p_key: `form:${submission}`, p_state: "unavailable", p_reason: why });
    if (!test && src?.no_slots?.task !== false) await callNewer(rpc, "routing_followup", { p_ws: ws, p_run: run, p_purpose: "schedule" });
  } catch {
    // The owner is kept either way; the run keeps its earlier state.
  }
}

/** The form's own hosted page (/f/<id>) is always allowed. */
function ownPage(origin: string | null | undefined, ownHost: string | null | undefined): boolean {
  if (!origin || !ownHost) return false;
  try {
    return new URL(origin).host.toLowerCase() === ownHost.toLowerCase();
  } catch {
    return false;
  }
}

/** Whether a form already took its hourly limit (submissions in the last hour, spam and tests aside). */
async function pastHourly(rpc: Rpc, form: string, perHour: number): Promise<boolean> {
  const { data, error } = await rpc("form_hour_count", { p_form: form });
  // Can't count: take it. A missing limit costs less than a lost lead.
  if (error || typeof data !== "number") return false;
  return data >= perHour;
}

/** One form_notify job per submission when the form alerts the team or replies (worker-intel/jobs/forms.ts). */
/**
 * The alerts go now (they wait for routing in the job); the auto-reply goes 5 minutes later, so a lead who books in
 * the meantime gets it without a booking link (docs/scheduling-plan.md Part 13.1).
 */
export const REPLY_DELAY_S = 300;

export async function queueNotify(rpc: Rpc, ws: string, body: Form, submission: string): Promise<void> {
  // Both at once: a queue hiccup costs the alert, never the fill.
  await Promise.all([
    body.notify?.on ? enqueueJob(rpc, { workspaceId: ws, kind: "form_notify", key: `form_notify:${submission}`, payload: { submission, only: "alerts" } }).catch(() => undefined) : null,
    body.reply?.on ? enqueueJob(rpc, { workspaceId: ws, kind: "form_notify", key: `form_reply:${submission}`, payload: { submission, only: "reply" }, delayS: REPLY_DELAY_S }).catch(() => undefined) : null,
  ]);
}

/** A saved fill as releaseFill reads it. */
export type HeldFill = {
  id: string;
  workspace_id: string;
  form_version: number;
  idem_key: string;
  values: Record<string, unknown>;
  consent: Record<string, unknown>;
  country: string | null;
  created_at: string;
  contact_id: string | null;
};

/**
 * Let a fill held as spam through (docs/forms-plan.md 1.1): its saved answers go through the same checks a fill takes
 * on the way in, against the version it was sent on, then submission_release gives it its contact, consent and
 * deliveries, and the router picks it up. A fill that was a lead before (marked spam by hand) only leaves Spam. A
 * fill whose answers can't make a lead (a disposable email, say) stays where it is, with the reason.
 */
export async function releaseFill(rpc: Rpc, s: HeldFill, body: Form, ctx: Ctx): Promise<{ contact: string | null } | { error: string }> {
  let args: SubmitArgs | null = null;
  if (!s.contact_id) {
    const answers: Record<string, unknown> = {};
    const hidden: Record<string, string> = {};
    for (const f of allFields(body)) {
      const v = s.values[f.key];
      if (v === undefined) continue;
      if (f.type === "hidden") {
        if (typeof v === "string") hidden[f.id] = v;
      } else answers[f.id] = v;
    }
    const consent = typeof s.consent.given === "boolean" ? { given: s.consent.given } : {};
    const raw: Incoming = { v: 1, version: s.form_version, key: s.idem_key, answers, hidden, consent, ms: 3_600_000, trap: "", today: s.created_at.slice(0, 10) };
    const r = prepareSubmit(body, s.form_version, raw, ctx, { country: s.country });
    if ("errors" in r) return { error: Object.values(r.errors)[0] ?? "Check the answers." };
    if ("error" in r) return { error: r.error };
    if (!r.args.p_contact) return { error: "This fill has no email to make a lead from." };
    args = r.args;
  }
  const { data, error } = await rpc("submission_release", { p_sid: s.id, p_contact: args?.p_contact ?? null, p_consent: args?.p_consent ?? s.consent });
  if (error) return { error: "Try again in a moment." };
  const contact = typeof data === "string" ? data : null;
  if (contact && args) await routeFill(rpc, s.workspace_id, contact, s.id);
  return { contact };
}

/** The key in a fill's PDF copy link: only someone sent it can open that fill's copy. */
export const copyKey = (form: string, sid: string, secret: string) => createHmac("sha256", secret).update(`copy:${form}:${sid}`).digest("base64url").slice(0, 32);
