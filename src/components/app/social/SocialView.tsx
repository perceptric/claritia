"use client";

// Social (docs/social-plan.md): its own sidebar section of Calendar, Posts, Inbox, Analytics and Accounts, with Tia
// on the right of every page. Posts live in Capybaroar, reached through the workspace's brand key; nobody sees
// Capybaroar or a key. Before any account is connected the section opens on its first screen.

import { socialPage } from "@/lib/nav";
import type { SocialView as Accounts } from "@/lib/social/shape";
import { ToolIntro } from "../ToolIntro";
import { TiaPanel, useTiaHandle } from "../campaigns/TiaPanel";
import { Button, ErrorNote, errorText, getJson, invalidate, Loading, Page, useQuery, type ViewProps } from "../ui";
import { AccountsPage, socialKey } from "./AccountsPage";
import { AnalyticsPage } from "./AnalyticsPage";
import { CalendarPage } from "./CalendarPage";
import { InboxPage } from "./InboxPage";
import { isPostKey, useSocialTia } from "./parts";
import { PostEditor } from "./PostEditor";
import { PostsPage } from "./PostsPage";

const TIA: Record<string, { title: string; ideas: string[] }> = {
  calendar: { title: "Calendar", ideas: ["Fill next week's free slots", "Move X posts to the afternoon", "Turn my last email into posts"] },
  post: { title: "This post", ideas: ["Make it shorter", "Write a stronger first line", "Write 2 more versions"] },
  posts: { title: "Posts", ideas: ["Which posts did best this month?", "Why did a post fail?", "Write 3 more like the best one"] },
  inbox: { title: "Inbox", ideas: ["Answer the easy ones", "Which comments need me?", "Like every kind comment"] },
  analytics: { title: "Analytics", ideas: ["Best time to post on X", "Which network brings sign-ups?", "Compare with last month"] },
  accounts: { title: "Accounts", ideas: ["Which accounts post the most?", "Set posting times", "Who can post as me?"] },
  start: { title: "Social", ideas: ["Plan a month of LinkedIn posts", "Turn my last email into posts", "Post about our next event"] },
};

export function SocialView(props: ViewProps) {
  const { session, ws, id, navigate } = props;
  const p = socialPage(id);
  const accounts = useQuery(socialKey(ws.id), () => getJson<Accounts>(session, `/api/social?workspaceId=${ws.id}`));
  const none = !!accounts.data && accounts.data.channels.length === 0;
  const key = none && p.page !== "accounts" ? "start" : p.page;
  const tia = useTiaHandle(useSocialTia(props, p.id, TIA[key]!.title, () => invalidate(isPostKey(ws.id))));

  const body = () => {
    if (p.page === "accounts") return <AccountsPage {...props} />;
    if (accounts.error) return <Page title="Social"><ErrorNote message={errorText(accounts.error)} onRetry={accounts.reload} /></Page>;
    if (!accounts.data) return <Page title="Social"><Loading /></Page>;
    if (none)
      return (
        <Page title="Social">
          <ToolIntro
            drawing="campaigns"
            title="Post to every network from one calendar"
            lead={accounts.data.on ? "Connect your company pages and your team's accounts. Tia writes the posts and you approve them." : "Social isn't set up on this server yet."}
            action={accounts.data.on ? <Button onClick={() => navigate("social", "accounts")}>Connect an account</Button> : null}
          />
        </Page>
      );
    if (p.page === "post") return <PostEditor {...props} postId={p.post} />;
    if (p.page === "posts") return <PostsPage {...props} />;
    if (p.page === "inbox") return <InboxPage {...props} />;
    if (p.page === "analytics") return <AnalyticsPage {...props} />;
    return <CalendarPage {...props} />;
  };

  return (
    <div className="flex h-full min-h-0 flex-col lg:flex-row">
      <div className="min-h-0 min-w-0 flex-1">{body()}</div>
      <TiaPanel h={tia} navigate={navigate} title={TIA[key]!.title} ideas={TIA[key]!.ideas} />
    </div>
  );
}
