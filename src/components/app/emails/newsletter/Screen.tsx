"use client";

// Which screen of one newsletter is open (docs/newsletter-v3-plan.md, Screens): a tab inside the newsletter's menu,
// or a post's writer, publish step or live page at full width.

import type { NewsletterTab } from "@/lib/nav";
import { Newsletter } from "../Newsletters";
import { GrowTab } from "./GrowTab";
import { HomeTab } from "./HomeTab";
import { PostsTab } from "./PostsTab";
import { SettingsTab } from "./SettingsTab";
import { StatsTab } from "./StatsTab";
import { SubscribersTab } from "./SubscribersTab";
import { WebsiteTab } from "./WebsiteTab";
import { Shell, type ShellProps } from "./Shell";
import { WelcomeScreen, WriterScreen } from "./WriterScreen";
import { LiveScreen, PublishScreen } from "./Publish";

type ScreenProps = Omit<ShellProps, "tab"> & { tab: NewsletterTab; post?: string };

const TABS: Partial<Record<NewsletterTab, (p: ShellProps) => React.ReactNode>> = {
  home: (p) => <HomeTab {...p} />,
  posts: (p) => <PostsTab {...p} />,
  subscribers: (p) => <SubscribersTab {...p} />,
  stats: (p) => <StatsTab {...p} />,
  grow: (p) => <GrowTab {...p} />,
  website: (p) => <WebsiteTab {...p} />,
  settings: (p) => <SettingsTab {...p} />,
};

export function NewsletterScreen(props: ScreenProps) {
  if (props.tab === "write" && props.post) return <WriterScreen key={props.post} {...props} post={props.post} />;
  if (props.tab === "publish" && props.post) return <PublishScreen key={props.post} {...props} post={props.post} />;
  if (props.tab === "live" && props.post) return <LiveScreen key={props.post} {...props} post={props.post} />;
  if (props.tab === "welcome") return <WelcomeScreen {...props} />;
  const body = TABS[props.tab];
  if (!body) return <Newsletter {...props} />;
  return <Shell {...props}>{body(props)}</Shell>;
}
