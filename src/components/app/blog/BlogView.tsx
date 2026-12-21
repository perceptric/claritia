"use client";

// Blog (route "blog", docs/blog-plan.md), in place of Landing pages: a database of posts like Notion's, and each post
// a page with its properties (authors, slug, tags, publish date), the Notion-like editor and Tia on the right, who
// writes a post from notes in the brand's voice and suggests changes that go in only on Apply. Publish sends the post
// to the team's own CMS (WordPress, Webflow, Shopify, HubSpot, Ghost), the Arrowsterr way: there is no hosted blog.
// Saves name the rev they started from; when someone else saved first the post loads again with their changes.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { loadTeam, teamKey } from "@/lib/campaigns/client";
import { CHAT_MODEL, type TiaModel } from "@/lib/ai/chatModel";
import { applyEdit, type Edit as TiaEdit } from "@/lib/blog/edits";
import {
  CMS_KINDS,
  CMS_NAME,
  docWords,
  metaFit,
  readMinutes,
  slugify,
  statusOf,
  META_MAX,
  type CmsKind,
  type CmsSite,
  type Post,
  type PostStatus,
} from "@/lib/blog/post";
import { errorText } from "@/lib/attempt";
import {
  ArrowUpRight,
  BookOpen,
  CalendarIcon,
  Check,
  ExternalLink,
  Globe,
  Link,
  Plus,
  Send,
  Sparkle,
  Tag,
  Trash,
  User,
  Users,
  Warn,
  X,
} from "../../Icons";
import { AiAvatar, AiMark } from "../Ai";
import { TiaInput, type TiaChat } from "../AgentBar";
import { DatePick } from "../DatePick";
import { askConfirm } from "../Dialogs";
import { DocEditor } from "../editor/DocEditor";
import { NetworkLogo } from "../NetworkLogo";
import { Sheet } from "../Sheet";
import { toast } from "../Toaster";
import { ToolIntro } from "../ToolIntro";
import { shortName } from "../campaigns/Thread";
import {
  Avatar,
  Badge,
  Button,
  Field,
  IconButton,
  Input,
  Loading,
  Page,
  Segmented,
  Td,
  Th,
  useLoad,
  useQuery,
  type Tone,
  type ViewProps,
} from "../ui";
import {
  Conflict,
  connectSite,
  createPost,
  deletePost,
  fetchPost,
  fetchPosts,
  fetchSites,
  postsKey,
  publishPost,
  removeSite,
  savePost,
  sitesKey,
  tiaEdit,
  tiaWrite,
  type PostChange,
} from "./blogApi";

const STATUS: Record<PostStatus, { label: string; tone: Tone }> = {
  draft: { label: "Draft", tone: "gray" },
  scheduled: { label: "Scheduled", tone: "amber" },
  published: { label: "Published", tone: "green" },
};
const TAG_TONES: Tone[] = ["violet", "sky", "green", "amber", "red", "brand"];
/** Notion's colored tags: each tag keeps one color, picked from its name. */
const tagTone = (t: string) => {
  let h = 0;
  for (const c of t.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return TAG_TONES[h % TAG_TONES.length]!;
};
const today = () => new Date().toLocaleDateString("en-CA");
const dayText = (d: string) =>
  new Date(`${d}T12:00:00`).toLocaleDateString("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
const href = (url: string) =>
  /^https?:\/\//.test(url) ? url : `https://${url}`;
/** Typing in the title or a property saves this long after it stops; the editor waits on its own. */
const SAVE_MS = 700;

type Member = { id: string; label: string };
const nameOf = (members: Member[], id: string) =>
  members.find((m) => m.id === id)?.label ?? "Former teammate";

export function BlogView({ sb, session, ws, navigate, id }: ViewProps) {
  const posts = useQuery(postsKey(ws.id), () => fetchPosts(session, ws.id));
  const sites = useQuery(sitesKey(ws.id), () => fetchSites(session, ws.id));
  const team = useQuery(teamKey(ws.id), () => loadTeam(sb, ws.id));
  const members = useMemo<Member[]>(
    () =>
      (team.data ?? []).map((m) => ({
        id: m.user_id,
        label: shortName(m.email),
      })),
    [team.data],
  );
  const [fresh, setFresh] = useState<string | null>(null);
  const [making, setMaking] = useState(false);

  const create = async () => {
    if (making) return;
    setMaking(true);
    try {
      const p = await createPost(session, ws.id);
      posts.set((all) => [p, ...(all ?? [])]);
      setFresh(p.id);
      navigate("blog", p.id);
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
    } finally {
      setMaking(false);
    }
  };

  if (id)
    return (
      <PostPage
        key={id}
        id={id}
        props={{ session, ws: ws.id, brand: ws.name, members }}
        sites={sites.data ?? []}
        fresh={fresh === id}
        onBack={() => navigate("blog")}
        onSaved={(p) =>
          posts.set((all) =>
            (all ?? []).map((x) => (x.id === p.id ? { ...p, body: null } : x)),
          )
        }
        onDeleted={(pid) => (
          posts.set((all) => (all ?? []).filter((x) => x.id !== pid)),
          navigate("blog")
        )}
        onSites={(next) => sites.set(next)}
      />
    );
  if (!posts.data)
    return posts.error ? (
      <Page title="Blog" icon={<BookOpen />}>
        <p className="px-6 py-5 text-[13px] text-muted">{posts.error}</p>
      </Page>
    ) : (
      <Loading />
    );
  if (!posts.data.length)
    return (
      <Page title="Blog" icon={<BookOpen />}>
        <ToolIntro
          drawing="write"
          title="Write posts with Tia, publish to your own site"
          lead="Paste your notes and Tia writes the post in your brand's voice. It goes to WordPress, Webflow, Shopify, HubSpot or Ghost."
          action={
            <Button
              icon={<Plus size={14} />}
              busy={making}
              onClick={() => void create()}
            >
              New post
            </Button>
          }
        />
      </Page>
    );
  return (
    <PostList
      posts={posts.data}
      members={members}
      onOpen={(pid) => navigate("blog", pid)}
      onNew={() => void create()}
      making={making}
    />
  );
}

// The database ------------------------------------------------------------------------------------------------------

type View = "all" | PostStatus;

function PostList({
  posts,
  members,
  onOpen,
  onNew,
  making,
}: {
  posts: Post[];
  members: Member[];
  onOpen: (id: string) => void;
  onNew: () => void;
  making: boolean;
}) {
  const [view, setView] = useState<View>("all");
  const day = today();
  const rows = posts.map((p) => ({ p, status: statusOf(p, day) }));
  const count = (s: PostStatus) => rows.filter((r) => r.status === s).length;
  const shown = view === "all" ? rows : rows.filter((r) => r.status === view);
  const head = (icon: React.ReactNode, label: string) => (
    <span className="inline-flex items-center gap-1.5">
      {icon} {label}
    </span>
  );
  return (
    <Page
      title="Blog"
      icon={<BookOpen />}
      count={posts.length}
      actions={
        <Button icon={<Plus size={14} />} busy={making} onClick={onNew}>
          New post
        </Button>
      }
      flush
    >
      <div className="px-6 pt-5 pb-2">
        <div role="tablist" className="flex flex-wrap items-center gap-1">
          {(
            [
              ["all", "All posts", posts.length],
              ["draft", "Drafts", count("draft")],
              ["scheduled", "Scheduled", count("scheduled")],
              ["published", "Published", count("published")],
            ] as [View, string, number][]
          ).map(([v, label, n]) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={view === v}
              onClick={() => setView(v)}
              className={`flex h-7 items-center gap-1.5 rounded-sm px-2.5 text-[13px] font-medium transition-colors duration-[120ms] ${view === v ? "bg-chip text-ink" : "text-muted hover:bg-hover hover:text-ink"}`}
            >
              {label}
              <span className="text-[12px] text-faint tabular-nums">{n}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="overflow-x-auto px-2 pb-6">
        <table className="w-full min-w-[920px] border-separate border-spacing-0">
          <thead>
            <tr>
              <Th className="w-[34%]">
                {head(<BookOpen size={13} />, "Title")}
              </Th>
              <Th>{head(<Sparkle size={13} />, "Status")}</Th>
              <Th>{head(<Users size={13} />, "Authors")}</Th>
              <Th>{head(<Tag size={13} />, "Tags")}</Th>
              <Th>{head(<CalendarIcon size={13} />, "Publish date")}</Th>
              <Th>{head(<Globe size={13} />, "Published to")}</Th>
              <Th className="text-right">Words</Th>
            </tr>
          </thead>
          <tbody>
            {shown.map(({ p, status }) => (
              <tr
                key={p.id}
                onClick={() => onOpen(p.id)}
                className="group cursor-pointer transition-colors duration-[120ms] hover:bg-hover"
              >
                <Td className="whitespace-normal">
                  <button
                    type="button"
                    onClick={() => onOpen(p.id)}
                    className="flex min-w-0 items-start gap-2 rounded-sm text-left focus-visible:shadow-focus"
                  >
                    <BookOpen size={15} className="mt-0.5 text-muted" />
                    <span className="font-medium break-words text-ink">
                      {p.title || "Untitled"}
                    </span>
                  </button>
                </Td>
                <Td>
                  <Badge tone={STATUS[status].tone} dot>
                    {STATUS[status].label}
                  </Badge>
                </Td>
                <Td>
                  {p.authors.length ? (
                    <span className="flex items-center gap-1.5">
                      <Avatar
                        label={nameOf(members, p.authors[0]!)}
                        size={20}
                      />
                      <span className="text-body">
                        {nameOf(members, p.authors[0]!)}
                        {p.authors.length > 1
                          ? ` +${p.authors.length - 1}`
                          : ""}
                      </span>
                    </span>
                  ) : (
                    <span className="text-faint">—</span>
                  )}
                </Td>
                <Td>
                  <span className="flex flex-wrap gap-1">
                    {p.tags.map((t) => (
                      <Badge key={t} tone={tagTone(t)}>
                        {t}
                      </Badge>
                    ))}
                  </span>
                </Td>
                <Td className="text-body tabular-nums">
                  {p.date ? (
                    dayText(p.date)
                  ) : (
                    <span className="text-faint">—</span>
                  )}
                </Td>
                <Td>
                  {p.published ? (
                    <span
                      className="flex items-center gap-1.5"
                      title={p.published.url || CMS_NAME[p.published.cms]}
                    >
                      <NetworkLogo id={p.published.cms} size={16} />
                      <span className="max-w-[180px] truncate text-body">
                        {p.published.url.replace(/^https?:\/\//, "") ||
                          CMS_NAME[p.published.cms]}
                      </span>
                    </span>
                  ) : (
                    <span className="text-faint">—</span>
                  )}
                </Td>
                <Td className="text-right text-body tabular-nums">
                  {p.words.toLocaleString()}
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
        <button
          type="button"
          onClick={onNew}
          className="mt-1 flex h-9 w-full items-center gap-2 rounded-sm px-4 text-[13px] text-muted hover:bg-hover hover:text-ink"
        >
          <Plus size={14} /> New post
        </button>
      </div>
    </Page>
  );
}

// The post ----------------------------------------------------------------------------------------------------------

type Ctx = {
  session: ViewProps["session"];
  ws: string;
  brand: string;
  members: Member[];
};

function PostPage(props: {
  id: string;
  props: Ctx;
  sites: CmsSite[];
  fresh: boolean;
  onBack: () => void;
  onSaved: (p: Post) => void;
  onDeleted: (id: string) => void;
  onSites: (s: CmsSite[]) => void;
}) {
  const { session, ws } = props.props;
  const loaded = useLoad(() => fetchPost(session, ws, props.id), props.id);
  if (!loaded.data)
    return loaded.error ? (
      <Page
        title="Blog"
        icon={<BookOpen />}
        trail={[{ label: "Blog", onClick: props.onBack }]}
      >
        <p className="px-6 py-5 text-[13px] text-muted">{loaded.error}</p>
      </Page>
    ) : (
      <Loading />
    );
  return <PostEditor {...props} first={loaded.data} />;
}

/**
 * The post on screen and its saving: each change shows at once, and the server's copy follows in one save at a time,
 * each naming the rev it started from. A save someone beat loads the post again (with a note) and drops ours.
 */
function useSaving(first: Post, ctx: Ctx, onSaved: (p: Post) => void) {
  const [post, setPost] = useState(first);
  const [docKey, setDocKey] = useState(0);
  const rev = useRef(first.rev);
  const pending = useRef<PostChange>({});
  const running = useRef<Promise<void> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saved = useRef(onSaved);
  useEffect(() => {
    saved.current = onSaved;
  });

  /** The server's copy replaces ours: after Tia writes, a publish or a conflict. */
  const take = useCallback((p: Post, reload = false) => {
    rev.current = p.rev;
    setPost(p);
    saved.current(p);
    if (reload) setDocKey((k) => k + 1);
  }, []);

  const flush = useCallback(async (): Promise<void> => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    while (running.current) await running.current;
    const change = pending.current;
    if (!Object.keys(change).length) return;
    pending.current = {};
    running.current = (async () => {
      try {
        const p = await savePost(
          ctx.session,
          ctx.ws,
          first.id,
          rev.current,
          change,
        );
        rev.current = p.rev;
        setPost((cur) => ({
          ...cur,
          rev: p.rev,
          words: p.words,
          updated: p.updated,
        }));
        saved.current({ ...p });
      } catch (e) {
        if (e instanceof Conflict) {
          pending.current = {};
          toast({ text: errorText(e) });
          take(
            await fetchPost(ctx.session, ctx.ws, first.id).catch(() => post),
            true,
          );
        } else toast({ text: errorText(e), tone: "error" });
      } finally {
        running.current = null;
      }
    })();
    await running.current;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx.session, ctx.ws, first.id, take]);

  const change = useCallback(
    (local: Partial<Post>, server: PostChange, now = false) => {
      setPost((cur) => ({ ...cur, ...local }));
      pending.current = { ...pending.current, ...server };
      if (timer.current) clearTimeout(timer.current);
      if (now) void flush();
      else timer.current = setTimeout(() => void flush(), SAVE_MS);
    },
    [flush],
  );

  // Leaving the post saves what's left.
  useEffect(
    () => () => {
      void flush();
    },
    [flush],
  );
  return { post, docKey, change, flush, take };
}

function PostEditor({
  first,
  props: ctx,
  sites,
  fresh,
  onBack,
  onSaved,
  onDeleted,
  onSites,
}: {
  first: Post;
  props: Ctx;
  sites: CmsSite[];
  fresh: boolean;
  onBack: () => void;
  onSaved: (p: Post) => void;
  onDeleted: (id: string) => void;
  onSites: (s: CmsSite[]) => void;
}) {
  const { post, docKey, change, flush, take } = useSaving(first, ctx, onSaved);
  const [tia, setTia] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const words = docWords(post.body);
  const status = statusOf(post, today());
  const people = useMemo(
    () => ctx.members.map((m) => ({ id: m.id, label: m.label })),
    [ctx.members],
  );

  const remove = async () => {
    if (
      !(await askConfirm("Delete this post?", {
        body: post.published
          ? `The copy in ${CMS_NAME[post.published.cms]} stays.`
          : undefined,
        ok: "Delete",
        danger: true,
      }))
    )
      return;
    try {
      await deletePost(ctx.session, ctx.ws, post.id);
      onDeleted(post.id);
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
    }
  };

  return (
    <Page
      title={post.title || "Untitled"}
      trail={[{ label: "Blog", onClick: onBack }]}
      badge={
        <Badge tone={STATUS[status].tone} dot>
          {STATUS[status].label}
        </Badge>
      }
      actions={
        <>
          {post.published?.url ? (
            <Button
              variant="ghost"
              icon={<ExternalLink size={14} />}
              onClick={() =>
                window.open(href(post.published!.url), "_blank", "noopener")
              }
            >
              View post
            </Button>
          ) : null}
          {!tia ? (
            <Button
              variant="ghost"
              icon={<AiMark size={14} />}
              onClick={() => setTia(true)}
            >
              Tia
            </Button>
          ) : null}
          <IconButton label="Delete post" onClick={() => void remove()}>
            <Trash size={14} />
          </IconButton>
          <Button
            icon={<Send size={14} />}
            onClick={() => (void flush(), setPublishing(true))}
          >
            {post.published ? "Update" : "Publish"}
          </Button>
        </>
      }
      flush
    >
      <div className="flex h-full min-h-0">
        <div className="min-h-0 min-w-0 flex-1 overflow-auto">
          <article className="mx-auto w-full max-w-[760px] px-6 pt-14 pb-24 md:px-12">
            <BookOpen size={44} className="text-sage" />
            <Grow
              value={post.title}
              onChange={(title) => {
                // The slug follows the title until it's published or someone set their own.
                const follow =
                  !post.published &&
                  (!post.slug || post.slug === slugify(post.title));
                const slug = follow ? slugify(title) : post.slug;
                change({ title, slug }, follow ? { title, slug } : { title });
              }}
              placeholder="Untitled"
              label="Title"
              className="mt-4 text-[36px] leading-[1.15] font-semibold tracking-[-0.02em] text-ink"
            />
            <Grow
              value={post.description}
              onChange={(description) =>
                change({ description }, { description })
              }
              placeholder="Add a description"
              label="Description"
              className="mt-3 text-[16px] leading-[1.55] text-body"
            />

            <dl className="mt-7 flex flex-col gap-0.5">
              <Prop icon={<User />} label="Authors">
                <Authors
                  value={post.authors}
                  members={ctx.members}
                  onChange={(authors) => change({ authors }, { authors }, true)}
                />
              </Prop>
              <Prop icon={<Link />} label="Slug">
                <input
                  aria-label="Slug"
                  value={post.slug}
                  placeholder="Empty"
                  onChange={(e) => {
                    const slug = e.target.value
                      .toLowerCase()
                      .replace(/[^a-z0-9-]+/g, "-")
                      .replace(/-{2,}/g, "-")
                      .slice(0, 80);
                    change({ slug }, { slug });
                  }}
                  onBlur={() => {
                    const slug = post.slug.replace(/^-+|-+$/g, "");
                    if (slug !== post.slug) change({ slug }, { slug }, true);
                  }}
                  className="h-8 w-full min-w-0 rounded-sm bg-transparent px-2 text-[14px] text-ink outline-none placeholder:text-faint hover:bg-hover focus:bg-hover"
                />
              </Prop>
              <Prop icon={<Tag />} label="Tags">
                <Tags
                  value={post.tags}
                  onChange={(tags) => change({ tags }, { tags }, true)}
                />
              </Prop>
              <Prop icon={<CalendarIcon />} label="Publish date">
                <div className="px-1">
                  <DatePick
                    value={post.date ?? ""}
                    onChange={(d) =>
                      change(
                        { date: d || null },
                        { publish_date: d || null },
                        true,
                      )
                    }
                    label="Publish date"
                    placeholder={post.date ? undefined : "Pick a date"}
                    plain
                  />
                </div>
              </Prop>
              {post.published ? (
                <Prop icon={<Globe />} label="Published to">
                  {post.published.url ? (
                    <a
                      href={href(post.published.url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex h-8 min-w-0 items-center gap-2 rounded-sm px-2 text-[14px] text-ink hover:bg-hover"
                    >
                      <NetworkLogo id={post.published.cms} size={16} />
                      <span className="truncate">
                        {post.published.url.replace(/^https?:\/\//, "")}
                      </span>
                      <ArrowUpRight size={13} className="text-muted" />
                    </a>
                  ) : (
                    <span className="flex h-8 items-center gap-2 px-2 text-[14px] text-ink">
                      <NetworkLogo id={post.published.cms} size={16} />
                      {CMS_NAME[post.published.cms]}
                      {post.published.live ? "" : ", as a draft"}
                    </span>
                  )}
                </Prop>
              ) : null}
            </dl>

            <div className="mt-6 flex items-center justify-end border-b border-line pb-2 text-[12.5px] text-muted tabular-nums">
              {words.toLocaleString()} words · {readMinutes(words)} min read
            </div>

            <div className="mt-4 [&_.doc-editor]:ml-[calc(var(--doc-gutter)*-1)]">
              <DocEditor
                value={post.body}
                docKey={`${post.id}:${docKey}`}
                onSave={(body) => change({ body }, { body }, true)}
                people={people}
                placeholder="Write, or paste your notes for Tia"
              />
            </div>
          </article>
        </div>
        {tia ? (
          <PostTia
            post={post}
            ctx={ctx}
            fresh={fresh}
            flush={flush}
            take={take}
            change={change}
            onClose={() => setTia(false)}
          />
        ) : null}
      </div>
      {publishing ? (
        <PublishSheet
          post={post}
          sites={sites}
          ctx={ctx}
          onSites={onSites}
          onClose={() => setPublishing(false)}
          onDone={(p) => {
            take(p);
            setPublishing(false);
            toast(
              p.published?.live
                ? `Published on ${CMS_NAME[p.published.cms]}`
                : `Saved as a draft in ${CMS_NAME[p.published!.cms]}`,
            );
          }}
          flush={flush}
        />
      ) : null}
    </Page>
  );
}

/** A text area that grows with its words, for the title and description. Enter leaves it. */
function Grow({
  value,
  onChange,
  placeholder,
  label,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  label: string;
  className: string;
}) {
  return (
    <textarea
      aria-label={label}
      rows={1}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value.replace(/\n/g, " "))}
      onKeyDown={(e) =>
        e.key === "Enter" && (e.preventDefault(), e.currentTarget.blur())
      }
      ref={(el) => {
        if (!el) return;
        el.style.height = "auto";
        el.style.height = `${el.scrollHeight}px`;
      }}
      className={`block w-full resize-none overflow-hidden bg-transparent outline-none placeholder:text-faint ${className}`}
    />
  );
}

/** One property row, like Notion's: an icon and gray label on the left, the value on the right. */
function Prop({
  icon,
  label,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-9 items-center gap-2">
      <dt className="flex h-9 w-40 shrink-0 items-center gap-2 px-1 text-[14px] text-muted [&_svg]:size-4">
        {icon}
        {label}
      </dt>
      <dd className="flex min-w-0 flex-1 items-center">{children}</dd>
    </div>
  );
}

/** A small menu that opens under its button and closes on a click outside. */
function Pop({
  open,
  onClose,
  children,
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <>
      <button
        type="button"
        aria-label="Close"
        tabIndex={-1}
        onClick={onClose}
        className="fixed inset-0 z-30 cursor-default"
      />
      <div
        role="menu"
        className="anim-pop absolute top-full left-0 z-40 mt-1 min-w-[220px] rounded-lg bg-card p-1 shadow-hover"
      >
        {children}
      </div>
    </>
  );
}

function Authors({
  value,
  members,
  onChange,
}: {
  value: string[];
  members: Member[];
  onChange: (v: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative flex min-w-0 flex-wrap items-center gap-1">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex min-h-8 min-w-0 flex-wrap items-center gap-1 rounded-sm px-1 hover:bg-hover"
      >
        {value.length ? (
          value.map((id) => (
            <span
              key={id}
              className="flex h-7 items-center gap-1.5 rounded-sm bg-card px-2 text-[13.5px] text-ink shadow-chip"
            >
              <Avatar label={nameOf(members, id)} size={18} />
              {nameOf(members, id)}
            </span>
          ))
        ) : (
          <span className="px-1 text-[14px] text-faint">Empty</span>
        )}
      </button>
      <Pop open={open} onClose={() => setOpen(false)}>
        {members.map((m) => {
          const on = value.includes(m.id);
          return (
            <button
              key={m.id}
              type="button"
              role="menuitemcheckbox"
              aria-checked={on}
              onClick={() =>
                onChange(
                  on ? value.filter((v) => v !== m.id) : [...value, m.id],
                )
              }
              className="flex h-8 w-full items-center gap-2 rounded-sm px-2 text-left text-[13.5px] text-ink hover:bg-hover"
            >
              <Avatar label={m.label} size={20} />
              <span className="flex-1">{m.label}</span>
              {on ? <Check size={14} /> : null}
            </button>
          );
        })}
      </Pop>
    </div>
  );
}

function Tags({
  value,
  onChange,
}: {
  value: string[];
  onChange: (v: string[]) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState("");
  const add = () => {
    const t = text.trim();
    if (t && !value.some((v) => v.toLowerCase() === t.toLowerCase()))
      onChange([...value, t]);
    setText("");
  };
  return (
    <div className="flex min-h-8 min-w-0 flex-wrap items-center gap-1 px-1">
      {value.map((t) => (
        <span key={t} className="group/tag relative">
          <Badge tone={tagTone(t)}>
            {t}
            <button
              type="button"
              aria-label={`Remove ${t}`}
              onClick={() => onChange(value.filter((v) => v !== t))}
              className="-mr-1 hidden rounded-sm opacity-70 group-hover/tag:inline-flex hover:opacity-100"
            >
              <X size={11} />
            </button>
          </Badge>
        </span>
      ))}
      {adding ? (
        <input
          autoFocus
          aria-label="New tag"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => (add(), setAdding(false))}
          onKeyDown={(e) => {
            if (e.key === "Enter") add();
            if (e.key === "Escape") setAdding(false);
          }}
          className="h-6 w-28 rounded-sm bg-hover px-2 text-[13px] text-ink outline-none"
        />
      ) : (
        <IconButton
          label="Add a tag"
          onClick={() => setAdding(true)}
          className="!size-6"
        >
          <Plus size={13} />
        </IconButton>
      )}
    </div>
  );
}

// Tia ---------------------------------------------------------------------------------------------------------------

type Step = {
  verb: string;
  doing: string;
  name: string;
  icon: "voice" | "post";
  done: boolean;
};
type EditState = "open" | "applied" | "dismissed" | "stale";
type Suggestion = TiaEdit & { state: EditState };
type Msg =
  | { id: number; who: "you"; text: string }
  | {
      id: number;
      who: "tia";
      steps: Step[];
      text: string;
      edits: Suggestion[];
      working: boolean;
      failed?: boolean;
    };
type TiaMsg = Extract<Msg, { who: "tia" }>;

const IDEAS = [
  "Tighten the intro",
  "Fit the meta description",
  "Suggest five titles",
];

function PostTia({
  post,
  ctx,
  fresh,
  flush,
  take,
  change,
  onClose,
}: {
  post: Post;
  ctx: Ctx;
  fresh: boolean;
  flush: () => Promise<void>;
  take: (p: Post, reload?: boolean) => void;
  change: (local: Partial<Post>, server: PostChange, now?: boolean) => void;
  onClose: () => void;
}) {
  const brand = ctx.brand || "your brand";
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [model, setModel] = useState<TiaModel>(CHAT_MODEL);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const thread = useRef<HTMLDivElement>(null);
  const seq = useRef(0);
  const latest = useRef(post);
  useEffect(() => {
    latest.current = post;
  }, [post]);
  useEffect(() => {
    const el = thread.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [msgs]);
  // A new post opens with the box ready for notes.
  useEffect(() => {
    if (fresh) input.current?.focus();
  }, [fresh]);

  const say = (m: Omit<TiaMsg, "id" | "who">) => {
    const id = ++seq.current;
    setMsgs((all) => [...all, { id, who: "tia", ...m }]);
    return id;
  };
  const update = (id: number, f: (m: TiaMsg) => Partial<TiaMsg>) =>
    setMsgs((all) =>
      all.map((m) => (m.id === id && m.who === "tia" ? { ...m, ...f(m) } : m)),
    );
  const mark = (id: number, at: number, state: EditState) =>
    update(id, (m) => ({
      edits: m.edits.map((e, i) => (i === at ? { ...e, state } : e)),
    }));

  /** A suggestion goes in only if its words are still there exactly once; else it's marked as out of date. */
  const apply = (id: number, at: number, e: TiaEdit) => {
    const p = latest.current;
    const patch = applyEdit(
      {
        title: p.title,
        description: p.description,
        body: p.body ?? { type: "doc", content: [] },
      },
      e,
    );
    if (!patch) return mark(id, at, "stale");
    change(patch, patch, true);
    if (patch.body) take({ ...latest.current, ...patch }, true);
    mark(id, at, "applied");
  };

  const write = async (notes: string) => {
    const id = say({
      steps: [
        {
          verb: "Read",
          doing: "Reading",
          name: `${brand}'s writing voice`,
          icon: "voice",
          done: false,
        },
      ],
      text: "",
      edits: [],
      working: true,
    });
    try {
      await flush();
      const r = await tiaWrite(
        ctx.session,
        ctx.ws,
        latest.current.id,
        notes,
        model,
      );
      take(r.post, true);
      update(id, (m) => ({
        steps: [
          { ...m.steps[0]!, done: true },
          {
            verb: "Created",
            doing: "Writing",
            name: r.post.title || "the post",
            icon: "post",
            done: true,
          },
        ],
        working: false,
        text: r.say,
      }));
    } catch (e) {
      update(id, () => ({
        steps: [],
        working: false,
        failed: true,
        text: errorText(e),
      }));
    }
  };

  const edit = async (words: string) => {
    const id = say({ steps: [], text: "", edits: [], working: true });
    try {
      await flush();
      const r = await tiaEdit(
        ctx.session,
        ctx.ws,
        latest.current.id,
        words,
        model,
      );
      update(id, () => ({
        working: false,
        text: r.say,
        edits: r.edits.map((e) => ({ ...e, state: "open" as const })),
      }));
    } catch (e) {
      update(id, () => ({ working: false, failed: true, text: errorText(e) }));
    }
  };

  const ask = async (words: string) => {
    const w = words.trim();
    if (!w || busy) return;
    setMsgs((all) => [...all, { id: ++seq.current, who: "you", text: w }]);
    setText("");
    setBusy(true);
    // An empty post is written from what was pasted; one with words gets suggestions.
    await (docWords(latest.current.body) ? edit(w) : write(w));
    setBusy(false);
  };

  // Tia's chat box, the same one as everywhere: Attach, the model picker, the mic and a round Send.
  const chat = {
    text,
    setText,
    busy,
    ask,
    model,
    setModel,
    file: null,
    setFile: () => {},
    withPage: true,
    setWithPage: () => {},
    page: { route: "blog", id: post.id, title: post.title || "Untitled" },
  } as unknown as TiaChat;
  const empty = !docWords(post.body);

  return (
    <aside
      aria-label="Tia"
      className="flex h-full min-h-0 w-[400px] shrink-0 flex-col border-l border-line bg-card"
    >
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-line-light px-3">
        <AiMark size={15} />
        <span className="flex-1 text-[13px] font-semibold text-ink">Tia</span>
        <IconButton label="Fold Tia away" onClick={onClose}>
          <X size={14} />
        </IconButton>
      </div>
      <div ref={thread} className="min-h-0 flex-1 overflow-auto px-5 py-5">
        {msgs.length === 0 ? (
          <div className="flex flex-col gap-4">
            <AiAvatar size={30} />
            <p className="text-[14px] leading-[1.55] text-ink">
              {empty ? (
                <>
                  Paste your notes and I&apos;ll write the post in {brand}
                  &apos;s voice.
                </>
              ) : (
                <>
                  Ask me for a change. You&apos;ll see each one before it goes
                  in.
                </>
              )}
            </p>
            {empty ? null : (
              <div className="flex flex-col items-start gap-1.5">
                {IDEAS.map((i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => void ask(i)}
                    className="press flex items-center gap-1.5 rounded-sm bg-card px-2.5 py-1.5 text-left text-[13px] text-ink shadow-chip hover:bg-hover"
                  >
                    <Sparkle size={13} className="text-muted" />
                    {i}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <ol className="flex flex-col gap-5">
            {msgs.map((m) =>
              m.who === "you" ? (
                <li
                  key={m.id}
                  className="anim-fade ml-8 rounded-xl bg-paper px-4 py-3 text-[13.5px] leading-[1.6] whitespace-pre-wrap break-words text-ink"
                >
                  {m.text}
                </li>
              ) : (
                <li key={m.id} className="anim-fade flex flex-col gap-2.5">
                  {m.steps.map((s) => (
                    <div
                      key={s.verb}
                      className="flex min-w-0 flex-wrap items-center gap-1.5 text-[13.5px]"
                    >
                      <span className="text-muted">
                        {s.done ? s.verb : `${s.doing}…`}
                      </span>
                      {s.icon === "voice" ? (
                        <Sparkle size={14} className="text-muted" />
                      ) : (
                        <BookOpen size={14} className="text-sage" />
                      )}
                      <span
                        className={`font-medium ${s.done ? "text-ink" : "text-muted"}`}
                      >
                        {s.name}
                      </span>
                    </div>
                  ))}
                  {m.working && !m.steps.length ? (
                    <span className="text-[13.5px] text-muted">
                      Reading the post…
                    </span>
                  ) : null}
                  {m.text ? (
                    <p
                      className={`text-[14px] leading-[1.6] whitespace-pre-wrap break-words ${m.failed ? "text-muted" : "text-ink"}`}
                    >
                      {m.text}
                    </p>
                  ) : null}
                  {m.edits.map((e, i) => (
                    <EditCard
                      key={i}
                      edit={e}
                      onApply={() => apply(m.id, i, e)}
                      onDismiss={() => mark(m.id, i, "dismissed")}
                    />
                  ))}
                </li>
              ),
            )}
          </ol>
        )}
      </div>
      <div className="shrink-0 p-3">
        <TiaInput
          t={chat}
          inputRef={input}
          rows={3}
          placeholder={empty ? "Paste your notes..." : "Ask for a change..."}
        />
      </div>
    </aside>
  );
}

const DONE: Record<Exclude<EditState, "open">, string> = {
  applied: "Applied",
  dismissed: "Dismissed",
  stale: "The post changed since, so this no longer fits",
};

/** A change Tia suggests: the old words struck through, the new ones under them. Nothing changes until Apply. */
function EditCard({
  edit,
  onApply,
  onDismiss,
}: {
  edit: Suggestion;
  onApply: () => void;
  onDismiss: () => void;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-card p-3.5 shadow-rest">
      <span className="text-[12px] font-medium text-muted">
        {edit.label ||
          (edit.field === "body"
            ? "Post"
            : edit.field === "title"
              ? "Title"
              : "Description")}
      </span>
      <p className="text-[13.5px] leading-[1.55] break-words text-muted line-through decoration-faint">
        {edit.find}
      </p>
      <p className="text-[13.5px] leading-[1.55] break-words text-ink">
        {edit.replace}
      </p>
      {edit.state === "open" ? (
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <Button size="sm" icon={<Check size={13} />} onClick={onApply}>
            Apply
          </Button>
          <Button
            size="sm"
            variant="plain"
            icon={<X size={13} />}
            onClick={onDismiss}
          >
            Dismiss
          </Button>
        </div>
      ) : (
        <span className="flex items-center gap-1.5 text-[12.5px] text-muted">
          {edit.state === "applied" ? (
            <Check size={13} />
          ) : edit.state === "stale" ? (
            <Warn size={13} />
          ) : (
            <X size={13} />
          )}
          {DONE[edit.state]}
        </span>
      )}
    </div>
  );
}

// Publish -----------------------------------------------------------------------------------------------------------

function PublishSheet({
  post,
  sites,
  ctx,
  onSites,
  onClose,
  onDone,
  flush,
}: {
  post: Post;
  sites: CmsSite[];
  ctx: Ctx;
  onSites: (s: CmsSite[]) => void;
  onClose: () => void;
  onDone: (p: Post) => void;
  flush: () => Promise<void>;
}) {
  const [cms, setCms] = useState<CmsKind | "">(
    post.published?.cms ?? sites[0]?.kind ?? "",
  );
  const [how, setHow] = useState<"live" | "draft">(
    post.published && !post.published.live ? "draft" : "live",
  );
  const [busy, setBusy] = useState(false);
  const [connecting, setConnecting] = useState<CmsKind | null>(null);
  const site = sites.find((s) => s.kind === cms);
  const words = docWords(post.body);
  const day = today();
  const checks = useMemo(() => {
    const fit = metaFit(post.description);
    return [
      { ok: !!post.title.trim(), label: "Title" },
      { ok: !!post.slug, label: post.slug ? `Slug, ${post.slug}` : "Slug" },
      {
        ok: fit === "ok",
        warn: fit !== "ok" && !!post.description,
        label: `Description, ${post.description.trim().length} of ${META_MAX} characters`,
      },
      { ok: words > 0, label: `${words.toLocaleString()} words` },
    ];
  }, [post.title, post.slug, post.description, words]);
  const ready = !!site && !!post.title.trim() && !!post.slug && words > 0;

  const go = async () => {
    if (!site) return;
    setBusy(true);
    try {
      await flush();
      onDone(
        await publishPost(
          ctx.session,
          ctx.ws,
          post.id,
          site.kind,
          how === "live",
        ),
      );
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
      setBusy(false);
    }
  };
  const disconnect = async (kind: CmsKind) => {
    if (
      !(await askConfirm(`Disconnect ${CMS_NAME[kind]}?`, {
        body: "Posts already there stay.",
        ok: "Disconnect",
        danger: true,
      }))
    )
      return;
    try {
      await removeSite(ctx.session, ctx.ws, kind);
      onSites(sites.filter((s) => s.kind !== kind));
      if (cms === kind) setCms("");
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
    }
  };

  if (connecting)
    return (
      <ConnectSheet
        kind={connecting}
        ctx={ctx}
        onClose={() => setConnecting(null)}
        onDone={(s) => {
          onSites([...sites.filter((x) => x.kind !== s.kind), s]);
          setCms(s.kind);
          setConnecting(null);
        }}
      />
    );

  return (
    <Sheet
      title={post.published ? "Update post" : "Publish"}
      onClose={onClose}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button variant="plain" icon={<X size={14} />} onClick={onClose}>
            Cancel
          </Button>
          <Button
            icon={<Send size={14} />}
            busy={busy}
            disabled={!ready}
            onClick={() => void go()}
          >
            {site
              ? `${post.published?.cms === site.kind ? "Update" : "Publish"} on ${CMS_NAME[site.kind]}`
              : "Publish"}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-7 px-6 py-5">
        <section className="flex flex-col gap-2">
          <h3 className="text-[12.5px] font-medium text-muted">Publish to</h3>
          {sites.length ? (
            <div role="radiogroup" className="flex flex-col gap-2">
              {sites.map((s) => (
                <div key={s.kind} className="group/site relative">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={cms === s.kind}
                    onClick={() => setCms(s.kind)}
                    className={`press flex w-full items-center gap-3 rounded-xl px-3.5 py-3 pr-12 text-left transition-shadow duration-[150ms] ${cms === s.kind ? "shadow-focus" : "shadow-rest hover:shadow-hover"}`}
                  >
                    <NetworkLogo id={s.kind} size={28} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-[13.5px] font-medium text-ink">
                        {CMS_NAME[s.kind]}
                      </span>
                      <span className="truncate text-[12.5px] text-muted">
                        {s.kind === "hubspot" && s.site === "api.hubapi.com"
                          ? "HubSpot blog"
                          : s.site}
                      </span>
                    </span>
                    {cms === s.kind ? <Check size={16} /> : null}
                  </button>
                  <IconButton
                    label={`Disconnect ${CMS_NAME[s.kind]}`}
                    onClick={() => void disconnect(s.kind)}
                    className="absolute top-1/2 right-10 hidden -translate-y-1/2 group-hover/site:flex"
                  >
                    <Trash size={13} />
                  </IconButton>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[13.5px] text-ink">
              Connect your CMS. Tia&apos;s posts go to your own site.
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-1.5">
            {CMS_KINDS.filter((k) => !sites.some((s) => s.kind === k)).map(
              (k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setConnecting(k)}
                  className="press flex h-8 items-center gap-2 rounded-sm bg-card pr-3 pl-1.5 text-[13px] text-ink shadow-chip hover:bg-hover"
                >
                  <NetworkLogo id={k} size={20} />
                  <Plus size={12} className="text-muted" />
                  {CMS_NAME[k]}
                </button>
              ),
            )}
          </div>
        </section>

        <section className="flex flex-col gap-2">
          <h3 className="text-[12.5px] font-medium text-muted">As</h3>
          <Segmented
            value={how}
            onChange={setHow}
            label="Publish as"
            options={[
              {
                value: "live",
                label:
                  post.date && post.date > day
                    ? `Live on ${dayText(post.date)}`
                    : "Live now",
              },
              {
                value: "draft",
                label: `Draft in ${site ? CMS_NAME[site.kind] : "the CMS"}`,
              },
            ]}
          />
        </section>

        <section className="flex flex-col gap-2">
          <h3 className="text-[12.5px] font-medium text-muted">Ready</h3>
          <ul className="flex flex-col gap-2">
            {checks.map((c) => (
              <li
                key={c.label}
                className="flex min-w-0 items-center gap-2 text-[13.5px] break-words text-ink"
              >
                <span
                  className={`flex size-5 shrink-0 items-center justify-center rounded-full ${c.ok ? "bg-sage-wash text-sage" : c.warn ? "bg-butter-wash text-butter" : "bg-chip text-muted"}`}
                >
                  {c.ok ? <Check size={12} /> : <Warn size={12} />}
                </span>
                {c.label}
              </li>
            ))}
            {post.tags.length ? (
              <li className="flex flex-wrap items-center gap-2 text-[13.5px] text-ink">
                <span className="flex size-5 items-center justify-center rounded-full bg-sage-wash text-sage">
                  <Check size={12} />
                </span>
                Tags
                {post.tags.map((t) => (
                  <Badge key={t} tone={tagTone(t)}>
                    {t}
                  </Badge>
                ))}
              </li>
            ) : null}
          </ul>
        </section>
      </div>
    </Sheet>
  );
}

/** What each CMS asks for, in its own words. */
const ASKS: Record<
  CmsKind,
  { site?: string; user?: boolean; secret: string; collection?: boolean }
> = {
  wordpress: { site: "acme.com", user: true, secret: "Application password" },
  webflow: { site: "acme.com", secret: "API token", collection: true },
  shopify: { site: "acme.myshopify.com", secret: "Admin API access token" },
  hubspot: { secret: "Private app access token" },
  ghost: { site: "acme.ghost.io", secret: "Admin API key" },
};

function ConnectSheet({
  kind,
  ctx,
  onClose,
  onDone,
}: {
  kind: CmsKind;
  ctx: Ctx;
  onClose: () => void;
  onDone: (s: CmsSite) => void;
}) {
  const ask = ASKS[kind];
  const [site, setSite] = useState("");
  const [username, setUsername] = useState("");
  const [secret, setSecret] = useState("");
  const [collectionId, setCollectionId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ready =
    !!secret.trim() &&
    (!ask.site || !!site.trim()) &&
    (!ask.user || !!username.trim()) &&
    (!ask.collection || !!collectionId.trim());
  const go = async () => {
    setBusy(true);
    setError("");
    try {
      onDone(
        await connectSite(ctx.session, ctx.ws, {
          kind,
          site,
          secret,
          ...(ask.user ? { username } : {}),
          ...(ask.collection ? { collectionId } : {}),
        }),
      );
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  return (
    <Sheet
      title={`Connect ${CMS_NAME[kind]}`}
      head={
        <span className="flex items-center gap-2.5">
          <NetworkLogo id={kind} size={24} />
          <span className="text-[15px] font-semibold text-ink">
            Connect {CMS_NAME[kind]}
          </span>
        </span>
      }
      onClose={onClose}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button variant="plain" icon={<X size={14} />} onClick={onClose}>
            Cancel
          </Button>
          <Button
            icon={<Check size={14} />}
            busy={busy}
            disabled={!ready}
            onClick={() => void go()}
          >
            Connect
          </Button>
        </div>
      }
    >
      <form
        className="flex flex-col gap-4 px-6 py-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready && !busy) void go();
        }}
      >
        {ask.site ? (
          <Field label={kind === "shopify" ? "Store" : "Site"}>
            <Input
              value={site}
              onChange={(e) => setSite(e.target.value)}
              placeholder={ask.site}
              autoFocus
            />
          </Field>
        ) : null}
        {ask.user ? (
          <Field label="Username">
            <Input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="off"
            />
          </Field>
        ) : null}
        <Field label={ask.secret}>
          <Input
            type="password"
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            autoComplete="off"
            autoFocus={!ask.site}
          />
        </Field>
        {ask.collection ? (
          <Field label="Blog collection ID">
            <Input
              value={collectionId}
              onChange={(e) => setCollectionId(e.target.value)}
              autoComplete="off"
            />
          </Field>
        ) : null}
        {error ? (
          <p
            role="alert"
            className="flex items-start gap-2 text-[13px] break-words text-ink"
          >
            <Warn size={14} className="mt-0.5 shrink-0 text-butter" />
            {error}
          </p>
        ) : null}
        <button type="submit" hidden />
      </form>
    </Sheet>
  );
}
