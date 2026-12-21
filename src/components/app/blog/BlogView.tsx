"use client";

// Blog (docs/blog-plan.md), in place of Landing pages: a database of posts like Notion's, and each post a page with
// its properties (authors, slug, tags, publish date), the Notion-like editor and Tia on the right, who writes a post
// from notes in the brand's voice and suggests changes that go in only on Apply. Publish sends the post to the team's
// own CMS (WordPress, Webflow, HubSpot, Shopify, Ghost, Framer), the Arrowsterr way: there is no hosted blog.
// This is the demo: sample posts in memory, no saving.

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { DocJson } from "@/lib/campaigns/shape";
import { CHAT_MODEL, type TiaModel } from "@/lib/ai/chatModel";
import {
  docText,
  docWords,
  metaFit,
  postUrl,
  readMinutes,
  slugify,
  statusOf,
  META_MAX,
  type CmsSite,
  type Post,
  type PostStatus,
} from "@/lib/blog/post";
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
  User,
  Users,
  Warn,
  X,
} from "../../Icons";
import { AiAvatar, AiMark } from "../Ai";
import { TiaInput, type TiaChat } from "../AgentBar";
import { DatePick } from "../DatePick";
import { DocEditor } from "../editor/DocEditor";
import { NetworkLogo } from "../NetworkLogo";
import { Sheet } from "../Sheet";
import {
  Avatar,
  Badge,
  Button,
  IconButton,
  Page,
  Segmented,
  Td,
  Th,
  type Tone,
  type ViewProps,
} from "../ui";
import {
  BRAND,
  DRAFT,
  MEMBERS,
  POSTS,
  SAMPLE_NOTES,
  SITES,
  TIGHTER_INTRO,
} from "./demo";

const TODAY = "2026-12-21";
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
const memberName = (id: string) =>
  MEMBERS.find((m) => m.id === id)?.label ?? id;
const dayText = (d: string) =>
  new Date(`${d}T12:00:00`).toLocaleDateString("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
const STEP_MS = 700;

/** The workspace's name, for "Read <brand>'s writing voice". */
const BrandName = createContext(BRAND);

export function BlogView({ ws }: ViewProps) {
  const [posts, setPosts] = useState<Post[]>(POSTS);
  const [sites, setSites] = useState<CmsSite[]>(SITES);
  const [open, setOpen] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const post = posts.find((p) => p.id === open) ?? null;
  const patch = (id: string, change: Partial<Post>) =>
    setPosts((all) =>
      all.map((p) =>
        p.id === id
          ? { ...p, ...change, updated: new Date().toISOString() }
          : p,
      ),
    );

  const create = () => {
    const id = `p${Date.now()}`;
    setPosts((all) => [
      {
        id,
        title: "",
        description: "",
        slug: "",
        tags: [],
        authors: ["m1"],
        date: null,
        status: "draft",
        published: null,
        updated: new Date().toISOString(),
        body: { type: "doc", content: [] },
      },
      ...all,
    ]);
    setFresh(id);
    setOpen(id);
  };

  if (post)
    return (
      <BrandName.Provider value={ws?.name || BRAND}>
        <PostPage
          key={post.id}
          post={post}
          sites={sites}
          fresh={fresh === post.id}
          onBack={() => setOpen(null)}
          onChange={(c) => patch(post.id, c)}
          onConnect={(id) =>
            setSites((all) =>
              all.map((s) =>
                s.id === id
                  ? { ...s, connected: true, site: s.site || "momos.com" }
                  : s,
              ),
            )
          }
        />
      </BrandName.Provider>
    );
  return (
    <PostList posts={posts} sites={sites} onOpen={setOpen} onNew={create} />
  );
}

// The database ------------------------------------------------------------------------------------------------------

type View = "all" | PostStatus;

function PostList({
  posts,
  sites,
  onOpen,
  onNew,
}: {
  posts: Post[];
  sites: CmsSite[];
  onOpen: (id: string) => void;
  onNew: () => void;
}) {
  const [view, setView] = useState<View>("all");
  const count = (s: PostStatus) => posts.filter((p) => p.status === s).length;
  const shown = view === "all" ? posts : posts.filter((p) => p.status === view);
  return (
    <Page
      title="Blog"
      icon={<BookOpen />}
      count={posts.length}
      actions={
        <Button icon={<Plus size={14} />} onClick={onNew}>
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
                <span className="inline-flex items-center gap-1.5">
                  <BookOpen size={13} /> Title
                </span>
              </Th>
              <Th>
                <span className="inline-flex items-center gap-1.5">
                  <Sparkle size={13} /> Status
                </span>
              </Th>
              <Th>
                <span className="inline-flex items-center gap-1.5">
                  <Users size={13} /> Authors
                </span>
              </Th>
              <Th>
                <span className="inline-flex items-center gap-1.5">
                  <Tag size={13} /> Tags
                </span>
              </Th>
              <Th>
                <span className="inline-flex items-center gap-1.5">
                  <CalendarIcon size={13} /> Publish date
                </span>
              </Th>
              <Th>
                <span className="inline-flex items-center gap-1.5">
                  <Globe size={13} /> Published to
                </span>
              </Th>
              <Th className="text-right">Words</Th>
            </tr>
          </thead>
          <tbody>
            {shown.map((p) => {
              const site = sites.find((s) => s.id === p.published?.cms);
              return (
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
                    <Badge tone={STATUS[p.status].tone} dot>
                      {STATUS[p.status].label}
                    </Badge>
                  </Td>
                  <Td>
                    <span className="flex items-center gap-1.5">
                      <Avatar
                        label={memberName(p.authors[0] ?? "")}
                        size={20}
                      />
                      <span className="text-body">
                        {p.authors.length === 1
                          ? memberName(p.authors[0]!)
                          : `${memberName(p.authors[0]!)} +${p.authors.length - 1}`}
                      </span>
                    </span>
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
                    {site && p.published ? (
                      <span
                        className="flex items-center gap-1.5"
                        title={p.published.url}
                      >
                        <NetworkLogo id={site.kind} size={16} />
                        <span className="max-w-[180px] truncate text-body">
                          {site.site}
                        </span>
                      </span>
                    ) : (
                      <span className="text-faint">—</span>
                    )}
                  </Td>
                  <Td className="text-right text-body tabular-nums">
                    {docWords(p.body).toLocaleString()}
                  </Td>
                </tr>
              );
            })}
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

function PostPage({
  post,
  sites,
  fresh,
  onBack,
  onChange,
  onConnect,
}: {
  post: Post;
  sites: CmsSite[];
  fresh: boolean;
  onBack: () => void;
  onChange: (c: Partial<Post>) => void;
  onConnect: (id: string) => void;
}) {
  const [rev, setRev] = useState(0);
  const [tia, setTia] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const words = docWords(post.body);
  const site = sites.find((s) => s.id === post.published?.cms);
  // A change from Tia replaces the body, so the editor loads it again.
  const replaceBody = (body: DocJson, more: Partial<Post> = {}) => {
    onChange({ body, ...more });
    setRev((r) => r + 1);
  };

  return (
    <Page
      title={post.title || "Untitled"}
      trail={[{ label: "Blog", onClick: onBack }]}
      badge={
        <Badge tone={STATUS[post.status].tone} dot>
          {STATUS[post.status].label}
        </Badge>
      }
      actions={
        <>
          {post.published ? (
            <Button
              variant="ghost"
              icon={<ExternalLink size={14} />}
              onClick={() =>
                window.open(
                  `https://${post.published!.url}`,
                  "_blank",
                  "noopener",
                )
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
          <Button icon={<Send size={14} />} onClick={() => setPublishing(true)}>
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
              onChange={(title) =>
                onChange({
                  title,
                  ...(post.published ||
                  (post.slug && post.slug !== slugify(post.title))
                    ? {}
                    : { slug: slugify(title) }),
                })
              }
              placeholder="Untitled"
              label="Title"
              className="mt-4 text-[36px] leading-[1.15] font-semibold tracking-[-0.02em] text-ink"
            />
            <Grow
              value={post.description}
              onChange={(description) => onChange({ description })}
              placeholder="Add a description"
              label="Description"
              className="mt-3 text-[16px] leading-[1.55] text-body"
            />

            <dl className="mt-7 flex flex-col gap-0.5">
              <Prop icon={<User />} label="Authors">
                <Authors
                  value={post.authors}
                  onChange={(authors) => onChange({ authors })}
                />
              </Prop>
              <Prop icon={<Link />} label="Slug">
                <input
                  aria-label="Slug"
                  value={post.slug}
                  placeholder="Empty"
                  onChange={(e) =>
                    onChange({
                      slug: slugify(e.target.value.replace(/\s/g, "-")) || "",
                    })
                  }
                  className="h-8 w-full min-w-0 rounded-sm bg-transparent px-2 text-[14px] text-ink outline-none placeholder:text-faint hover:bg-hover focus:bg-hover"
                />
              </Prop>
              <Prop icon={<Tag />} label="Tags">
                <Tags
                  value={post.tags}
                  onChange={(tags) => onChange({ tags })}
                />
              </Prop>
              <Prop icon={<CalendarIcon />} label="Publish date">
                <div className="px-1">
                  <DatePick
                    value={post.date ?? ""}
                    onChange={(d) =>
                      onChange({
                        date: d || null,
                        status: post.published
                          ? "published"
                          : statusOf(
                              { published: null, date: d || null },
                              TODAY,
                            ),
                      })
                    }
                    label="Publish date"
                    placeholder={post.date ? undefined : "Pick a date"}
                    plain
                  />
                </div>
              </Prop>
              {post.published && site ? (
                <Prop icon={<Globe />} label="Published to">
                  <a
                    href={`https://${post.published.url}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex h-8 min-w-0 items-center gap-2 rounded-sm px-2 text-[14px] text-ink hover:bg-hover"
                  >
                    <NetworkLogo id={site.kind} size={16} />
                    <span className="truncate">{post.published.url}</span>
                    <ArrowUpRight size={13} className="text-muted" />
                  </a>
                </Prop>
              ) : null}
            </dl>

            <div className="mt-6 flex items-center justify-end border-b border-line pb-2 text-[12.5px] text-muted tabular-nums">
              {words.toLocaleString()} words · {readMinutes(words)} min read
            </div>

            <div className="mt-4 [&_.doc-editor]:ml-[calc(var(--doc-gutter)*-1)]">
              <DocEditor
                value={post.body}
                docKey={`${post.id}:${rev}`}
                onSave={(body) => onChange({ body })}
                people={MEMBERS}
                placeholder="Write, or ask Tia to draft it from your notes"
              />
            </div>
          </article>
        </div>
        {tia ? (
          <PostTia
            post={post}
            fresh={fresh}
            onClose={() => setTia(false)}
            onDraft={(d) => replaceBody(d.body, d)}
            onBody={(b) => replaceBody(b)}
            onChange={onChange}
          />
        ) : null}
      </div>
      {publishing ? (
        <PublishSheet
          post={post}
          sites={sites}
          onConnect={onConnect}
          onClose={() => setPublishing(false)}
          onDone={(cms, live) => {
            const s = sites.find((x) => x.id === cms)!;
            onChange({
              published: { cms, url: postUrl(s.site, post.slug) },
              status: live ? "published" : post.status,
              date: post.date ?? TODAY,
            });
            setPublishing(false);
          }}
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
  onChange,
}: {
  value: string[];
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
              <Avatar label={memberName(id)} size={18} />
              {memberName(id)}
            </span>
          ))
        ) : (
          <span className="px-1 text-[14px] text-faint">Empty</span>
        )}
      </button>
      <Pop open={open} onClose={() => setOpen(false)}>
        {MEMBERS.map((m) => {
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
type Edit = {
  label: string;
  from: string;
  to: string;
  state: "open" | "applied" | "dismissed";
  apply: () => void;
};
type Msg =
  | { id: number; who: "you"; text: string }
  | {
      id: number;
      who: "tia";
      steps: Step[];
      text: string;
      edit?: Edit;
      working: boolean;
    };

const IDEAS = [
  "Turn my notes into a post",
  "Tighten the intro",
  "Fit the meta description",
  "Suggest five titles",
];

function PostTia({
  post,
  fresh,
  onClose,
  onDraft,
  onBody,
  onChange,
}: {
  post: Post;
  fresh: boolean;
  onClose: () => void;
  onDraft: (d: typeof DRAFT) => void;
  onBody: (b: DocJson) => void;
  onChange: (c: Partial<Post>) => void;
}) {
  const brand = useContext(BrandName);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [model, setModel] = useState<TiaModel>(CHAT_MODEL);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const thread = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = thread.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [msgs]);
  const seq = useRef(0);
  const latest = useRef(post);
  useEffect(() => {
    latest.current = post;
  }, [post]);
  // A new post opens with the box ready for notes.
  useEffect(() => {
    if (fresh) input.current?.focus();
  }, [fresh]);

  const say = (m: Omit<Extract<Msg, { who: "tia" }>, "id" | "who">) => {
    const id = ++seq.current;
    setMsgs((all) => [...all, { id, who: "tia", ...m }]);
    return id;
  };
  const update = (
    id: number,
    f: (
      m: Extract<Msg, { who: "tia" }>,
    ) => Partial<Extract<Msg, { who: "tia" }>>,
  ) =>
    setMsgs((all) =>
      all.map((m) => (m.id === id && m.who === "tia" ? { ...m, ...f(m) } : m)),
    );
  const setEdit = (id: number, state: Edit["state"]) =>
    update(id, (m) => ({ edit: m.edit ? { ...m.edit, state } : undefined }));

  const write = () => {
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
      working: true,
    });
    setTimeout(
      () =>
        update(id, (m) => ({
          steps: [
            { ...m.steps[0]!, done: true },
            {
              verb: "Created",
              doing: "Writing",
              name: DRAFT.title,
              icon: "post",
              done: false,
            },
          ],
        })),
      STEP_MS,
    );
    setTimeout(() => {
      onDraft(DRAFT);
      update(id, (m) => ({
        steps: m.steps.map((s) => ({ ...s, done: true })),
        working: false,
        text: "Here's the draft. Your three notes are the sections, and it opens on the five-minute window, since that's the one teams skip. I filled in the description, slug and tags too.",
      }));
      setBusy(false);
    }, STEP_MS * 2.4);
  };

  const tighten = () => {
    const first = docText(latest.current.body).split("\n")[0] ?? "";
    if (!first)
      return say({
        steps: [],
        working: false,
        text: "There's no intro yet. Paste your notes and I'll write the post first.",
      });
    const id = say({
      steps: [],
      working: false,
      text: "One line in place of two, so the reader gets to the point sooner:",
      edit: {
        label: "Intro",
        from: first,
        to: TIGHTER_INTRO,
        state: "open",
        apply: () => {
          const body = latest.current.body;
          const content = [...(body.content ?? [])] as { type: string }[];
          const at = content.findIndex((n) => n.type === "paragraph");
          if (at >= 0)
            content[at] = {
              type: "paragraph",
              content: [{ type: "text", text: TIGHTER_INTRO }],
            } as never;
          onBody({ type: "doc", content });
          setEdit(id, "applied");
        },
      },
    });
  };

  const fitMeta = () => {
    const from = latest.current.description;
    const to =
      "Most welcome emails go out too late and ask for too much. Three fixes, each an afternoon's work, that lift every email you send after it.";
    const id = say({
      steps: [],
      working: false,
      text: `Search shows about ${META_MAX} characters, so this one fits and still says what the post gives:`,
      edit: {
        label: "Description",
        from: from || "Empty",
        to,
        state: "open",
        apply: () => (onChange({ description: to }), setEdit(id, "applied")),
      },
    });
  };

  const ask = async (words: string) => {
    const w = words.trim();
    if (!w || busy) return;
    setMsgs((all) => [...all, { id: ++seq.current, who: "you", text: w }]);
    setText("");
    const l = w.toLowerCase();
    if (/intro|tighten|shorter/.test(l)) tighten();
    else if (/meta|description/.test(l)) fitMeta();
    else if (/title/.test(l))
      say({
        steps: [],
        working: false,
        text: "Your welcome email has five minutes\nThe five-minute welcome email\nOne ask: welcome emails that get clicked\nWhy your welcome email gets ignored\nSend it now: three welcome email fixes",
      });
    else {
      setBusy(true);
      write();
    }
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
              Paste your notes and I&apos;ll write the post in {brand}&apos;s
              voice. Or ask me to change what&apos;s here.
            </p>
            <div className="flex flex-col items-start gap-1.5">
              <button
                type="button"
                onClick={() => (
                  setText(SAMPLE_NOTES),
                  requestAnimationFrame(() => input.current?.focus())
                )}
                className="press flex items-center gap-1.5 rounded-sm bg-card px-2.5 py-1.5 text-left text-[13px] text-ink shadow-chip hover:bg-hover"
              >
                <Sparkle size={13} className="text-muted" />
                Use sample notes
              </button>
              {IDEAS.slice(1).map((i) => (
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
          </div>
        ) : (
          <ol className="flex flex-col gap-5">
            {msgs.map((m) =>
              m.who === "you" ? (
                <li
                  key={m.id}
                  className="anim-fade ml-8 rounded-xl bg-paper px-4 py-3 text-[13.5px] leading-[1.6] whitespace-pre-wrap text-ink"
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
                  {m.text ? (
                    <p className="text-[14px] leading-[1.6] whitespace-pre-wrap text-ink">
                      {m.text}
                    </p>
                  ) : null}
                  {m.edit ? (
                    <EditCard
                      edit={m.edit}
                      onDismiss={() => setEdit(m.id, "dismissed")}
                    />
                  ) : null}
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
          placeholder="Paste notes, or ask for a change..."
        />
      </div>
    </aside>
  );
}

/** A change Tia suggests: the old words struck through, the new ones under them. Nothing changes until Apply. */
function EditCard({ edit, onDismiss }: { edit: Edit; onDismiss: () => void }) {
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-card p-3.5 shadow-rest">
      <span className="text-[12px] font-medium text-muted">{edit.label}</span>
      <p className="text-[13.5px] leading-[1.55] text-muted line-through decoration-faint">
        {edit.from}
      </p>
      <p className="text-[13.5px] leading-[1.55] text-ink">{edit.to}</p>
      {edit.state === "open" ? (
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <Button size="sm" icon={<Check size={13} />} onClick={edit.apply}>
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
          {edit.state === "applied" ? <Check size={13} /> : <X size={13} />}
          {edit.state === "applied" ? "Applied" : "Dismissed"}
        </span>
      )}
    </div>
  );
}

// Publish -----------------------------------------------------------------------------------------------------------

function PublishSheet({
  post,
  sites,
  onConnect,
  onClose,
  onDone,
}: {
  post: Post;
  sites: CmsSite[];
  onConnect: (id: string) => void;
  onClose: () => void;
  onDone: (cms: string, live: boolean) => void;
}) {
  const connected = sites.filter((s) => s.connected);
  const [cms, setCms] = useState(post.published?.cms ?? connected[0]?.id ?? "");
  const [how, setHow] = useState<"live" | "draft">("live");
  const [busy, setBusy] = useState(false);
  const site = sites.find((s) => s.id === cms);
  const checks = useMemo(() => {
    const fit = metaFit(post.description);
    return [
      { ok: !!post.title.trim(), label: "Title" },
      {
        ok: !!post.slug,
        label: post.slug ? `Slug, /blog/${post.slug}` : "Slug",
      },
      {
        ok: fit === "ok",
        warn: fit !== "ok" && !!post.description,
        label: `Description, ${post.description.trim().length} of ${META_MAX} characters`,
      },
      {
        ok: docWords(post.body) > 0,
        label: `${docWords(post.body).toLocaleString()} words`,
      },
    ];
  }, [post]);
  const ready =
    !!site && !!post.title.trim() && !!post.slug && docWords(post.body) > 0;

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
            onClick={() => {
              setBusy(true);
              setTimeout(() => onDone(cms, how === "live"), 1100);
            }}
          >
            {site
              ? `${post.published ? "Update" : "Publish"} on ${site.name}`
              : "Publish"}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-7 px-6 py-5">
        <section className="flex flex-col gap-2">
          <h3 className="text-[12.5px] font-medium text-muted">Publish to</h3>
          <div role="radiogroup" className="flex flex-col gap-2">
            {connected.map((s) => (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={cms === s.id}
                onClick={() => setCms(s.id)}
                className={`press flex items-center gap-3 rounded-xl px-3.5 py-3 text-left transition-shadow duration-[150ms] ${cms === s.id ? "shadow-focus" : "shadow-rest hover:shadow-hover"}`}
              >
                <NetworkLogo id={s.kind} size={28} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-[13.5px] font-medium text-ink">
                    {s.name}
                  </span>
                  <span className="truncate text-[12.5px] text-muted">
                    {postUrl(s.site, post.slug || "…")}
                  </span>
                </span>
                {cms === s.id ? <Check size={16} /> : null}
              </button>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {sites
              .filter((s) => !s.connected)
              .map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onConnect(s.id)}
                  className="press flex h-8 items-center gap-2 rounded-sm bg-card pr-3 pl-1.5 text-[13px] text-ink shadow-chip hover:bg-hover"
                >
                  <NetworkLogo id={s.kind} size={20} />
                  <Plus size={12} className="text-muted" />
                  {s.name}
                </button>
              ))}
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
                  post.date && post.date > TODAY
                    ? `Live on ${dayText(post.date)}`
                    : "Live now",
              },
              { value: "draft", label: `Draft in ${site?.name ?? "the CMS"}` },
            ]}
          />
        </section>

        <section className="flex flex-col gap-2">
          <h3 className="text-[12.5px] font-medium text-muted">Ready</h3>
          <ul className="flex flex-col gap-2">
            {checks.map((c) => (
              <li
                key={c.label}
                className="flex items-center gap-2 text-[13.5px] text-ink"
              >
                <span
                  className={`flex size-5 items-center justify-center rounded-full ${c.ok ? "bg-sage-wash text-sage" : c.warn ? "bg-butter-wash text-butter" : "bg-chip text-muted"}`}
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
