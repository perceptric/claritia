"use client";

// Share, a page of the form under its own header (docs/forms-guided.md): on the left, where people will see the form
// (Send a link, Put it in a page on your website, Open it as a popup, Print a QR code), then the steps for the one
// picked; on the right, how it looks there. More ways holds the rest: email it from here, a landing page, and the
// form's own HTML and CSS. One black button on each; while the header holds Publish, that one is the black one.

import { useState } from "react";
import type { Op } from "@/lib/forms/ops";
import type { Form } from "@/lib/forms/schema";
import { blankDoc } from "@/lib/pages/blocks";
import { embedSteps, formEmbedCode, overPage, PLATS, type FormEmbed, type FormMode, type Opens, type Plat } from "@/lib/share/embed";
import { viaLink } from "@/lib/share/channels";
import { FieldName } from "../fieldIcons";
import { useQr } from "../QrCode";
import { HueTile } from "../Hue";
import type { Hue } from "@/lib/nav";
import { savePage } from "../pages/data";
import { Select } from "../Select";
import { BuilderPick, CodeBox, SitePreview, useCopied } from "../SharePieces";
import { useLinkBase } from "../views/LinkDomainSettings";
import { Badge, Button, ErrorNote, errorText, invalidate, must, Toggle, useQuery, type ViewProps } from "../ui";
import { ago } from "./formModel";
import { Ic } from "./ic";
import { Menu } from "./Menu";
import { CARD, CROW, Seg, useNote } from "./parts";
import { Tip } from "./tips";
import { EmailPane, HtmlPane, PreviewCard } from "./Share";
import type { FormRow, Kit } from "./shared";

export type Way = "link" | "site" | "popup" | "qr" | "email" | "page" | "code";
type Props = ViewProps & { form: Form; row: FormRow & { kind?: "built" | "captured" }; apply: (ops: Op | Op[], words?: string) => boolean; kit: Kit | null; site: string; /** The way picked, kept by the form so Results can open one. */ way: Way; onWay: (way: Way) => void; /** Changes wait for Publish. */ changed?: boolean; /** The header holds the black button (Publish), so nothing here is black. */ quiet?: boolean };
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
const OPENS: { value: Opens; label: string; hint: string }[] = [
  { value: "click", label: "When they press a button", hint: "Kindest to visitors. They ask for it." },
  { value: "10", label: "After 10 seconds", hint: "Gives people time to read first." },
  { value: "30", label: "After 30 seconds", hint: "For a long page, once someone has read a while." },
  { value: "exit", label: "When they're leaving", hint: "A last chance, as they go to close the page." },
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

type WayRow = { way: Way; icon: string; hue: Hue; title: string; tip: string };
const WAYS: WayRow[] = [
  { way: "link", icon: "link", hue: "lilac", title: "Send a link", tip: "For emails, chats and social posts. No website needed." },
  { way: "site", icon: "globe", hue: "sky", title: "Put it in a page on your website", tip: "People fill it in where they already are." },
  { way: "popup", icon: "popup", hue: "amber", title: "Open it as a popup", tip: "Your page stays the same. The form opens from a button." },
  { way: "qr", icon: "qr", hue: "orange", title: "Print a QR code", tip: "For a front desk, a flyer or a table card." },
];
const MORE: WayRow[] = [
  { way: "email", icon: "mail", hue: "pink", title: "Email it from here", tip: "Send the link, or put the first question in your own email." },
  { way: "page", icon: "layout", hue: "teal", title: "Landing page", tip: "A page for the form, made in Claritia." },
  { way: "code", icon: "code", hue: "gray", title: "HTML and CSS", tip: "For developers who want to style it themselves." },
];

export function SharePage(props: Props) {
  const { sb, row, way, onWay } = props;
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const places = useQuery(`form:${row.id}:places`, async () => {
    try {
      return must(await sb.rpc("form_share_places", { p_form: row.id })) as Places;
    } catch (e) {
      if (missing(e)) return { pages: [], live_on: [] } as Places;
      throw e;
    }
  });
  const more = MORE.filter((x) => x.way !== "code" || props.form.page);
  const shown = [...WAYS, ...more.filter((x) => x.way === way)];
  const pick = (
    <>
      {!row.version ? <Note text="Publish the form first. The link and the code work once it's live." /> : props.changed ? <Note text="Visitors still see the version from before your changes. Press Publish changes when you're ready." /> : null}
      <div>
        <h2 className="m-0 text-[18px] font-bold tracking-[-0.018em] text-ink">Where people will see it</h2>
        <Tip className="mt-[2px]">Pick one. You can use more than one at a time, and Results shows which brings the most answers.</Tip>
      </div>
      <div role="radiogroup" aria-label="Where people will see it" className={`${CARD} shrink-0 overflow-hidden`}>
        {shown.map((x) => (
          <button key={x.way} type="button" role="radio" aria-checked={way === x.way} data-way={x.way} onClick={() => onWay(x.way)} className={`flex w-full items-center gap-[14px] border-t border-line px-[16px] py-[13px] text-left transition-colors duration-[120ms] first:border-t-0 ${way === x.way ? "bg-paper-deep" : "hover:bg-paper"}`}>
            <HueTile hue={x.hue} size={36}>
              <Ic n={x.icon} />
            </HueTile>
            <span className="min-w-0 flex-1">
              <b className="block text-[14px] font-medium text-ink">{x.title}</b>
              <Tip>{x.tip}</Tip>
            </span>
            {way === x.way ? <Ic n="check" s={16} className="text-ink" /> : null}
          </button>
        ))}
      </div>
    </>
  );
  const moreWays = (
    <Button variant="plain" size="sm" className="self-start" aria-haspopup="menu" aria-expanded={!!menu} onClick={(e) => setMenu(menu ? null : e.currentTarget)}>
      <Ic n="more" />
      More ways
    </Button>
  );
  const parts = { ...props, pick, moreWays, places: places.data ?? null };
  return (
    <section aria-label={`Share ${row.name}`} data-share-page={way} className="@container flex min-h-0 min-w-0 flex-1 flex-col">
      {way === "link" ? <LinkWay {...parts} /> : null}
      {way === "site" || way === "popup" ? <CodeWay key={way} {...parts} over={way === "popup"} /> : null}
      {way === "qr" ? <QrWay {...parts} /> : null}
      {way === "email" ? (
        <Split {...parts} side={<ChatCard {...props} />}>
          <EmailPane {...props} />
        </Split>
      ) : null}
      {way === "page" ? <PageWay {...parts} error={places.error ?? ""} /> : null}
      {way === "code" ? (
        <Split {...parts} side={<Preview row={row} o={INLINE} />}>
          <HtmlPane form={props.form} />
        </Split>
      ) : null}
      {menu ? <Menu anchor={menu} width={300} align="left" onClose={() => setMenu(null)} items={more.map((x) => ({ icon: x.icon, label: x.title, note: x.tip, run: () => onWay(x.way) }))} /> : null}
    </section>
  );
}

type Parts = Props & { /** The ways to pick from, over the steps. */ pick: React.ReactNode; moreWays: React.ReactNode; places: Places | null };

/** Something to know before sharing. */
function Note({ text }: { text: string }) {
  return (
    <p data-share-note="" className="m-0 flex items-start gap-[10px] rounded-md bg-paper px-[12px] py-[10px] text-[13px] leading-[1.5] text-body">
      <Ic n="warn" s={16} className="mt-[2px]" />
      <span className="min-w-0">{text}</span>
    </p>
  );
}

/** What to do on the left, how it looks on the right; one under the other where there's no room for both. */
function Split({ side, pick, moreWays, children }: { side: React.ReactNode; pick: React.ReactNode; moreWays: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,440px)_minmax(0,1fr)] grid-rows-[minmax(0,1fr)] @max-[860px]:grid-cols-1 @max-[860px]:grid-rows-none @max-[860px]:overflow-y-auto">
      <div className="flex min-w-0 flex-col gap-4 overflow-y-auto px-5 py-5 @max-[860px]:overflow-visible">
        {pick}
        {children}
        {moreWays}
      </div>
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

/** The link: the address with its ending typed in place, Copy link and Open. */
function LinkLine({ sb, session, ws, row, quiet, onWay }: Props) {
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
    <div className="flex min-w-0 flex-col gap-2">
        <FieldName>Your link</FieldName>
        <div data-share-link={link} className="flex h-9 min-w-0 items-center overflow-hidden rounded-md bg-card shadow-input">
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
        <Tip>You can change the last part to words people will know.</Tip>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <Button variant={quiet ? "ghost" : "primary"} disabled={!row.version} onClick={() => void copy("link", link)}>
            <Ic n={done === "link" ? "check" : "copy"} />
            {done === "link" ? "Copied" : "Copy link"}
          </Button>
          <Button variant="ghost" disabled={!row.version} onClick={() => window.open(link, "_blank", "noopener")}>
            <Ic n="ext" />
            Open it
          </Button>
          <Button variant="ghost" onClick={() => onWay("email")}>
            <Ic n="mail" />
            Email it from here
          </Button>
        </div>
      <ErrorNote message={err || (parts.error ?? "")} onClose={err ? () => setErr("") : undefined} />
      {note.node}
    </div>
  );
}

/** The card the link shows in chats and social posts, edited in place. */
function ChatCard({ session, ws, form, row, apply }: Props) {
  const host = noScheme(origin()).split("/")[0] ?? "";
  return (
    <div className="m-auto flex w-full max-w-[460px] min-w-0 flex-col gap-2">
      <FieldName>Link preview</FieldName>
      <Tip className="mb-1">The card people see when the link is pasted in a chat or a post. Click the picture or the words to change them.</Tip>
      <PreviewCard session={session} ws={ws} form={form} row={row} apply={apply} host={host.toLowerCase()} />
    </div>
  );
}

/** Send a link: the link, beside the card it shows in chats. */
function LinkWay(props: Parts) {
  return (
    <Split {...props} side={<ChatCard {...props} />}>
      <LinkLine {...props} />
    </Split>
  );
}

const QR_STEPS = ["Download the code. PNG suits a document, and SVG stays sharp on a big print.", "Print it at least 3 cm wide, so phones can read it from arm's length.", "Scan it with your own phone before you print the lot."];

/** Print a QR code: the steps with its downloads, beside the code on a card. Always the id link, so a printed code keeps working when the ending changes. */
function QrWay(props: Parts) {
  const { row, form, quiet } = props;
  const qr = useQr(viaLink(`${origin()}/f/${row.id}`, "qr"), row.name);
  return (
    <Split
      {...props}
      side={
        <div className="m-auto flex w-full max-w-[340px] flex-col items-center gap-5 rounded-lg bg-white px-8 py-10 text-center shadow-rest">
          <b className="text-[22px] leading-[1.25] font-bold tracking-[-0.025em] break-words text-black">{form.title || row.name}</b>
          {/* The SVG is made here from the link, never from outside text. */}
          <div role="img" aria-label={`QR code for ${row.name}`} className="size-48 bg-white [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: qr.svg }} />
          <span className="text-[13px] text-black">Scan to open the form</span>
        </div>
      }
    >
      <ErrorNote message={qr.error} />
      <Steps items={QR_STEPS} />
      <div className="flex flex-wrap gap-2">
        <Button variant={quiet ? "ghost" : "primary"} disabled={!qr.svg || !row.version} onClick={() => void qr.png().catch((e) => qr.setError(errorText(e)))}>
          <Ic n="down" />
          Download PNG
        </Button>
        <Button variant="ghost" disabled={!qr.svg || !row.version} onClick={qr.saveSvg}>
          <Ic n="down" />
          Download SVG
        </Button>
      </div>
    </Split>
  );
}

/** Numbered steps. A step can hold what it needs under its words. */
function Steps({ items, under }: { items: string[]; under?: { at: number; node: React.ReactNode } }) {
  return (
    <ol data-embed-steps="" className="m-0 flex list-none flex-col gap-3 p-0">
      {items.map((s, i) => (
        <li key={s} className="flex min-w-0 items-start gap-3 text-[13px] leading-[1.5] text-body">
          <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-paper-deep text-[12px] font-semibold text-ink tabular-nums">{i + 1}</span>
          <span className="flex min-w-0 flex-1 flex-col gap-2">
            <span className="wrap-break-word">{s}</span>
            {under?.at === i ? under.node : null}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** The heights as Select options: "Grows with the form", then fixed pixels. */
const heightOptions = HEIGHTS.map((h) => ({ value: h, label: h ? `${h} px` : "Grows with the form" }));

// The step that pastes the code. Matches "Paste the code." and "Click Enter Code, paste the code and click Update.",
// rejects "Publish the site.".
// https://regex101.com/?regex=paste%20the%20code&flags=i&testString=Click%20Enter%20Code%2C%20paste%20the%20code%20and%20click%20Update.
const PASTES = /paste the code/i;
const TEST_IT = "Open your page and send one test answer. It shows up in Results.";

// Send-button words that say nothing on a button that opens the form.
// Matches "", "Submit", "send", rejects "Book my demo".
// https://regex101.com/?regex=%5E%28submit%7Csend%29%3F%24&flags=i&testString=Submit
const GENERIC = /^(submit|send)?$/i;

/** In a page or as a popup: the website tool, when it opens, the steps with the code in the one that pastes it, and the settings. */
function CodeWay({ over, ...props }: Parts & { over: boolean }) {
  const { row, form, places, quiet } = props;
  const [plat, setPlat] = useState<Plat>("webflow");
  const [o, setO] = useState<FormEmbed>(() => (over ? { mode: "popup", opens: "click", size: "m", text: GENERIC.test(form.submit?.label ?? "") ? "Open the form" : form.submit.label, once: true, phoneFull: true } : INLINE));
  const set = (p: Partial<FormEmbed>) => setO((x) => ({ ...x, ...p }));
  const code = formEmbedCode(origin(), row.id, o);
  const builder = PLATS.find((p) => p.v === plat)?.l ?? "your site";
  const steps = [...embedSteps(plat, overPage(o.mode)), TEST_IT];
  const mail = `mailto:?subject=${encodeURIComponent(`Add the ${row.name} form to our site`)}&body=${encodeURIComponent(
    [`Could you add our ${row.name} form to the site? In ${builder}:`, ...steps.map((s, i) => `${i + 1}. ${s}`), "", "The code:", code].join("\n"),
  )}`;
  const opensOn = o.mode === "popup" || o.mode === "slider";
  const clickOpens = opensOn && (o.opens ?? "click") === "click";
  const textLabel = o.mode === "sidetab" ? "Tab text" : "Button text";
  const opens = OPENS.find((x) => x.value === (o.opens ?? "click"))!;
  return (
    <Split {...props} side={<Preview row={row} o={o} />}>
      <div className="flex min-w-0 flex-col items-start gap-2">
        <FieldName>What you built your website with</FieldName>
        <BuilderPick value={plat} onChange={setPlat} />
      </div>
      {opensOn ? (
        <div className="flex min-w-0 flex-col items-start gap-2">
          <FieldName>When it opens</FieldName>
          <Select<Opens> value={opens.value} ariaLabel="When it opens" down className={SELECT} options={OPENS} onChange={(v) => set({ opens: v })} />
          <Tip>{opens.hint}</Tip>
        </div>
      ) : null}
      <Steps items={steps} under={{ at: Math.max(0, steps.findIndex((s) => PASTES.test(s))), node: <CodeBox code={code} embed wrap primary={!quiet} disabled={!row.version} /> }} />
      <a href={mail} className="press inline-flex h-7 items-center gap-1.5 self-start rounded-sm px-2.5 text-[13px] font-medium text-body hover:bg-hover hover:text-ink">
        <Ic n="mail" />
        Send these steps to a teammate
      </a>
      <div className="flex min-w-0 flex-col gap-2">
        <FieldName>How it looks</FieldName>
        <div className={CARD}>
          {over ? (
            <>
              <Row label="Shows as" tip="A popup covers the page. A slider or a bar leaves more of it in view.">
                <Select<Over> value={o.mode as Over} ariaLabel="Shows as" down align="right" className={SELECT} options={OVER_MODES} onChange={(mode) => set({ mode })} />
              </Row>
              {o.mode === "popup" ? (
                <Row label="Size" tip="How wide it is on a computer.">
                  <Select<"s" | "m" | "l"> value={o.size ?? "m"} ariaLabel="Size" down align="right" className={SELECT} options={SIZES} onChange={(size) => set({ size })} />
                </Row>
              ) : null}
              {clickOpens || o.mode === "sidetab" ? (
                <Row label={textLabel} tip="Say what they get, like Plan your event.">
                  <input value={o.text ?? ""} maxLength={40} aria-label={textLabel} onChange={(e) => set({ text: e.target.value })} className="h-8 w-[180px] min-w-0 rounded-md bg-card px-2.5 text-[13px] text-ink shadow-input outline-none" />
                </Row>
              ) : null}
              <Row label="Full screen on phones" tip="Easier to type in on a small screen.">
                <Toggle label="Full screen on phones" on={o.phoneFull !== false} onChange={(phoneFull) => set({ phoneFull })} />
              </Row>
            </>
          ) : (
            <>
              <Row label="Fit the page width" tip="The form is as wide as the space you put it in.">
                <Toggle label="Fit the page width" on={!o.width} onChange={(fit) => set({ width: fit ? null : FIXED_WIDTH })} />
              </Row>
              <Row label="Clear background" tip="Your page's own color shows behind the form.">
                <Toggle label="Clear background" on={!!o.clear} onChange={(clear) => set({ clear })} />
              </Row>
              <Row label="Height" tip="Growing with the form suits most pages.">
                <Select<number> value={o.height ?? 0} ariaLabel="Height" down align="right" className={SELECT} options={heightOptions} onChange={(h) => set({ height: h || null })} />
              </Row>
            </>
          )}
        </div>
      </div>
      <LiveOn places={places} />
    </Split>
  );
}

/** A setting's row: its label on the left, the control on the right. */
function Row({ label, tip, children }: { label: string; tip: string; children: React.ReactNode }) {
  return (
    <div className={`${CROW} flex-wrap`}>
      <span className="min-w-0 flex-[1_1_160px]">
        <span className="text-[13px] font-medium text-ink">{label}</span>
        <Tip>{tip}</Tip>
      </span>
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
function PageWay({ error, ...props }: Parts & { error: string }) {
  const { session, ws, row, navigate, places, quiet } = props;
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
    <Split {...props} side={<Preview row={row} o={INLINE} />}>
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
