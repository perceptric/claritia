"use client";

// Which screen of one newsletter is open (docs/newsletter-v3-plan.md, Screens): a tab inside the newsletter's menu,
// or a post's writer, publish step or live page at full width.

import type { NewsletterTab } from "@/lib/nav";
import { Newsletter } from "../Newsletters";
import { HomeTab } from "./HomeTab";
import { PostsTab } from "./PostsTab";
import { Shell, type ShellProps } from "./Shell";

type ScreenProps = Omit<ShellProps, "tab"> & { tab: NewsletterTab; post?: string };

const TABS: Partial<Record<NewsletterTab, (p: ShellProps) => React.ReactNode>> = {
  home: (p) => <HomeTab {...p} />,
  posts: (p) => <PostsTab {...p} />,
};

export function NewsletterScreen(props: ScreenProps) {
  const body = TABS[props.tab];
  if (!body) return <Newsletter {...props} />;
  return <Shell {...props}>{body(props)}</Shell>;
}
