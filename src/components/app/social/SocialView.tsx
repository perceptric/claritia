"use client";

// Social (docs/social-plan.md): its own sidebar section of Calendar, Posts, Inbox, Analytics and Accounts, a page to
// approve drafts one by one, and Tia on the right of every page. Posts live in Capybaroar, reached through the workspace's brand key; nobody sees
// Capybaroar or a key. Before any account is connected each page shows its own screen under a line to connect one.

import { socialPage } from "@/lib/nav";
import type { SocialView as Accounts } from "@/lib/social/shape";
import { TiaPanel, useTiaHandle } from "../campaigns/TiaPanel";
import { ErrorNote, getJson, invalidate, Loading, Page, useQuery, type ViewProps } from "../ui";
import { AccountsPage, socialKey } from "./AccountsPage";
import { AnalyticsPage } from "./AnalyticsPage";
import { CalendarPage } from "./CalendarPage";
import { InboxPage } from "./InboxPage";
import { isPostKey, useSocialTia } from "./parts";
import { PostEditor } from "./PostEditor";
import { PostsPage } from "./PostsPage";
import { ReviewPage } from "./ReviewPage";

const TIA: Record<string, { title: string; ideas: string[] }> = {
  calendar: { title: "Calendar", ideas: ["Plan a month of LinkedIn posts", "Fill next week's available slots", "Turn my last email into posts"] },
  post: { title: "This post", ideas: ["Shorten the form", "Write a stronger first line", "Write two more versions"] },
  review: { title: "Drafts", ideas: ["Shorten every draft", "Check the drafts for mistakes", "Spread the drafts over two weeks"] },
  posts: { title: "Posts", ideas: ["Rank this month's top posts", "Explain why a post failed", "Write three posts based on the top performer"] },
  inbox: { title: "Inbox", ideas: ["Draft replies to simple messages", "List comments that need my reply", "Like all positive comments"] },
  analytics: { title: "Analytics", ideas: ["Recommend the best time to post on X", "Compare networks by sign-ups", "Compare with last month"] },
  accounts: { title: "Accounts", ideas: ["Rank accounts by posting volume", "Set posting times", "Show who has access to my accounts"] },
};

export function SocialView(props: ViewProps) {
  const { session, ws, id, navigate } = props;
  const p = socialPage(id);
  const accounts = useQuery(socialKey(ws.id), () => getJson<Accounts>(session, `/api/social?workspaceId=${ws.id}`));
  const key = p.page;
  const tia = useTiaHandle(useSocialTia(props, p.id, TIA[key]!.title, () => invalidate(isPostKey(ws.id))));

  const body = () => {
    if (p.page === "accounts") return <AccountsPage {...props} />;
    if (accounts.error) return <Page title="Social"><ErrorNote message={accounts.error} onRetry={accounts.reload} /></Page>;
    if (!accounts.data) return <Page title="Social"><Loading /></Page>;
    if (p.page === "post") return <PostEditor {...props} postId={p.post} tia={tia} />;
    if (p.page === "review") return <ReviewPage {...props} />;
    if (p.page === "posts") return <PostsPage {...props} />;
    if (p.page === "inbox") return <InboxPage {...props} />;
    if (p.page === "analytics") return <AnalyticsPage {...props} />;
    return <CalendarPage {...props} tia={tia} />;
  };

  return (
    <div className="flex h-full min-h-0 flex-col lg:flex-row">
      <div className="min-h-0 min-w-0 flex-1">{body()}</div>
      <TiaPanel h={tia} navigate={navigate} title={TIA[key]!.title} ideas={TIA[key]!.ideas} />
    </div>
  );
}
