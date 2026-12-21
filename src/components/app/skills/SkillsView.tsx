"use client";

// Skills (docs/tia-skills-plan.md Part 5): every skill Tia has, in one table with a tab per group and a search, and
// each skill's own page at /skills/<slug> with what it does, its facts, its files read as a preview, and Use in chat,
// which starts a new chat with the skill picked and its first words in the box.

import { useMemo, useState } from "react";
import {
  GROUPS,
  groupLabel,
  matchSkills,
  SKILL_FILE,
  type SkillGroup,
} from "@/lib/agent/skills/format";
import { blocks, type Block, type Inline } from "@/lib/agent/skills/markdown";
import {
  BookOpen,
  Bolt,
  Box,
  Chat,
  Clock,
  FileText,
  Flag,
  Plug,
  Wand,
} from "../../Icons";
import { startChat } from "../AgentBar";
import { SearchBox } from "../emails/ListBar";
import {
  Badge,
  Button,
  Empty,
  ErrorNote,
  errorText,
  getJson,
  Loading,
  Page,
  Tabs,
  Td,
  Th,
  useQuery,
  type ViewProps,
} from "../ui";
import { SkillTile, useSkills, whyNot, type SkillItem } from "./parts";
import { SkillFigure } from "./Figure";
import { hasFigure } from "./figures";

type Tab = "all" | SkillGroup;

export function SkillsView(p: ViewProps) {
  return p.id ? <SkillPage {...p} slug={p.id} /> : <SkillsHome {...p} />;
}

function SkillsHome({ session, ws, navigate }: ViewProps) {
  const skills = useSkills(session, ws.id);
  const [tab, setTab] = useState<Tab>("all");
  const [q, setQ] = useState("");
  const all = useMemo(() => skills.data ?? [], [skills.data]);
  const tabs = [
    { value: "all" as Tab, label: "All", count: all.length },
    ...GROUPS.filter((g) => all.some((s) => s.group === g.key)).map((g) => ({
      value: g.key as Tab,
      label: g.label,
      count: all.filter((s) => s.group === g.key).length,
    })),
  ];
  const shown = useMemo(() => {
    const inTab = tab === "all" ? all : all.filter((s) => s.group === tab);
    if (q.trim()) return matchSkills(inTab, q);
    // Ready ones first, each group together.
    const order = (s: SkillItem) => GROUPS.findIndex((g) => g.key === s.group);
    return [...inTab].sort(
      (a, b) => Number(b.usable) - Number(a.usable) || order(a) - order(b),
    );
  }, [all, tab, q]);

  return (
    <Page title="Skills" count={all.length || undefined} flush>
      <div className="flex min-w-0 flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <div className="min-w-0 flex-1">
          <Tabs inline value={tab} tabs={tabs} onChange={setTab} />
        </div>
        <SearchBox value={q} onChange={setQ} placeholder="Search skills" />
      </div>
      {skills.error ? (
        <div className="p-4">
          <ErrorNote
            message={errorText(skills.error)}
            onRetry={skills.reload}
          />
        </div>
      ) : !skills.data ? (
        <Loading />
      ) : !shown.length ? (
        <Empty drawing="nomatch" title="No skills match" />
      ) : (
        <div className="min-w-0 overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse">
            <thead>
              <tr>
                <Th>Skill</Th>
                <Th className="w-[180px]">Group</Th>
                <Th className="w-[96px]">Speed</Th>
                <Th className="w-[150px]">Gives</Th>
                <Th className="w-[130px]">Status</Th>
              </tr>
            </thead>
            <tbody>
              {shown.map((s) => (
                <tr
                  key={s.key}
                  onClick={() => navigate("skills", s.slug)}
                  className="group/row cursor-pointer transition-colors duration-[120ms] hover:bg-hover"
                >
                  <Td className="!h-auto py-3 !whitespace-normal">
                    <span className="flex min-w-0 items-start gap-3">
                      <SkillTile group={s.group} size={32} />
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <a
                          href={`/skills/${s.slug}`}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            navigate("skills", s.slug);
                          }}
                          className="w-fit rounded-sm text-[13.5px] font-medium break-words text-ink focus-visible:shadow-focus"
                        >
                          {s.title}
                        </a>
                        <span
                          className="line-clamp-2 max-w-[640px] text-[12.5px] leading-relaxed text-muted"
                          title={s.description}
                        >
                          {s.description}
                        </span>
                      </span>
                    </span>
                  </Td>
                  <Td className="text-muted">{groupLabel(s.group)}</Td>
                  <Td>
                    <SpeedLabel speed={s.speed} />
                  </Td>
                  <Td className="text-muted">{s.result}</Td>
                  <Td>
                    {s.usable ? (
                      <Badge tone="green" dot>
                        Ready
                      </Badge>
                    ) : (
                      <Badge>{whyNot(s)}</Badge>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Page>
  );
}

const SpeedLabel = ({ speed }: { speed: SkillItem["speed"] }) => (
  <span className="inline-flex items-center gap-1.5 text-muted">
    {speed === "deep" ? <Clock size={13} /> : <Bolt size={13} />}
    {speed === "deep" ? "Deep" : "Quick"}
  </span>
);

type Full = SkillItem & { files: Record<string, string> };

/** "find_people_in" reads as "Find people in". */
const toolWords = (t: string) => {
  const w = t.replace(/_/g, " ");
  return w.charAt(0).toUpperCase() + w.slice(1);
};

function SkillPage({
  session,
  ws,
  navigate,
  slug,
}: ViewProps & { slug: string }) {
  const one = useQuery<Full>(
    `tia_skill:${ws.id}:${slug}`,
    () =>
      getJson<{ skill: Full }>(
        session,
        `/api/skills?workspaceId=${ws.id}&key=${encodeURIComponent(slug)}`,
      ).then((r) => r.skill),
    { staleMs: 300_000 },
  );
  const [file, setFile] = useState(SKILL_FILE);
  const s = one.data;
  const back = { label: "Skills", onClick: () => navigate("skills") };
  if (one.error)
    return (
      <Page title="Skill" back={back}>
        <ErrorNote message={errorText(one.error)} onRetry={one.reload} />
      </Page>
    );
  if (!s)
    return (
      <Page title="Skill" back={back}>
        <Loading />
      </Page>
    );
  const why = whyNot(s);
  const use = () => {
    startChat(ws.id, s);
    navigate("chat");
  };
  const names = [
    SKILL_FILE,
    ...Object.keys(s.files).filter((n) => n !== SKILL_FILE),
  ];
  const open = s.files[file] !== undefined ? file : SKILL_FILE;

  return (
    <Page
      title={s.title}
      back={back}
      actions={
        <Button
          onClick={use}
          disabled={!s.usable}
          icon={<Chat size={14} />}
          title={why || undefined}
        >
          Use in chat
        </Button>
      }
    >
      <div className="mx-auto flex w-full max-w-[1080px] min-w-0 flex-col gap-8 lg:flex-row lg:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-6">
          <header className="flex min-w-0 flex-col-reverse gap-6 sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              <SkillTile group={s.group} size={44} />
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <h1 className="min-w-0 text-[24px] leading-[30px] font-semibold tracking-[-0.02em] break-words text-ink">
                  {s.title}
                </h1>
                {why ? <Badge>{why}</Badge> : null}
              </div>
              <p className="max-w-[640px] text-[14px] leading-relaxed break-words text-body">
                {s.description}
              </p>
            </div>
            {hasFigure(s.slug) ? (
              <div className="w-full max-w-[320px] shrink-0 self-center rounded-xl bg-card px-2 shadow-rest">
                <SkillFigure slug={s.slug} />
              </div>
            ) : null}
          </header>

          <section
            aria-label="Files"
            className="flex min-w-0 flex-col overflow-hidden rounded-xl bg-card shadow-rest"
          >
            {names.length > 1 ? (
              <div className="border-b border-line px-1.5">
                <Tabs
                  dense
                  bare
                  value={open}
                  tabs={names.map((n) => ({
                    value: n,
                    label: n,
                    icon: <FileText size={13} />,
                  }))}
                  onChange={setFile}
                />
              </div>
            ) : null}
            <div className="min-w-0 px-6 py-5">
              <Markdown md={s.files[open] ?? ""} />
            </div>
          </section>
        </div>

        <aside
          aria-label="About this skill"
          className="flex w-full min-w-0 shrink-0 flex-col gap-1 lg:sticky lg:top-0 lg:w-[280px]"
        >
          <p className="px-1 pb-1 text-[12px] font-medium text-faint">About</p>
          <Fact icon={<Box size={14} />} label="Made by" value="Claritia" />
          <Fact
            icon={<Flag size={14} />}
            label="Group"
            value={groupLabel(s.group)}
          />
          <Fact
            icon={s.speed === "deep" ? <Clock size={14} /> : <Bolt size={14} />}
            label="Speed"
            value={s.speed === "deep" ? "Deep" : "Quick"}
          />
          <Fact icon={<BookOpen size={14} />} label="Gives" value={s.result} />
          <Fact
            icon={<FileText size={14} />}
            label="Files"
            value={String(names.length)}
          />
          {s.needs ? (
            <Fact
              icon={<Plug size={14} />}
              label="Needs"
              value={
                s.needs === "capybaroar" ? "Social connected" : "Blog connected"
              }
            />
          ) : null}
          {s.tools.length ? (
            <div className="mt-3 flex min-w-0 flex-col gap-2 border-t border-line pt-4">
              <p className="flex items-center gap-2 px-1 text-[12px] font-medium text-faint">
                <Wand size={13} />
                What Tia uses
              </p>
              <ul className="flex min-w-0 flex-wrap gap-1.5 px-1">
                {s.tools.map((t) => (
                  <li
                    key={t}
                    className="rounded-sm bg-paper-deep px-2 py-0.5 text-[12px] break-words text-body"
                  >
                    {toolWords(t)}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </aside>
      </div>
    </Page>
  );
}

/** One fact about a skill, as a Notion property row: icon and name on the left, the value on the right. */
function Fact({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex min-h-8 min-w-0 items-center gap-3 rounded-md px-1 text-[13px]">
      <span className="flex w-[104px] shrink-0 items-center gap-2 text-muted">
        {icon}
        {label}
      </span>
      <span className="min-w-0 flex-1 break-words text-ink">{value}</span>
    </div>
  );
}

function Line({ text }: { text: Inline[] }) {
  return (
    <>
      {text.map((t, i) =>
        t.kind === "bold" ? (
          <strong key={i} className="font-semibold text-ink">
            {t.text}
          </strong>
        ) : t.kind === "italic" ? (
          <em key={i}>{t.text}</em>
        ) : t.kind === "code" ? (
          <code
            key={i}
            className="rounded-[4px] bg-paper-deep px-1 py-px font-mono text-[12px] text-ink"
          >
            {t.text}
          </code>
        ) : (
          <span key={i}>{t.text}</span>
        ),
      )}
    </>
  );
}

function BlockView({ b }: { b: Block }) {
  switch (b.kind) {
    case "heading":
      return b.level === 1 ? (
        <h2 className="text-[20px] leading-[26px] font-semibold tracking-[-0.015em] break-words text-ink">
          <Line text={b.text} />
        </h2>
      ) : (
        <h3
          className={`pt-2 font-semibold break-words text-ink ${b.level === 2 ? "text-[15px]" : "text-[13.5px]"}`}
        >
          <Line text={b.text} />
        </h3>
      );
    case "para":
      return (
        <p className="break-words">
          <Line text={b.text} />
        </p>
      );
    case "list": {
      const L = b.ordered ? "ol" : "ul";
      return (
        <L
          className={`flex flex-col gap-1.5 pl-5 ${b.ordered ? "list-decimal" : "list-disc"} marker:text-faint`}
        >
          {b.items.map((it, i) => (
            <li key={i} className="pl-1 break-words">
              <Line text={it} />
            </li>
          ))}
        </L>
      );
    }
    case "quote":
      return (
        <blockquote className="border-l-2 border-line-strong pl-3 break-words text-muted">
          <Line text={b.text} />
        </blockquote>
      );
    case "code":
      return (
        <pre className="overflow-x-auto rounded-md bg-paper px-3 py-2.5 font-mono text-[12px] leading-relaxed text-ink">
          {b.text}
        </pre>
      );
    case "rule":
      return <hr className="border-line" />;
  }
}

/** A skill file, read: headings, lists and words, no raw marks. */
function Markdown({ md }: { md: string }) {
  const list = useMemo(() => blocks(md), [md]);
  return (
    <div className="flex min-w-0 flex-col gap-3 text-[13.5px] leading-relaxed text-body">
      {list.map((b, i) => (
        <BlockView key={i} b={b} />
      ))}
    </div>
  );
}
