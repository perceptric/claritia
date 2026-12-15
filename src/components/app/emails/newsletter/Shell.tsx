"use client";

// One newsletter (docs/newsletter-v3-plan.md, Screens): its own menu on the left (Home, Posts, Subscribers, Stats,
// Grow, Website, Settings) that sits above the page on phones, and the page for the tab picked. A post's writer,
// publish and live pages open full width, without the menu.

import { useState } from "react";
import type { NewsletterTab } from "@/lib/nav";
import { homePath } from "@/lib/newsletters/paths";
import { BarChart, ExternalLink, FileText, Globe, HomeIcon, Pencil, Settings as SettingsIcon, Users, Bolt } from "../../../Icons";
import { Button, errorText, invalidate, must, Page, type ViewProps } from "../../ui";
import { toast } from "../../Toaster";
import { Logo, n, origin, overviewKey, type Pub } from "../newsletterParts";
import { MENU, TAB_LABEL } from "./data";
import { blankPost } from "./doc";
import { PostPicker } from "./Templates";

export type ShellProps = ViewProps & { pub: Pub; tab: NewsletterTab; reload: () => void };

const ICONS: Partial<Record<NewsletterTab, React.ComponentType<{ size?: number }>>> = {
  home: HomeIcon,
  posts: FileText,
  subscribers: Users,
  stats: BarChart,
  grow: Bolt,
  website: Globe,
  settings: SettingsIcon,
};

// The scheme at the start of an address: "https://" in "https://x.com"; nothing in "x.com".
const SCHEME = /^https?:\/\//;

export const tabPath = (pub: Pub, tab: NewsletterTab) => (tab === "home" ? `newsletters/${pub.topic_id}` : `newsletters/${pub.topic_id}/${tab}`);

/** Make a draft post and open it in the writer; `title` fills its title (a Tia idea). */
export function useNewPost({ sb, ws, pub, navigate }: ViewProps & { pub: Pub }) {
  const [busy, setBusy] = useState(false);
  // The New post picker (docs/transactional-newsletter-v4-plan.md K3): Blank, the team's templates and the starters.
  const [choosing, setChoosing] = useState(false);
  const picker = choosing ? (
    <PostPicker
      sb={sb}
      ws={ws}
      topicId={pub.topic_id}
      onClose={() => setChoosing(false)}
      onMade={(id) => {
        setChoosing(false);
        invalidate(overviewKey(ws.id));
        navigate("emails", `newsletters/${pub.topic_id}/write/${id}`);
      }}
    />
  ) : null;
  const start = async (title?: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const id = must(await sb.rpc("publication_issue_new", { p_topic: pub.topic_id, p_doc: blankPost() })) as string;
      invalidate(overviewKey(ws.id));
      navigate("emails", `newsletters/${pub.topic_id}/write/${id}`, title ? `title=${encodeURIComponent(title)}` : undefined);
    } catch (e) {
      toast({ text: errorText(e), tone: "error" });
      setBusy(false);
    }
  };
  return { start, busy, choose: () => setChoosing(true), picker };
}

export function Shell(props: ShellProps & { actions?: React.ReactNode; children: React.ReactNode }) {
  const { pub, tab, navigate } = props;
  const site = `${origin()}${homePath(pub.slug)}`;
  const { choose, picker } = useNewPost(props);
  return (
    <>
    {picker}
    <Page
      title={pub.name}
      back={{ label: "Newsletters", onClick: () => navigate("emails", "newsletters") }}
      actions={
        <>
          {props.actions}
          {pub.archive_on ? (
            <Button variant="ghost" onClick={() => window.open(site, "_blank", "noopener")}>
              View site <ExternalLink size={13} />
            </Button>
          ) : null}
          <Button onClick={choose}>
            <Pencil size={14} /> New post
          </Button>
        </>
      }
    >
      <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-6 md:flex-row md:items-start">
        <nav aria-label={pub.name} className="flex min-w-0 flex-col gap-3 md:sticky md:top-0 md:w-[208px] md:shrink-0">
          <div className="hidden min-w-0 items-center gap-2.5 px-2 md:flex">
            <Logo pub={pub} size={32} />
            <div className="flex min-w-0 flex-col">
              <span className="text-[13.5px] font-medium break-words text-ink">{pub.name}</span>
              <span className="truncate text-[12px] text-muted" title={site}>
                {site.replace(SCHEME, "")}
              </span>
            </div>
          </div>
          <ul className="flex flex-wrap gap-1 md:flex-col md:flex-nowrap">
            {MENU.map((t) => {
              const Icon = ICONS[t]!;
              const on = t === tab;
              return (
                <li key={t} className="min-w-0">
                  <button
                    type="button"
                    aria-current={on ? "page" : undefined}
                    onClick={() => navigate("emails", tabPath(pub, t))}
                    className={`press flex h-9 w-full min-w-0 items-center gap-2.5 rounded-sm px-3 text-[13.5px] transition-colors duration-[120ms] ${on ? "bg-card font-medium text-ink shadow-chip" : "text-body hover:bg-hover hover:text-ink"}`}
                  >
                    <span className="flex shrink-0 text-muted">
                      <Icon size={15} />
                    </span>
                    <span className="flex-1 text-left">{TAB_LABEL[t]}</span>
                    {t === "subscribers" ? <span className="text-[12px] text-faint tabular-nums">{n(pub.subscribers)}</span> : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="flex min-w-0 flex-1 flex-col gap-6">{props.children}</div>
      </div>
    </Page>
    </>
  );
}
