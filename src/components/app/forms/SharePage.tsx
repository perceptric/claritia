"use client";

// Share, a page of the form under its own header (docs/forms-tidy.md): one line with the ways to share it and its
// link, then what to do on the left and how it looks on the right, which stays put from one way to the next. Embed:
// the code for the picked site builder, its steps, Fit the page width, Clear background and Height, and the pages the
// form was filled on lately. Popup: the same for a form over the page. Link: the link in an email, beside the card it
// shows in chats and its QR code. Landing page: the pages that hold the form, and New page. HTML: the form's own code.
// One black button on each: Copy code, Send or New page. While the header holds Publish, that one is the black one.

import { useState } from "react";
import type { Op } from "@/lib/forms/ops";
import type { Form } from "@/lib/forms/schema";
import { blankDoc } from "@/lib/pages/blocks";
import { embedSteps, formEmbedCode, overPage, PLATS, type FormEmbed, type FormMode, type Opens, type Plat } from "@/lib/share/embed";
import { viaLink } from "@/lib/share/channels";
import { FieldName } from "../fieldIcons";
import { QrCode } from "../QrCode";
import { savePage } from "../pages/data";
import { Select } from "../Select";
import { BuilderPick, CodeBox, EmbedSteps, SitePreview, useCopied } from "../SharePieces";
import { useLinkBase } from "../views/LinkDomainSettings";
import { Badge, Button, ErrorNote, errorText, invalidate, must, Toggle, useQuery, type ViewProps } from "../ui";
import { ago } from "./formModel";
import { Ic } from "./ic";
import { CARD, CROW, RowText, Seg, useNote } from "./parts";
import { EmailPane, HtmlPane, PreviewCard } from "./Share";
import type { FormRow, Kit } from "./shared";

type Tab = "link" | "embed" | "popup" | "page" | "code";
type Props = ViewProps & { form: Form; row: FormRow & { kind?: "built" | "captured" }; apply: (ops: Op | Op[], words?: string) => boolean; kit: Kit | null; site: string; /** The header holds the black button (Publish), so nothing here is black. */ quiet?: boolean };
type LinkParts = { ws: string; slug: string | null };
type Places = { pages: { id: string; name: string; slug: string; status: "draft" | "live"; signups: number }[]; live_on: { page: string; url: string; way: string; at: string; fills: number }[] };
type Over = Exclude<FormMode, "inline" | "full">;

/** The heights an embedded form can take: grows with the form (0), or a fixed number of pixels. */
const HEIGHT_S = 400;
const HEIGHT_M = 600;
const HEIGHT_L = 800;
const HEIGHTS = [0, HEIGHT_S, HEIGHT_M, HEIGHT_L] as const;
/** A form that doesn't fit the page width is this wide, in px. */
const FIXED_WIDTH = 640;
/** The phone's width in the preview, in px. */
const PHONE_W = 340;
/** How many pages Live on shows. */
const LIVE_ON_MAX = 3;
const OVER_MODES: { value: Over; label: string }[] = [
  { value: "popup", label: "Popup" },
  { value: "slider", label: "Slider" },
  { value: "popover", label: "Corner button" },
  { value: "sidetab", label: "Side tab" },
  { value: "sticky", label: "Sticky bar" },
];
const OPENS: { value: Opens; label: string }[] = [
  { value: "click", label: "On click" },
  { value: "10", label: "After 10 seconds" },
  { value: "30", label: "After 30 seconds" },
  { value: "exit", label: "When leaving" },
];
const SIZES: { value: "s" | "m" | "l"; label: string }[] = [
  { value: "s", label: "Small" },
  { value: "m", label: "Medium" },
  { value: "l", label: "Large" },
];
const origin = () => (typeof window === "undefined" ? "" : window.location.origin);
// The scheme at the start of an address. Matches "https://" in "https://acme.com/demo", rejects "acme.com/demo".
// https://regex101.com/?regex=%5Ehttps%3F%3A%5C%2F%5C%2F&testString=https%3A%2F%2Facme.com%2Fdemo
const SCHEME = /^https?:\/\//;
const noScheme = (url: string) => url.replace(SCHEME, "");
// Dashes at either end of an ending. Matches "-" in "-demo-", rejects "demo-request" (no dash at an end).
// https://regex101.com/?regex=%5E-%2B%7C-%2B%24&flags=g&testString=-demo-
const END_DASHES = /^-+|-+$/g;
// Anything but a lowercase letter, digit or dash. Matches " " in "demo request", rejects "demo-request".
// https://regex101.com/?regex=%5B%5Ea-z0-9-%5D&flags=g&testString=demo%20request
const NOT_SLUG = /[^a-z0-9-]/g;
/** A form's name as a link ending, for the empty box: "Demo request" as "demo-request". */
const slugOf = (name: string) => name.toLowerCase().replace(NOT_SLUG, "-").replace(END_DASHES, "") || "your-form";
/** A database piece that isn't there yet (a migration not run): its part of the dialog hides. */
const MISSING = ["schema cache", "could not find the function", "does not exist", "PGRST20"];
const missing = (e: unknown) => MISSING.some((w) => errorText(e).toLowerCase().includes(w.toLowerCase()));
const SELECT = "h-8 rounded-sm px-2.5 text-[13px] text-ink shadow-outline hover:bg-paper";

export function SharePage(props: Props) {
  const { sb, row } = props;
  const [tab, setTab] = useState<Tab>("embed");
  const places = useQuery(`form:${row.id}:places`, async () => {
    try {
      return must(await sb.rpc("form_share_places", { p_form: row.id })) as Places;
    } catch (e) {
      if (missing(e)) return { pages: [], live_on: [] } as Places;
      throw e;
    }
  });
  return (
    <section aria-label={`Share ${row.name}`} data-share-page="" className="@container flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
        <Seg<Tab>
          label="Share as"
          value={tab}
          onChange={setTab}
          options={[
            { value: "embed", label: <><Ic n="layout" />Embed</> },
            { value: "popup", label: <><Ic n="popup" />Popup</> },
            { value: "link", label: <><Ic n="link" />Link</> },
            { value: "page", label: <><Ic n="globe" />Landing page</> },
            ...(props.form.page ? [{ value: "code" as const, label: <><Ic n="code" />HTML</> }] : []),
          ]}
        />
        <span className="flex-1" />
        <LinkLine {...props} />
      </div>
      {!row.version ? (
        <div className="shrink-0 px-4 pt-3">
          <ErrorNote message="Publish the form first. The link and code work once it's live." />
        </div>
      ) : null}
      {tab === "embed" || tab === "popup" ? <CodeTab key={tab} {...props} over={tab === "popup"} places={places.data ?? null} /> : null}
      {tab === "link" ? <LinkTab {...props} /> : null}
      {tab === "page" ? <PageTab {...props} places={places.data ?? null} error={places.error ?? ""} /> : null}
      {tab === "code" ? <Split side={<Preview row={row} o={INLINE} />}><HtmlPane form={props.form} /></Split> : null}
    </section>
  );
}

/** What to do on the left, how it looks on the right; one under the other where there's no room for both. */
function Split({ side, children }: { side: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,440px)_minmax(0,1fr)] grid-rows-[minmax(0,1fr)] @max-[860px]:grid-cols-1 @max-[860px]:grid-rows-none @max-[860px]:overflow-y-auto">
      <div className="flex min-w-0 flex-col gap-4 overflow-y-auto p-4 @max-[860px]:overflow-visible">{children}</div>
      <div data-share-stage="" className="flex min-w-0 flex-col overflow-y-auto border-l border-line bg-paper p-4 @max-[860px]:min-h-[480px] @max-[860px]:border-t @max-[860px]:border-l-0">
        {side}
      </div>
    </div>
  );
}

/** A form in the page, as wide as it, with nothing else set. */
const INLINE: FormEmbed = { mode: "inline", width: null, height: null, clear: false };

/** The real form on a sample page, on a computer or a phone. It's in demo, so it sends nothing. */
function Preview({ row, o }: { row: Props["row"]; o: FormEmbed }) {
  const [phone, setPhone] = useState(false);
  // A popup or slider is open, to be seen.
  const code = formEmbedCode(origin(), row.id, { ...o, opens: "click", once: false }).replace("<claritia-form ", "<claritia-form demo ");
  const opener = o.mode === "popup" || o.mode === "slider" ? `var f=document.querySelector("claritia-form");f&&f.open&&f.open();` : "";
  if (!row.version) return <span className="m-auto text-[13px] text-muted">Shows once the form is live</span>;
  return (
    <div data-share-preview={phone ? "phone" : "desktop"} className="flex min-h-0 min-w-0 flex-1 flex-col items-center gap-3">
      <Seg<"desktop" | "phone">
        icons
        label="Preview on"
        value={phone ? "phone" : "desktop"}
        onChange={(v) => setPhone(v === "phone")}
        options={[
          { value: "desktop", title: "On a computer", label: <Ic n="monitor" /> },
          { value: "phone", title: "On a phone", label: <Ic n="phone" /> },
        ]}
      />
      <div className="flex min-h-[380px] w-full flex-1 flex-col" style={phone ? { maxWidth: PHONE_W } : undefined}>
        <SitePreview key={`${phone}:${o.mode}:${o.size}:${o.clear}:${o.width}:${o.height}`} code={code} after={opener} label="How it looks on a site" fill />
      </div>
    </div>
  );
}

/** The link on top: the address with its ending typed in place, and Copy link. */
function LinkLine({ sb, session, ws, row }: Props) {
  const note = useNote();
  const host = noScheme(origin());
  const idLink = `${origin()}/f/${row.id}`;
  // The link's ending (117): /f/<workspace>/<ending>; the id link always keeps working. Before 117, no ending.
  const parts = useQuery(`form:${row.id}:link`, async () => {
    try {
      return must(await sb.rpc("form_link", { p_form: row.id })) as LinkParts;
    } catch (e) {
      if (missing(e)) return null;
      throw e;
    }
  });
  const base = useLinkBase(session, ws.id);
  const cur = parts.data?.slug ?? "";
  const [typed, setTyped] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const { done, copy } = useCopied();
  const prefix = base ? `${noScheme(base)}/` : `${host}/f/${parts.data?.ws ?? ""}/`;
  const own = cur ? `${base ?? `${origin()}/f/${parts.data?.ws ?? ""}`}/${cur}` : "";
  const link = own || idLink;
  const shown = typed ?? cur;
  const save = async () => {
    if (typed === null || typed === cur) return setTyped(null);
    setErr("");
    try {
      const r = must(await sb.rpc("form_set_slug", { p_form: row.id, p_slug: typed.trim().replace(END_DASHES, "") })) as LinkParts;
      parts.set(r);
      setTyped(null);
      note.show(r.slug ? "Link ending saved" : "Link ending removed");
    } catch (e) {
      setErr(errorText(e));
    }
  };
  return (
    <div className="flex min-w-0 flex-[0_1_460px] flex-col gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <div data-share-link={link} className="flex h-8 min-w-0 flex-1 items-center overflow-hidden rounded-md bg-card shadow-input">
          {parts.data ? (
            <>
              <span title={prefix} className="max-w-[60%] shrink-0 truncate pl-2.5 text-[13px] text-muted">
                {prefix}
              </span>
              <input
                aria-label="Link ending"
                value={shown}
                placeholder={slugOf(row.name)}
                maxLength={50}
                onChange={(e) => setTyped(e.target.value.toLowerCase().replace(NOT_SLUG, "-"))}
                onBlur={() => void save()}
                onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                className="h-full min-w-[60px] flex-1 bg-transparent pr-2.5 text-[13px] text-ink outline-none placeholder:text-faint"
              />
            </>
          ) : (
            <span title={idLink} className="min-w-0 flex-1 truncate px-2.5 text-[13px] text-ink">
              {noScheme(idLink)}
            </span>
          )}
        </div>
        <Button variant="ghost" disabled={!row.version} onClick={() => void copy("link", link)}>
          <Ic n={done === "link" ? "check" : "copy"} />
          {done === "link" ? "Copied" : "Copy link"}
        </Button>
      </div>
      <ErrorNote message={err || (parts.error ?? "")} onClose={err ? () => setErr("") : undefined} />
      {note.node}
    </div>
  );
}

/** Link: the link in an email, beside the card it shows in chats and its QR code. */
function LinkTab(props: Props) {
  const { session, ws, form, row, apply } = props;
  const host = noScheme(origin()).split("/")[0] ?? "";
  return (
    <Split
      side={
        <div className="m-auto flex w-full max-w-[460px] min-w-0 flex-col gap-4">
          <FieldName>Link preview</FieldName>
          <PreviewCard session={session} ws={ws} form={form} row={row} apply={apply} host={host.toLowerCase()} />
          <FieldName>QR code</FieldName>
          <div className={`${CARD} flex min-w-0 justify-center p-4`}>
            <QrCode url={viaLink(`${origin()}/f/${row.id}`, "qr")} name={row.name} center />
          </div>
        </div>
      }
    >
      <EmailPane {...props} />
    </Split>
  );
}

/** The heights as Select options: "Grows with the form", then fixed pixels. */
const heightOptions = HEIGHTS.map((h) => ({ value: h, label: h ? `${h} px` : "Grows with the form" }));

/** Embed and Popup: the code for the site builder, its steps, the settings, and where it's live. */
function CodeTab({ row, form, over, places, quiet }: Props & { over: boolean; places: Places | null }) {
  const [plat, setPlat] = useState<Plat>("webflow");
  const [o, setO] = useState<FormEmbed>(() => (over ? { mode: "popup", opens: "click", size: "m", text: form.submit?.label || "Open the form", once: true, phoneFull: true } : INLINE));
  const set = (p: Partial<FormEmbed>) => setO((x) => ({ ...x, ...p }));
  const [steps, setSteps] = useState(false);
  const code = formEmbedCode(origin(), row.id, o);
  const builder = PLATS.find((p) => p.v === plat)?.l ?? "your site";
  const mail = `mailto:?subject=${encodeURIComponent(`Add the ${row.name} form to our site`)}&body=${encodeURIComponent(
    [`Could you add our ${row.name} form to the site? In ${builder}:`, ...embedSteps(plat, overPage(o.mode)).map((s, i) => `${i + 1}. ${s}`), "", "The code:", code].join("\n"),
  )}`;
  const opensOn = o.mode === "popup" || o.mode === "slider";
  const clickOpens = opensOn && (o.opens ?? "click") === "click";
  const textLabel = o.mode === "sidetab" ? "Tab text" : "Button text";
  return (
    <Split side={<Preview row={row} o={o} />}>
      <div className="flex min-w-0 flex-col gap-2">
        <CodeBox code={code} embed wrap primary={!quiet} disabled={!row.version} bar={<BuilderPick value={plat} onChange={setPlat} />} />
        <div className="flex min-w-0 flex-wrap items-center gap-1">
          <Button variant="plain" size="sm" aria-expanded={steps} onClick={() => setSteps(!steps)}>
            <Ic n="steps" />
            {steps ? "Hide the steps" : `Steps for ${builder}`}
          </Button>
          <a href={mail} className="press inline-flex h-7 items-center gap-1.5 rounded-sm px-2.5 text-[13px] font-medium text-body hover:bg-hover hover:text-ink">
            <Ic n="mail" />
            Send to a teammate
          </a>
        </div>
        {steps ? <EmbedSteps plat={plat} over={overPage(o.mode)} /> : null}
      </div>
      <div className={CARD}>
        {over ? (
          <>
            <Row label="Shows as">
              <Select<Over> value={o.mode as Over} ariaLabel="Shows as" down align="right" className={SELECT} options={OVER_MODES} onChange={(mode) => set({ mode })} />
            </Row>
            {opensOn ? (
              <Row label="Opens">
                <Select<Opens> value={o.opens ?? "click"} ariaLabel="Opens" down align="right" className={SELECT} options={OPENS} onChange={(opens) => set({ opens })} />
              </Row>
            ) : null}
            {o.mode === "popup" ? (
              <Row label="Size">
                <Select<"s" | "m" | "l"> value={o.size ?? "m"} ariaLabel="Size" down align="right" className={SELECT} options={SIZES} onChange={(size) => set({ size })} />
              </Row>
            ) : null}
            {clickOpens || o.mode === "sidetab" ? (
              <Row label={textLabel}>
                <input value={o.text ?? ""} maxLength={40} aria-label={textLabel} onChange={(e) => set({ text: e.target.value })} className="h-8 w-[180px] min-w-0 rounded-md bg-card px-2.5 text-[13px] text-ink shadow-input outline-none" />
              </Row>
            ) : null}
            <Row label="Full screen on phones">
              <Toggle label="Full screen on phones" on={o.phoneFull !== false} onChange={(phoneFull) => set({ phoneFull })} />
            </Row>
          </>
        ) : (
          <>
            <Row label="Fit the page width">
              <Toggle label="Fit the page width" on={!o.width} onChange={(fit) => set({ width: fit ? null : FIXED_WIDTH })} />
            </Row>
            <Row label="Clear background">
              <Toggle label="Clear background" on={!!o.clear} onChange={(clear) => set({ clear })} />
            </Row>
            <Row label="Height">
              <Select<number> value={o.height ?? 0} ariaLabel="Height" down align="right" className={SELECT} options={heightOptions} onChange={(h) => set({ height: h || null })} />
            </Row>
          </>
        )}
      </div>
      <LiveOn places={places} />
    </Split>
  );
}

/** A setting's row: its label on the left, the control on the right. */
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className={CROW}>
      <RowText title={label} />
      {children}
    </div>
  );
}

/** The pages the form was filled on lately, each with when it was last seen. */
function LiveOn({ places }: { places: Places | null }) {
  const pages = (places?.live_on ?? []).slice(0, LIVE_ON_MAX);
  if (!pages.length) return null;
  return (
    <div data-live-on="" className="flex min-w-0 flex-wrap items-center gap-2">
      <FieldName>Live on</FieldName>
      {pages.map((p) => (
        <span key={p.page} className="inline-flex min-w-0 items-center gap-2">
          <span title={p.url} className="inline-flex max-w-[260px] min-w-0 items-center gap-1 rounded-sm bg-paper-deep px-1.5 py-0.5 text-[12px] text-body">
            <Ic n="check" s={12} />
            <span className="min-w-0 truncate">{p.page}</span>
          </span>
          <span className="text-[12px] text-faint">{`Seen ${ago(p.at).toLowerCase()}`}</span>
        </span>
      ))}
    </div>
  );
}

/** Landing page: the pages that hold the form, and New page (a page with this form on it). */
function PageTab({ session, ws, row, navigate, places, error, quiet }: Props & { places: Places | null; error: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const pages = places?.pages ?? [];
  const create = async () => {
    setBusy(true);
    setErr("");
    try {
      const doc = blankDoc();
      const blocks = doc.blocks.map((b) => {
        if (b.type === "form") return { ...b, heading: row.name, formId: row.id };
        if (b.type === "hero") return { ...b, heading: row.name };
        return b;
      });
      const saved = await savePage(session, ws.id, { id: null, name: row.name, slug: "", doc: { ...doc, blocks } });
      invalidate("landing_pages");
      navigate("pages", saved.id);
    } catch (e) {
      setErr(errorText(e));
      setBusy(false);
    }
  };
  return (
    <Split side={<Preview row={row} o={INLINE} />}>
      <ErrorNote message={err || error} />
      {pages.length ? (
        <div className={CARD}>
          {pages.map((p) => (
            <button key={p.id} type="button" data-landing-page={p.name} aria-label={`Open ${p.name}`} onClick={() => navigate("pages", p.id)} className={`${CROW} w-full flex-wrap text-left first:rounded-t-[10px] last:rounded-b-[10px] hover:bg-paper`}>
              <span className="flex min-w-0 flex-1 flex-col">
                <b className="text-[13px] font-medium break-words text-ink">{p.name}</b>
                <span title={`/l/${p.slug}`} className="truncate text-[12px] text-muted">{`/l/${p.slug}`}</span>
              </span>
              <span className="text-[13px] text-muted tabular-nums">{`${p.signups.toLocaleString("en-US")} ${p.signups === 1 ? "sign-up" : "sign-ups"}`}</span>
              <Badge tone={p.status === "live" ? "green" : "gray"} dot>
                {p.status === "live" ? "Live" : "Draft"}
              </Badge>
            </button>
          ))}
        </div>
      ) : places ? (
        <p className="m-0 text-[13px] text-muted">No landing page holds this form yet.</p>
      ) : null}
      <Button variant={quiet ? "ghost" : "primary"} className="self-start" busy={busy} onClick={() => void create()}>
        <Ic n="plus" />
        New page
      </Button>
    </Split>
  );
}
