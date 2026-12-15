"use client";

// A newsletter's Website (docs/newsletter-v3-plan.md, Screens): the site's address, archive on/off, hide from search,
// RSS, the about text and byline, and the question readers answer after they sign up. v4 (docs/v4-kd.md) adds
// Design, Pages, Posts, Domain and Report beside General.

import { useState } from "react";
import { homePath, rssPath } from "@/lib/newsletters/paths";
import { Copy, ExternalLink, Plus, X } from "../../../Icons";
import { toast } from "../../Toaster";
import { Button, ErrorNote, errorText, Field, Input, invalidate, Loading, must, Segmented, Toggle, useQuery } from "../../ui";
import { SwitchRow, TEXTAREA } from "../Newsletters";
import { Card, copyText, origin, overviewKey } from "../newsletterParts";
import { homeKey } from "./data";
import type { ShellProps } from "./Shell";
import { SiteDesign, siteKey, useSite } from "./SiteDesign";
import { SiteDomain, SiteReport } from "./SiteDomain";
import { SitePages, SitePosts } from "./SitePages";

type Question = { q: string; options: string[] };
type More = { byline: string; signup_question: Question | null };

const moreKey = (t: string) => `publication_more:${t}`;
const ABOUT_MAX = 500;
const BYLINE_MAX = 80;
const QUESTION_MAX = 120;
const ANSWER_MAX = 40;
const MIN_ANSWERS = 2;
const MAX_ANSWERS = 8;
const STARTER: Question = { q: "", options: ["", ""] };

type Part = "general" | "design" | "pages" | "posts" | "domain" | "report";
const PARTS: { value: Part; label: string }[] = [
  { value: "general", label: "General" },
  { value: "design", label: "Design" },
  { value: "pages", label: "Pages" },
  { value: "posts", label: "Posts" },
  { value: "domain", label: "Domain" },
  { value: "report", label: "Report" },
];

export function WebsiteTab(props: ShellProps) {
  const [part, setPart] = useState<Part>("general");
  const site = useSite(props);
  const saved = () => {
    invalidate(siteKey(props.pub.topic_id));
    site.reload();
  };
  const needsSite = part !== "general" && part !== "report";
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[22px] font-semibold tracking-[-0.02em] text-ink">Website</h2>
        <div className="max-w-full overflow-x-auto">
          <Segmented value={part} options={PARTS} onChange={setPart} label="Website" size="sm" />
        </div>
      </div>
      {part === "general" ? <General {...props} /> : null}
      {needsSite && site.error ? <ErrorNote message={site.error} onRetry={site.reload} /> : null}
      {needsSite && !site.data && !site.error ? <Loading /> : null}
      {part === "design" && site.data ? <SiteDesign {...props} site={site.data} onSaved={saved} /> : null}
      {part === "pages" && site.data ? <SitePages {...props} site={site.data} onSaved={saved} /> : null}
      {part === "posts" && site.data ? <SitePosts {...props} site={site.data} onSaved={saved} /> : null}
      {part === "domain" && site.data ? <SiteDomain {...props} site={site.data} onSaved={saved} /> : null}
      {part === "report" ? <SiteReport {...props} /> : null}
    </>
  );
}

function General(props: ShellProps) {
  const { sb, pub } = props;
  const more = useQuery(moreKey(pub.topic_id), async () => must(await sb.from("publications").select("byline, signup_question").eq("topic_id", pub.topic_id).single()) as More);
  const site = `${origin()}${homePath(pub.slug)}`;
  return (
    <>
      <Card title="Address">
        <div className="flex flex-wrap items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-[13.5px] text-ink" title={site}>
            {site}
          </span>
          <Button variant="ghost" size="sm" onClick={() => void copyText(site)}>
            <Copy size={13} /> Copy
          </Button>
          <Button variant="ghost" size="sm" onClick={() => window.open(site, "_blank", "noopener")}>
            Open <ExternalLink size={13} />
          </Button>
        </div>
      </Card>
      <SiteCard {...props} />
      {more.error ? <ErrorNote message={more.error} onRetry={more.reload} /> : null}
      {more.data ? (
        <>
          <AboutCard {...props} byline={more.data.byline} />
          <QuestionCard {...props} question={more.data.signup_question} />
        </>
      ) : (
        <Loading />
      )}
    </>
  );
}

function useSave(props: ShellProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
      invalidate(moreKey(props.pub.topic_id));
      invalidate(homeKey(props.pub.topic_id));
      invalidate(overviewKey(props.ws.id));
      props.reload();
      toast("Saved");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, run };
}

function SiteCard(props: ShellProps) {
  const { sb, ws, pub } = props;
  const { error, setError, run } = useSave(props);
  const set = (k: "archive_on" | "noindex" | "rss_on", v: boolean) => run(async () => void must(await sb.rpc("publication_save", { p_ws: ws.id, p_topic: pub.topic_id, p_values: { [k]: v } })));
  const rss = `${origin()}${rssPath(pub.slug)}`;
  return (
    <Card title="Site">
      <ErrorNote message={error} onClose={() => setError("")} />
      <SwitchRow label="Public site" on={pub.archive_on} onChange={(v) => void set("archive_on", v)} />
      {pub.archive_on ? (
        <>
          <SwitchRow label="Hide from search engines" on={pub.noindex} onChange={(v) => void set("noindex", v)} />
          <SwitchRow label="RSS feed" on={pub.rss_on} onChange={(v) => void set("rss_on", v)} />
          {pub.rss_on ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-muted" title={rss}>
                {rss}
              </span>
              <Button variant="ghost" size="sm" onClick={() => void copyText(rss)}>
                <Copy size={13} /> Copy
              </Button>
            </div>
          ) : null}
        </>
      ) : null}
    </Card>
  );
}

function AboutCard(props: ShellProps & { byline: string }) {
  const { sb, ws, pub } = props;
  const [about, setAbout] = useState(pub.description ?? "");
  const [byline, setByline] = useState(props.byline);
  const { busy, error, setError, run } = useSave(props);
  const dirty = about !== (pub.description ?? "") || byline !== props.byline;
  const save = () =>
    run(async () => {
      must(await sb.rpc("publication_save", { p_ws: ws.id, p_topic: pub.topic_id, p_values: { description: about.trim() } }));
      must(await sb.rpc("publication_more_save", { p_topic: pub.topic_id, p_values: { byline: byline.trim() } }));
    });
  return (
    <Card title="About">
      <ErrorNote message={error} onClose={() => setError("")} />
      <Field label="About">
        <textarea value={about} maxLength={ABOUT_MAX} rows={3} onChange={(e) => setAbout(e.target.value)} className={TEXTAREA} />
      </Field>
      <Field label="Byline">
        <Input value={byline} maxLength={BYLINE_MAX} placeholder="By the team" onChange={(e) => setByline(e.target.value)} />
      </Field>
      <Button className="self-start" onClick={() => void save()} busy={busy} disabled={!dirty}>
        Save
      </Button>
    </Card>
  );
}

function QuestionCard(props: ShellProps & { question: Question | null }) {
  const { sb, pub } = props;
  const [on, setOn] = useState(Boolean(props.question));
  const [q, setQ] = useState<Question>(props.question ?? STARTER);
  const { busy, error, setError, run } = useSave(props);
  const setAnswer = (i: number, v: string) => setQ((o) => ({ ...o, options: o.options.map((x, j) => (j === i ? v : x)) }));
  const save = () =>
    run(async () => {
      const value = on ? { q: q.q.trim(), options: q.options.map((x) => x.trim()) } : null;
      must(await sb.rpc("publication_more_save", { p_topic: pub.topic_id, p_values: { signup_question: value } }));
    });
  return (
    <Card title="Question after signup" aside={<Toggle on={on} onChange={setOn} label="Ask a question after signup" />}>
      <ErrorNote message={error} onClose={() => setError("")} />
      {on ? (
        <>
          <Field label="Question">
            <Input value={q.q} maxLength={QUESTION_MAX} placeholder="What do you do?" onChange={(e) => setQ((o) => ({ ...o, q: e.target.value }))} />
          </Field>
          <div className="flex flex-col gap-2">
            <span className="text-[12.5px] font-medium text-body">Answers</span>
            {q.options.map((x, i) => (
              <div key={i} className="flex min-w-0 items-center gap-2">
                <Input value={x} maxLength={ANSWER_MAX} aria-label={`Answer ${i + 1}`} onChange={(e) => setAnswer(i, e.target.value)} />
                <Button variant="plain" size="sm" aria-label={`Remove answer ${i + 1}`} disabled={q.options.length <= MIN_ANSWERS} onClick={() => setQ((o) => ({ ...o, options: o.options.filter((_, j) => j !== i) }))}>
                  <X size={13} />
                </Button>
              </div>
            ))}
            {q.options.length < MAX_ANSWERS ? (
              <Button variant="ghost" size="sm" className="self-start" onClick={() => setQ((o) => ({ ...o, options: [...o.options, ""] }))}>
                <Plus size={13} /> Add answer
              </Button>
            ) : null}
          </div>
        </>
      ) : null}
      <Button className="self-start" onClick={() => void save()} busy={busy}>
        Save
      </Button>
    </Card>
  );
}
