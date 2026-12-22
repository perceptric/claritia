"use client";

// Share, as a page over the form's (docs/forms-redesign-plan.md Part A 4): the link with its ending typed in
// place and Copy link on top, then the tabs. Link: the card the link shows in chats, its QR code and the link in an
// email. Embed: the code for the picked site builder, Fit the page width, Clear background and Height, a preview on a
// computer or a phone, and the pages it was filled on lately. Popup: the same for a form over the page. Landing page: the pages that hold
// the form, and New page. Code: the form's own HTML and CSS, as Form Studio holds it. Copy code is the one black
// button; Send the steps to a teammate writes an email.

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { Op } from "@/lib/forms/ops";
import type { Form } from "@/lib/forms/schema";
import { blankDoc } from "@/lib/pages/blocks";
import { embedSteps, formEmbedCode, overPage, PLATS, type FormEmbed, type FormMode, type Opens, type Plat } from "@/lib/share/embed";
import { viaLink } from "@/lib/share/channels";
import { FieldName } from "../fieldIcons";
import { QrCode } from "../QrCode";
import { savePage } from "../pages/data";
import { Select } from "../Select";
import { Wizard } from "../Wizard";
import { BrowserPicture } from "../WizardPictures";
import { BuilderPick, EmbedSteps, SitePreview, useCopied } from "../SharePieces";
import { useLinkBase } from "../views/LinkDomainSettings";
import { Badge, Button, ErrorNote, errorText, IconButton, invalidate, must, Toggle, useQuery, type ViewProps } from "../ui";
import { ago } from "./formModel";
import { Ic } from "./ic";
import { Seg, useNote } from "./parts";
import { EmailPane, HtmlPane, PreviewCard } from "./Share";
import type { FormRow, Kit } from "./shared";

type Tab = "link" | "embed" | "popup" | "page" | "code";
type Props = ViewProps & { form: Form; row: FormRow & { kind?: "built" | "captured" }; apply: (ops: Op | Op[], words?: string) => boolean; kit: Kit | null; site: string; onClose: () => void };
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
/** The preview's height on a computer and on a phone, and the phone's width, in px. */
const PREVIEW_H = 300;
const PHONE_H = 360;
const PHONE_W = 260;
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
const LABEL = "text-[12px] font-medium text-muted";
const SELECT = "h-8 rounded-sm px-2.5 text-[13px] text-ink shadow-outline hover:bg-paper";

export function ShareDialog(props: Props) {
  const { sb, row, onClose } = props;
  const [tab, setTab] = useState<Tab>("embed");
  const places = useQuery(`form:${row.id}:places`, async () => {
    try {
      return must(await sb.rpc("form_share_places", { p_form: row.id })) as Places;
    } catch (e) {
      if (missing(e)) return { pages: [], live_on: [] } as Places;
      throw e;
    }
  });
  // Embed and Popup: the real preview sits in the stage when there's room for one, else under the settings.
  const coded = tab === "embed" || tab === "popup";
  const real = coded && !!row.version;
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const roomy = useShown(slot);
  return (
    <Wizard
      title={`Share ${row.name}`}
      onClose={onClose}
      size="wide"
      stageLive={real}
      stage={
        real ? (
          <div ref={setSlot} className="flex min-h-0 w-full flex-col justify-center overflow-y-auto p-6" />
        ) : (
          <BrowserPicture url={tab === "link" ? noScheme(`${origin()}/f/${row.id}`) : "yoursite.com"} blank={tab !== "link"} title={row.name} shows={tab === "page" || tab === "embed" ? "embed" : "form"} />
        )
      }
    >
      <div className="flex min-w-0 flex-col gap-4 text-[13px]">
      <LinkLine {...props} />
      {!row.version ? <ErrorNote message="Publish the form first. The link and code work once it's live." /> : null}
      <Seg<Tab>
        label="Share as"
        value={tab}
        onChange={setTab}
        options={[
          { value: "link", label: <><Ic n="link" />Link</> },
          { value: "embed", label: <><Ic n="code" />Embed</> },
          { value: "popup", label: <><Ic n="popup" />Popup</> },
          { value: "page", label: <><Ic n="globe" />Landing page</> },
          ...(props.form.page ? [{ value: "code" as const, label: <><Ic n="code" />Code</> }] : []),
        ]}
      />
      {tab === "link" ? <LinkTab {...props} /> : null}
      {tab === "embed" || tab === "popup" ? <CodeTab key={tab} {...props} slot={roomy ? slot : null} over={tab === "popup"} places={places.data ?? null} /> : null}
      {tab === "page" ? <PageTab {...props} places={places.data ?? null} error={places.error ?? ""} /> : null}
      {tab === "code" ? <HtmlPane form={props.form} /> : null}
      </div>
    </Wizard>
  );
}

/** Whether an element is on screen: the stage hides on a narrow page. */
function useShown(el: HTMLElement | null): boolean {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!el) return;
    const look = () => setShown(el.offsetWidth > 0);
    const watch = new ResizeObserver(look);
    watch.observe(el);
    return () => watch.disconnect();
  }, [el]);
  return !!el && shown;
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
    <>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <div data-share-link={link} className="flex h-8 min-w-0 flex-[1_1_260px] items-center overflow-hidden rounded-md bg-card shadow-input">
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
    </>
  );
}

/** Link: the card the link shows in chats, its QR code, and the link in an email. */
function LinkTab(props: Props) {
  const { session, ws, form, row, apply } = props;
  const host = noScheme(origin()).split("/")[0] ?? "";
  return (
    <>
      <div className="flex min-w-0 flex-wrap items-start gap-4">
        <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-2">
          <FieldName>Link preview</FieldName>
          <PreviewCard session={session} ws={ws} form={form} row={row} apply={apply} host={host.toLowerCase()} />
        </div>
        <div className="flex min-w-0 flex-[0_1_220px] flex-col gap-2">
          <FieldName>QR code</FieldName>
          <div className="flex justify-center rounded-xl bg-paper p-4 shadow-chip">
            <div className="max-w-full min-w-0">
              <QrCode url={viaLink(`${origin()}/f/${row.id}`, "qr")} name={row.name} center />
            </div>
          </div>
        </div>
      </div>
      <EmailPane {...props} />
    </>
  );
}

/** The heights as Select options: "Grows with the form", then fixed pixels. */
const heightOptions = HEIGHTS.map((h) => ({ value: h, label: h ? `${h} px` : "Grows with the form" }));

/** Embed and Popup: the builder, the code, the switches, a preview and where it's live. */
function CodeTab({ row, form, over, places, slot }: Props & { over: boolean; slot: HTMLElement | null; places: Places | null }) {
  const [plat, setPlat] = useState<Plat>("webflow");
  const [o, setO] = useState<FormEmbed>(() => (over ? { mode: "popup", opens: "click", size: "m", text: form.submit?.label || "Open the form", once: true, phoneFull: true } : { mode: "inline", width: null, height: null, clear: false }));
  const set = (p: Partial<FormEmbed>) => setO((x) => ({ ...x, ...p }));
  const [phone, setPhone] = useState(false);
  const [steps, setSteps] = useState(false);
  const { done, copy } = useCopied();
  const code = formEmbedCode(origin(), row.id, o);
  // The preview: the same code with the form in demo (it sends nothing), a popup or slider open to be seen.
  const shownCode = formEmbedCode(origin(), row.id, { ...o, opens: "click", once: false }).replace("<claritia-form ", "<claritia-form demo ");
  const opener = o.mode === "popup" || o.mode === "slider" ? `var f=document.querySelector("claritia-form");f&&f.open&&f.open();` : "";
  const builder = PLATS.find((p) => p.v === plat)?.l ?? "your site";
  const mail = `mailto:?subject=${encodeURIComponent(`Add the ${row.name} form to our site`)}&body=${encodeURIComponent(
    [`Could you add our ${row.name} form to the site? In ${builder}:`, ...embedSteps(plat, overPage(o.mode)).map((s, i) => `${i + 1}. ${s}`), "", "The code:", code].join("\n"),
  )}`;
  const clickOpens = (o.mode === "popup" || o.mode === "slider") && (o.opens ?? "click") === "click";
  const preview = (
    <div data-share-preview={phone ? "phone" : "desktop"} className={`flex min-w-0 flex-col gap-2 rounded-xl p-3 ${slot ? "w-full" : "flex-[1_1_260px] bg-paper shadow-chip"}`}>
      <div className="flex items-center gap-1">
        <FieldName className="flex-1">Preview</FieldName>
        <IconButton label="On a computer" aria-pressed={!phone} className={phone ? "" : "bg-hover text-ink"} onClick={() => setPhone(false)}>
          <Ic n="monitor" />
        </IconButton>
        <IconButton label="On a phone" aria-pressed={phone} className={phone ? "bg-hover text-ink" : ""} onClick={() => setPhone(true)}>
          <Ic n="phone" />
        </IconButton>
      </div>
      {row.version ? (
        <div className={phone ? "mx-auto w-full max-w-[260px]" : "w-full"} style={phone ? { maxWidth: PHONE_W } : undefined}>
          <SitePreview key={`${phone}:${o.mode}:${o.size}:${o.clear}:${o.width}:${o.height}`} code={shownCode} after={opener} label="How it looks on a site" height={phone ? PHONE_H : PREVIEW_H} />
        </div>
      ) : (
        <span className="py-6 text-center text-[13px] text-muted">Shows once the form is live</span>
      )}
    </div>
  );
  return (
    <>
      {slot ? createPortal(preview, slot) : null}
      <div className="flex min-w-0 flex-wrap items-start gap-4">
        <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <FieldName>Paste where the form goes</FieldName>
            <span className="flex-1" />
            <BuilderPick value={plat} onChange={setPlat} />
          </div>
          <pre data-embed-code="" className="m-0 max-h-[180px] overflow-auto rounded-[10px] bg-paper px-3 py-2.5 font-mono text-[12px] leading-[18px] break-all whitespace-pre-wrap text-body shadow-chip">
            {code}
          </pre>
          <div className="flex flex-col gap-1">
            {over ? (
              <>
                <Row label="Shows as">
                  <Select<Over> value={o.mode as Over} ariaLabel="Shows as" down align="right" className={SELECT} options={OVER_MODES} onChange={(mode) => set({ mode })} />
                </Row>
                {o.mode === "popup" || o.mode === "slider" ? (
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
                  <Row label={o.mode === "sidetab" ? "Tab text" : "Button text"}>
                    <input value={o.text ?? ""} maxLength={40} aria-label={o.mode === "sidetab" ? "Tab text" : "Button text"} onChange={(e) => set({ text: e.target.value })} className="h-8 w-[180px] min-w-0 rounded-md bg-card px-2.5 text-[13px] text-ink shadow-input outline-none" />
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
        </div>
        {slot || !row.version ? null : preview}
      </div>
      {steps ? <EmbedSteps plat={plat} over={overPage(o.mode)} /> : null}
      <LiveOn places={places} />
      <div className="-mx-5 -mb-5 flex flex-wrap items-center gap-2 border-t border-line px-5 py-3">
        <a href={mail} className="press inline-flex h-8 items-center gap-1.5 rounded-sm px-3 text-[13px] font-medium text-body hover:bg-hover hover:text-ink">
          <Ic n="mail" />
          Send the steps to a teammate
        </a>
        <Button variant="plain" aria-expanded={steps} onClick={() => setSteps(!steps)}>
          <Ic n="steps" />
          {steps ? "Hide the steps" : `Steps for ${builder}`}
        </Button>
        <span className="flex-1" />
        <Button disabled={!row.version} onClick={() => void copy("code", code)}>
          <Ic n={done === "code" ? "check" : "copy"} />
          {done === "code" ? "Copied" : "Copy code"}
        </Button>
      </div>
    </>
  );
}

/** A setting's row: its label on the left, the control on the right. */
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-9 min-w-0 flex-wrap items-center gap-2">
      <span className="min-w-0 flex-1 text-[13px] text-ink">{label}</span>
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
function PageTab({ session, ws, row, navigate, places, error }: Props & { places: Places | null; error: string }) {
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
    <>
      <ErrorNote message={err || error} />
      {pages.length ? (
        <div className="flex flex-col overflow-hidden rounded-xl bg-card shadow-rest">
          {pages.map((p) => (
            <div key={p.id} data-landing-page={p.name} className="flex min-h-12 min-w-0 flex-wrap items-center gap-x-3 gap-y-1 border-t border-line-light px-3 py-2 first:border-t-0">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-paper-deep text-body">
                <Ic n="globe" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <b className="text-[13px] font-medium break-words text-ink">{p.name}</b>
                <span title={`/l/${p.slug}`} className="truncate text-[12px] text-muted">{`/l/${p.slug}`}</span>
              </span>
              <Badge tone={p.status === "live" ? "green" : "gray"} dot>
                {p.status === "live" ? "Live" : "Draft"}
              </Badge>
              <span className="text-[12px] text-muted tabular-nums">{`${p.signups.toLocaleString("en-US")} ${p.signups === 1 ? "sign-up" : "sign-ups"}`}</span>
              <Button variant="ghost" size="sm" onClick={() => navigate("pages", p.id)}>
                Open
              </Button>
            </div>
          ))}
        </div>
      ) : (
        <p className="m-0 py-2 text-[13px] text-muted">{places ? "No landing page holds this form yet." : ""}</p>
      )}
      <div className="-mx-5 -mb-5 flex flex-wrap items-center gap-2 border-t border-line px-5 py-3">
        <span className="flex-1" />
        <Button busy={busy} onClick={() => void create()}>
          <Ic n="plus" />
          New page
        </Button>
      </div>
    </>
  );
}
