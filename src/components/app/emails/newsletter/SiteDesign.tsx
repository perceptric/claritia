"use client";

// Website › Design (docs/transactional-newsletter-v4-plan.md K12, docs/v4-kd.md): the theme, four colors from the
// color picker, the font pair, logo and cover, Custom CSS (Pro), the menu and the featured post, with a preview of the
// home page in light and dark. The colors and fonts are the owner's, for their own site.

import { useMemo, useRef, useState } from "react";
import { UserError } from "@/lib/errors";
import { COLOR_KEYS, COLOR_LABEL, CSS_MAX, cleanColors, cleanCss, fontFaces, FONT_PAIRS, headingStack, MENU_LABEL_MAX, MENU_MAX, THEMES, URL_MAX, type MenuItem, type SiteColors, type Theme } from "@/lib/newsletters/site";
import { readSite, siteHome } from "@/lib/newsletters/siteRender";
import { Lock, Plus, Upload, X } from "../../../Icons";
import { Select } from "../../Select";
import { toast } from "../../Toaster";
import { Badge, Button, ErrorNote, errorText, Input, invalidate, must, Segmented, useQuery } from "../../ui";
import { LogoUpload, TEXTAREA } from "../Newsletters";
import { Card, origin } from "../newsletterParts";
import { postsKey, type PostRow } from "./data";
import { ColorPick } from "./ColorPick";
import type { ShellProps } from "./Shell";

export type SitePage = { id: string; slug: string; title: string; seo: Record<string, string>; updated_at: string };
export type SiteCategoryRow = { id: string; slug: string; name: string; posts: number };
export type SiteRead = {
  theme: Theme;
  colors: SiteColors;
  fonts: string;
  css: string;
  menu: MenuItem[];
  logo_url: string | null;
  cover_url: string | null;
  featured_email_id: string | null;
  pro: boolean;
  domain: string | null;
  domain_status: "none" | "pending" | "verified" | "failed";
  domain_added_at: string | null;
  domain_checked_at: string | null;
  pages: SitePage[];
  categories: SiteCategoryRow[];
};

export const siteKey = (t: string) => `publication_site:${t}`;
export const useSite = ({ sb, pub }: Pick<ShellProps, "sb" | "pub">) => useQuery(siteKey(pub.topic_id), async () => must(await sb.rpc("publication_site", { p_topic: pub.topic_id })) as SiteRead);
export const usePosts = ({ sb, pub }: Pick<ShellProps, "sb" | "pub">) => useQuery(postsKey(pub.topic_id), async () => (must(await sb.rpc("publication_posts", { p_topic: pub.topic_id })) ?? []) as PostRow[]);

type Look = { theme: Theme; colors: SiteColors; fonts: string; css: string; logo_url: string; cover_url: string };
type Mode = "light" | "dark";
const DARK_RULE = "@media (prefers-color-scheme:dark){";
const MODE_RULE: Record<Mode, string> = { light: "@media not all{", dark: "@media all{" };
const PREVIEW_POSTS = 6;
const COVER_TYPE = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);

export function SiteDesign(props: ShellProps & { site: SiteRead; onSaved: () => void }) {
  const { sb, session, ws, pub, site } = props;
  const posts = usePosts(props);
  const [look, setLook] = useState<Look>({ theme: site.theme, colors: cleanColors(site.colors), fonts: site.fonts, css: site.css ?? "", logo_url: site.logo_url ?? "", cover_url: site.cover_url ?? "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<Mode>("light");
  const set = <K extends keyof Look>(k: K, v: Look[K]) => setLook((o) => ({ ...o, [k]: v }));
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const values = { theme: look.theme, colors: look.colors, fonts: look.fonts, logo_url: look.logo_url, cover_url: look.cover_url, ...(site.pro || !look.css ? { css: cleanCss(look.css) } : {}) };
      must(await sb.rpc("publication_site_save", { p_topic: pub.topic_id, p_values: values }));
      props.onSaved();
      toast("Saved");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const live = (posts.data ?? []).filter((p) => p.state === "published");
  const html = useMemo(() => {
    const draft = readSite({ ...site, ...look, featured: site.featured_email_id, posts: {} });
    const issues = live.slice(0, PREVIEW_POSTS).map((p) => ({ id: p.id, subject: p.subject || "Untitled", preheader: p.preheader, at: p.at ?? p.updated_at }));
    const out = siteHome(origin(), { slug: pub.slug, name: pub.name, description: pub.description, logo_url: look.logo_url || null, rss_on: pub.rss_on }, draft, issues);
    return out.split(DARK_RULE).join(MODE_RULE[mode]);
  }, [site, look, live, pub, mode]);
  return (
    <>
      <Card title="Look" aside={<Button size="sm" busy={busy} onClick={() => void save()}>Save</Button>}>
        <ErrorNote message={error} onClose={() => setError("")} />
        <Part title="Theme">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {THEMES.map((t) => (
              <Tile key={t.id} on={look.theme === t.id} label={t.label} onClick={() => set("theme", t.id)}>
                <ThemeSketch theme={t.id} />
              </Tile>
            ))}
          </div>
        </Part>
        <Part title="Colors">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {COLOR_KEYS.map((k) => (
              <ColorPick key={k} label={COLOR_LABEL[k]} value={look.colors[k]} onChange={(v) => set("colors", cleanColors({ ...look.colors, [k]: v }))} />
            ))}
          </div>
        </Part>
        <Part title="Fonts">
          <style>{FONT_PAIRS.map((p) => fontFaces(p, "")).join("")}</style>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
            {FONT_PAIRS.map((p) => (
              <Tile key={p.id} on={look.fonts === p.id} label={p.label} onClick={() => set("fonts", p.id)}>
                <span className="text-[22px] leading-none text-ink" style={{ fontFamily: headingStack(p) }}>
                  Aa
                </span>
              </Tile>
            ))}
          </div>
        </Part>
        <Part title="Logo">
          <LogoUpload session={session} ws={ws.id} value={look.logo_url} name={pub.name} onChange={(u) => set("logo_url", u)} onError={setError} />
        </Part>
        <Part title="Cover">
          <CoverUpload {...props} value={look.cover_url} onChange={(u) => set("cover_url", u)} onError={setError} />
        </Part>
        <Part title="Custom CSS" aside={site.pro ? null : <Badge tone="violet"><Lock size={11} /> Pro</Badge>}>
          <textarea value={look.css} disabled={!site.pro} maxLength={CSS_MAX} rows={5} spellCheck={false} aria-label="Custom CSS" placeholder=".s-hero h1 { letter-spacing: -0.03em; }" onChange={(e) => set("css", e.target.value)} className={`${TEXTAREA} font-mono text-[12.5px] disabled:opacity-60`} />
        </Part>
      </Card>
      <Card title="Preview" aside={<Segmented size="sm" value={mode} options={[{ value: "light", label: "Light" }, { value: "dark", label: "Dark" }]} onChange={setMode} label="Preview" />}>
        <iframe title="Home page preview" sandbox="" srcDoc={html} className="h-[520px] w-full rounded-lg bg-card shadow-chip" />
      </Card>
      <MenuCard {...props} />
      <FeaturedCard {...props} posts={live} />
    </>
  );
}

function Part({ title, aside, children }: { title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-2.5 border-t border-line pt-4 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-[12.5px] font-medium text-body">{title}</h4>
        {aside}
      </div>
      {children}
    </section>
  );
}

function Tile({ on, label, onClick, children }: { on: boolean; label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`flex min-w-0 flex-col items-center gap-2 rounded-lg bg-card p-2.5 text-[12.5px] font-medium focus-visible:shadow-focus focus-visible:outline-none ${on ? "text-ink shadow-[inset_0_0_0_2px_var(--color-signal)]" : "text-muted shadow-chip hover:text-ink"}`}
    >
      <span className="grid h-14 w-full place-items-center rounded-md bg-paper">{children}</span>
      <span className="break-words">{label}</span>
    </button>
  );
}

const THEME_ROWS: Record<Theme, string[]> = {
  letter: ["w-[60%]", "w-[80%]", "w-[70%]"],
  magazine: ["w-[45%]", "w-[45%]", "w-[45%]"],
  minimal: ["w-[50%]", "w-[50%]"],
  studio: ["w-[90%] h-3", "w-[70%]"],
  notebook: ["w-[30%]", "w-[75%]", "w-[75%]"],
};

function ThemeSketch({ theme }: { theme: Theme }) {
  const grid = theme === "magazine";
  return (
    <span aria-hidden="true" className={`flex w-[70%] gap-1 ${grid ? "flex-row flex-wrap" : "flex-col items-start"}`}>
      {THEME_ROWS[theme].map((w, i) => (
        <span key={i} className={`h-1.5 rounded-full bg-line-strong ${w}`} />
      ))}
    </span>
  );
}

function CoverUpload({ session, ws, value, onChange, onError }: ShellProps & { value: string; onChange: (u: string) => void; onError: (e: string) => void }) {
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const upload = async (file: File | undefined) => {
    if (!file) return;
    if (!COVER_TYPE.has(file.type)) return onError("Use a PNG, JPEG, GIF or WebP image.");
    setBusy(true);
    onError("");
    try {
      const body = new FormData();
      body.append("workspaceId", ws.id);
      body.append("file", file, file.name);
      const res = await fetch("/api/assets", { method: "POST", headers: { Authorization: `Bearer ${session.access_token}` }, body });
      const out = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !out.url) throw new UserError(out.error ?? "The picture didn't upload. Try again.");
      onChange(out.url);
    } catch (e) {
      onError(errorText(e));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-3">
      {value ? <img src={value} alt="" className="h-12 w-36 rounded-md object-cover shadow-chip" /> : null}
      <Button variant="ghost" size="sm" busy={busy} onClick={() => input.current?.click()}>
        <Upload size={13} /> {value ? "Change cover" : "Upload cover"}
      </Button>
      {value ? (
        <Button variant="plain" size="sm" onClick={() => onChange("")}>
          Remove
        </Button>
      ) : null}
      <input ref={input} type="file" accept="image/png,image/jpeg,image/gif,image/webp" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => void upload(e.target.files?.[0])} />
    </div>
  );
}

const LINK = "link";

function MenuCard(props: ShellProps & { site: SiteRead; onSaved: () => void }) {
  const { sb, pub, site } = props;
  const [menu, setMenu] = useState<MenuItem[]>(site.menu ?? []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const targets = [{ value: LINK, label: "Web address" }, ...site.pages.map((p) => ({ value: p.slug, label: p.title }))];
  const setAt = (i: number, patch: Partial<MenuItem>) => setMenu((m) => m.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const pickTarget = (i: number, v: string) => setAt(i, v === LINK ? { page: undefined, url: "" } : { page: v, url: undefined });
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const clean = menu.map((m) => ({ label: m.label.trim(), ...(m.page ? { page: m.page } : { url: (m.url ?? "").trim() }) }));
      must(await sb.rpc("publication_site_save", { p_topic: pub.topic_id, p_values: { menu: clean } }));
      props.onSaved();
      toast("Saved");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title="Menu" aside={<Button size="sm" busy={busy} onClick={() => void save()}>Save</Button>}>
      <ErrorNote message={error} onClose={() => setError("")} />
      {menu.map((m, i) => (
        <div key={i} className="flex min-w-0 flex-wrap items-center gap-2">
          <Input value={m.label} maxLength={MENU_LABEL_MAX} placeholder="About" aria-label={`Link ${i + 1} name`} className="w-40" onChange={(e) => setAt(i, { label: e.target.value })} />
          <Select value={m.page ?? LINK} options={targets} onChange={(v) => pickTarget(i, v)} ariaLabel={`Link ${i + 1} goes to`} className="w-44" />
          {m.page ? null : <Input value={m.url ?? ""} maxLength={URL_MAX} placeholder="https://acme.com" aria-label={`Link ${i + 1} address`} className="min-w-0 flex-1" onChange={(e) => setAt(i, { url: e.target.value })} />}
          <Button variant="plain" size="sm" aria-label={`Remove link ${i + 1}`} onClick={() => setMenu((x) => x.filter((_, j) => j !== i))}>
            <X size={13} />
          </Button>
        </div>
      ))}
      {menu.length < MENU_MAX ? (
        <Button variant="ghost" size="sm" className="self-start" onClick={() => setMenu((x) => [...x, { label: "", url: "" }])}>
          <Plus size={13} /> Add link
        </Button>
      ) : null}
    </Card>
  );
}

const NONE = "none";

function FeaturedCard(props: ShellProps & { site: SiteRead; posts: PostRow[]; onSaved: () => void }) {
  const { sb, pub, site, posts } = props;
  const [value, setValue] = useState(site.featured_email_id ?? NONE);
  const pick = async (v: string) => {
    const was = value;
    setValue(v);
    try {
      must(await sb.rpc("publication_site_save", { p_topic: pub.topic_id, p_values: { featured_email_id: v === NONE ? "" : v } }));
      invalidate(postsKey(pub.topic_id));
      props.onSaved();
      toast("Saved");
    } catch (e) {
      setValue(was);
      toast({ text: errorText(e), tone: "error" });
    }
  };
  return (
    <Card title="Featured post">
      <Select value={value} options={[{ value: NONE, label: "None" }, ...posts.map((p) => ({ value: p.id, label: p.subject || "Untitled" }))]} onChange={(v) => void pick(v)} ariaLabel="Featured post" className="w-full sm:w-96" />
    </Card>
  );
}
