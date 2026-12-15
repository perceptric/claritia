"use client";

// Website › Pages and Posts (docs/transactional-newsletter-v4-plan.md K12, docs/v4-kd.md): up to 3 custom pages at
// /n/<slug>/p/<page>, written in the post writer; post categories at /n/<slug>/c/<category>; and each post's SEO
// (title, address, description, share picture), categories and who can read it on the site.

import { useCallback, useState } from "react";
import { readEmailDoc } from "@/lib/design/email/doc";
import { homePath } from "@/lib/newsletters/paths";
import { CATEGORIES_MAX, CATEGORIES_PER_POST, PAGE_STARTERS, PAGES_MAX, POST_SLUG_MAX, SEO_DESCRIPTION_MAX, SEO_TITLE_MAX, SLUG, SLUG_MAX, toSlug, type Seo } from "@/lib/newsletters/site";
import { ExternalLink, Globe, Pencil, Plus, Trash } from "../../../Icons";
import { askConfirm, askText } from "../../Dialogs";
import { Select } from "../../Select";
import { Sheet } from "../../Sheet";
import { toast } from "../../Toaster";
import { Badge, Button, ErrorNote, errorText, Field, Input, Loading, must, Segmented, useQuery } from "../../ui";
import { TEXTAREA } from "../Newsletters";
import { Card, origin } from "../newsletterParts";
import { postTitle, type PostRow } from "./data";
import { blankPost } from "./doc";
import { PostEditor, SaveNote, type SaveState, type SaveWith } from "./PostEditor";
import type { ShellProps } from "./Shell";
import { usePosts, type SitePage, type SiteRead } from "./SiteDesign";

type PageRow = { id: string; slug: string; title: string; rev: number; doc: unknown; seo: Seo };
const URL_MAX = 2000;

const pageUrl = (slug: string, page: string) => `${origin()}${homePath(slug)}/p/${page}`;

export function SitePages(props: ShellProps & { site: SiteRead; onSaved: () => void }) {
  const { sb, pub, site } = props;
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState("");
  const taken = new Set(site.pages.map((p) => p.slug));
  const starters = PAGE_STARTERS.filter((t) => !taken.has(toSlug(t)));
  const create = async (title: string) => {
    const slug = toSlug(title) || `page-${site.pages.length + 1}`;
    setBusy(title);
    try {
      const r = must(await sb.rpc("publication_page_save", { p_topic: pub.topic_id, p_id: null, p_values: { title, slug, doc: blankPost() } })) as PageRow;
      props.onSaved();
      setOpen(r.id);
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
    } finally {
      setBusy("");
    }
  };
  const remove = async (p: SitePage) => {
    if (!(await askConfirm(`Delete ${p.title}?`, { body: "Its menu link goes too.", ok: "Delete", danger: true }))) return;
    try {
      must(await sb.rpc("publication_page_delete", { p_id: p.id }));
      props.onSaved();
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
    }
  };
  const full = site.pages.length >= PAGES_MAX;
  return (
    <Card title="Pages" aside={<span className="text-[12.5px] text-muted tabular-nums">{site.pages.length} of {PAGES_MAX}</span>}>
      {site.pages.length === 0 ? <p className="text-[13px] text-muted">No pages yet.</p> : null}
      {site.pages.map((p) => (
        <div key={p.id} className="flex min-w-0 flex-wrap items-center gap-2 rounded-lg bg-paper px-3 py-2.5 shadow-chip">
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="text-[13.5px] font-medium break-words text-ink">{p.title}</span>
            <span className="truncate font-mono text-[12px] text-muted" title={pageUrl(pub.slug, p.slug)}>
              /p/{p.slug}
            </span>
          </div>
          <Button variant="ghost" size="sm" onClick={() => setOpen(p.id)}>
            <Pencil size={13} /> Edit
          </Button>
          {pub.archive_on ? (
            <Button variant="plain" size="sm" aria-label={`Open ${p.title}`} onClick={() => window.open(pageUrl(pub.slug, p.slug), "_blank", "noopener")}>
              <ExternalLink size={13} />
            </Button>
          ) : null}
          <Button variant="plain" size="sm" aria-label={`Delete ${p.title}`} onClick={() => void remove(p)}>
            <Trash size={13} />
          </Button>
        </div>
      ))}
      {full ? null : (
        <div className="flex flex-wrap gap-2">
          {starters.map((t) => (
            <Button key={t} variant="ghost" size="sm" busy={busy === t} onClick={() => void create(t)}>
              <Plus size={13} /> {t}
            </Button>
          ))}
          <Button
            variant="ghost"
            size="sm"
            busy={busy === "blank"}
            onClick={async () => {
              const t = (await askText("Page title", { placeholder: "Contact", ok: "Add" }))?.trim();
              if (t) void create(t);
            }}
          >
            <Plus size={13} /> Blank page
          </Button>
        </div>
      )}
      {open ? <PageSheet {...props} id={open} onClose={() => setOpen(null)} /> : null}
    </Card>
  );
}

function PageSheet(props: ShellProps & { id: string; onClose: () => void; onSaved: () => void }) {
  const { sb, pub, id } = props;
  const page = useQuery(`publication_page:${id}`, async () => must(await sb.from("publication_pages").select("id, slug, title, rev, doc, seo").eq("id", id).single()) as PageRow, { staleMs: 0 });
  const [save, setSave] = useState<{ state: SaveState; words: number }>({ state: "saved", words: 0 });
  const onState = useCallback((state: SaveState, words: number) => setSave({ state, words }), []);
  const saveWith = useCallback<SaveWith>(
    async (now) => {
      const seo = { ...(page.data?.seo ?? {}), description: now.preheader.trim() };
      const r = await sb.rpc("publication_page_save", { p_topic: pub.topic_id, p_id: id, p_values: { title: now.subject.trim() || "Untitled", doc: now.doc, seo } });
      return { error: r.error };
    },
    [sb, pub.topic_id, id, page.data?.seo],
  );
  const close = () => {
    props.onSaved();
    props.onClose();
  };
  const r = page.data;
  return (
    <Sheet title={r?.title ?? "Page"} width={960} onClose={close} actions={<SaveNote state={save.state} words={save.words} />}>
      {page.error ? <ErrorNote message={page.error} onRetry={page.reload} /> : null}
      {!r && !page.error ? <Loading /> : null}
      {r ? (
        <div className="flex flex-col gap-5">
          <PageAddress {...props} page={r} />
          <PostEditor
            sb={sb}
            ws={props.ws}
            session={props.session}
            draft={{ id: r.id, name: r.title, subject: r.title, preheader: r.seo?.description ?? "", doc: readEmailDoc(r.doc), rev: null }}
            titleLabel="Title"
            subtitleLabel="Description"
            onSent={() => undefined}
            onState={onState}
            saveWith={saveWith}
          />
        </div>
      ) : null}
    </Sheet>
  );
}

function PageAddress(props: ShellProps & { page: PageRow; onSaved: () => void }) {
  const { sb, pub, page } = props;
  const [slug, setSlug] = useState(page.slug);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      must(await sb.rpc("publication_page_save", { p_topic: pub.topic_id, p_id: page.id, p_values: { slug } }));
      props.onSaved();
      toast("Saved");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <ErrorNote message={error} onClose={() => setError("")} />
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="font-mono text-[12.5px] text-muted">/p/</span>
        <Input value={slug} maxLength={SLUG_MAX} aria-label="Page address" className="w-56 font-mono" onChange={(e) => setSlug(toSlug(e.target.value.split(" ").join("-")) || e.target.value.toLowerCase())} />
        <Button variant="ghost" size="sm" busy={busy} disabled={slug === page.slug || !SLUG.test(slug)} onClick={() => void save()}>
          Save address
        </Button>
      </div>
    </div>
  );
}

// Posts: categories and each post's website settings --------------------------------------------------------------------

type PostSite = { seo: Seo; slug_history: string[]; web_read: "everyone" | "subscribers" | "paid"; published: boolean; categories: string[] };
const ACCESS: { value: PostSite["web_read"]; label: string }[] = [
  { value: "everyone", label: "Everyone" },
  { value: "subscribers", label: "Subscribers" },
  { value: "paid", label: "Paid" },
];

export function SitePosts(props: ShellProps & { site: SiteRead; onSaved: () => void }) {
  const posts = usePosts(props);
  const [open, setOpen] = useState<PostRow | null>(null);
  const rows = (posts.data ?? []).filter((p) => p.state !== "draft");
  return (
    <>
      <Categories {...props} />
      <Card title="Posts">
        {posts.error ? <ErrorNote message={posts.error} onRetry={posts.reload} /> : null}
        {!posts.data && !posts.error ? <Loading /> : null}
        {posts.data && rows.length === 0 ? <p className="text-[13px] text-muted">No posts yet.</p> : null}
        {rows.map((p) => (
          <div key={p.id} className="flex min-w-0 flex-wrap items-center gap-2 border-b border-line py-2.5 last:border-b-0">
            <span className="min-w-0 flex-1 text-[13.5px] break-words text-ink">{postTitle(p)}</span>
            <Button variant="ghost" size="sm" onClick={() => setOpen(p)}>
              <Globe size={13} /> SEO and access
            </Button>
          </div>
        ))}
      </Card>
      {open ? <PostSiteSheet {...props} post={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

function Categories(props: ShellProps & { site: SiteRead; onSaved: () => void }) {
  const { sb, pub, site } = props;
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
      props.onSaved();
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
    } finally {
      setBusy(false);
    }
  };
  const add = () =>
    run(async () => {
      must(await sb.rpc("post_category_save", { p_topic: pub.topic_id, p_id: null, p_values: { name: name.trim(), slug: toSlug(name) } }));
      setName("");
    });
  const rename = async (id: string, was: string) => {
    const next = (await askText("Category name", { initial: was, ok: "Save" }))?.trim();
    if (next && next !== was) await run(async () => void must(await sb.rpc("post_category_save", { p_topic: pub.topic_id, p_id: id, p_values: { name: next, slug: toSlug(next) } })));
  };
  const remove = async (id: string, was: string) => {
    if (await askConfirm(`Delete ${was}?`, { body: "Posts stay. They leave this category.", ok: "Delete", danger: true })) await run(async () => void must(await sb.rpc("post_category_delete", { p_id: id })));
  };
  return (
    <Card title="Categories" aside={<span className="text-[12.5px] text-muted tabular-nums">{site.categories.length} of {CATEGORIES_MAX}</span>}>
      {site.categories.length ? (
        <div className="flex flex-wrap gap-2">
          {site.categories.map((c) => (
            <span key={c.id} className="inline-flex min-w-0 items-center gap-1.5 rounded-sm bg-paper py-1 pr-1 pl-2.5 text-[12.5px] text-ink shadow-chip">
              <button type="button" className="break-words hover:underline" onClick={() => void rename(c.id, c.name)}>
                {c.name}
              </button>
              <Badge>{c.posts}</Badge>
              <button type="button" aria-label={`Delete ${c.name}`} className="grid size-6 place-items-center rounded-sm text-muted hover:text-ink" onClick={() => void remove(c.id, c.name)}>
                <Trash size={12} />
              </button>
            </span>
          ))}
        </div>
      ) : null}
      {site.categories.length < CATEGORIES_MAX ? (
        <form
          className="flex min-w-0 flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (toSlug(name)) void add();
          }}
        >
          <Input value={name} maxLength={SLUG_MAX} placeholder="Interviews" aria-label="New category" className="w-56" onChange={(e) => setName(e.target.value)} />
          <Button variant="ghost" size="sm" type="submit" busy={busy} disabled={!toSlug(name)}>
            <Plus size={13} /> Add
          </Button>
        </form>
      ) : null}
    </Card>
  );
}

export function PostSiteSheet(props: ShellProps & { post: { id: string; subject: string; preheader: string }; site?: SiteRead; onClose: () => void; onSaved?: () => void }) {
  const { sb, post } = props;
  const data = useQuery(`post_site:${post.id}`, async () => must(await sb.rpc("post_site", { p_email: post.id })) as PostSite, { staleMs: 0 });
  return (
    <Sheet title="SEO and access" onClose={props.onClose}>
      {data.error ? <ErrorNote message={data.error} onRetry={data.reload} /> : null}
      {!data.data && !data.error ? <Loading /> : null}
      {data.data ? <PostSiteForm {...props} value={data.data} /> : null}
    </Sheet>
  );
}

function PostSiteForm(props: ShellProps & { post: { id: string; subject: string; preheader: string }; site?: SiteRead; value: PostSite; onClose: () => void; onSaved?: () => void }) {
  const { sb, pub, post, value } = props;
  const site = useQuery(`publication_site:${pub.topic_id}`, async () => must(await sb.rpc("publication_site", { p_topic: pub.topic_id })) as SiteRead);
  const cats = (props.site ?? site.data)?.categories ?? [];
  const [seo, setSeo] = useState<Seo>(value.seo ?? {});
  const [access, setAccess] = useState(value.web_read);
  const [picked, setPicked] = useState<string[]>(value.categories);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k: keyof Seo, v: string) => setSeo((o) => ({ ...o, [k]: v }));
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const clean = { title: seo.title?.trim() ?? "", slug: toSlug(seo.slug ?? "", POST_SLUG_MAX), description: seo.description?.trim() ?? "", image: seo.image?.trim() ?? "" };
      must(await sb.rpc("post_site_save", { p_email: post.id, p_values: { seo: clean, web_read: access, categories: picked } }));
      props.onSaved?.();
      toast("Saved");
      props.onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-4">
      <ErrorNote message={error} onClose={() => setError("")} />
      <Field label="Who can read it">
        <Segmented value={access} options={ACCESS} onChange={setAccess} label="Who can read it" />
      </Field>
      <Field label="Categories">
        <Select
          value=""
          options={cats.map((c) => ({ value: c.id, label: c.name }))}
          onChange={() => undefined}
          placeholder={cats.length ? "None" : "Add categories first"}
          disabled={!cats.length}
          ariaLabel="Categories"
          many={{ values: picked, onChange: (v) => setPicked(v.slice(0, CATEGORIES_PER_POST)) }}
        />
      </Field>
      <Field label="SEO title">
        <Input value={seo.title ?? ""} maxLength={SEO_TITLE_MAX} placeholder={post.subject} onChange={(e) => set("title", e.target.value)} />
      </Field>
      <Field label="Address">
        <Input value={seo.slug ?? ""} maxLength={POST_SLUG_MAX} placeholder={toSlug(post.subject, POST_SLUG_MAX)} className="font-mono" onChange={(e) => set("slug", e.target.value.toLowerCase())} />
      </Field>
      {value.slug_history.length ? <p className="text-[12.5px] break-words text-muted">Old addresses still work: {value.slug_history.join(", ")}</p> : null}
      <Field label="Description">
        <textarea value={seo.description ?? ""} maxLength={SEO_DESCRIPTION_MAX} rows={3} placeholder={post.preheader} onChange={(e) => set("description", e.target.value)} className={TEXTAREA} />
      </Field>
      <Field label="Share picture">
        <Input value={seo.image ?? ""} maxLength={URL_MAX} placeholder="https://" onChange={(e) => set("image", e.target.value)} />
      </Field>
      <Button className="self-start" busy={busy} onClick={() => void save()}>
        Save
      </Button>
    </div>
  );
}
