"use client";

// Social › Posts (docs/social-plan.md): every post from 60 days back to 60 days ahead in one table, by status, with
// filters for account, campaign and who made it. A failed post says why and can go out again.

import { useState } from "react";
import { inTab, POST_TABS, postTitle, type Post, type PostTab } from "@/lib/social/shape";
import { ListIcon, Plus } from "../../Icons";
import { AiTag } from "../Ai";
import { Select } from "../Select";
import { toast } from "../Toaster";
import { Button, Empty, ErrorNote, errorText, invalidate, Loading, Page, postJson, Tabs, Td, Th, type ViewProps } from "../ui";
import { Account, isPostsKey, NoAccounts, noAccounts, PostStatusTag, useAccounts, usePosts, when } from "./parts";

const DAY_MS = 86_400_000;
const SPAN_DAYS = 60;
const TAB_LABEL: Record<PostTab, string> = { all: "All", drafts: "Drafts", scheduled: "Scheduled", posted: "Posted", failed: "Failed" };
const MADE_BY = [
  { value: "", label: "Anyone" },
  { value: "tia", label: "Tia" },
  { value: "person", label: "People" },
];

export function PostsPage(props: ViewProps) {
  const { session, ws, navigate } = props;
  const accounts = useAccounts(props);
  const [range] = useState(() => {
    const now = Date.now();
    return { from: new Date(now - SPAN_DAYS * DAY_MS), to: new Date(now + SPAN_DAYS * DAY_MS) };
  });
  const q = usePosts(props, range.from, range.to);
  const [tab, setTab] = useState<PostTab>("all");
  const [account, setAccount] = useState("");
  const [plan, setPlan] = useState("");
  const [madeBy, setMadeBy] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  const retry = async (p: Post) => {
    setBusy(p.id);
    try {
      await postJson(session, "/api/social/posts", { workspaceId: ws.id, action: "retry", id: p.id });
      toast("Sending again");
      invalidate(isPostsKey(ws.id));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy("");
    }
  };

  const body = () => {
    if (q.error) return <ErrorNote message={errorText(q.error)} onRetry={q.reload} />;
    if (!q.data) return <Loading />;
    const { channels, posts, pieces } = q.data;
    if (!posts.some((p) => p.status !== "deleted")) return <Empty icon={<ListIcon size={20} />} title="No posts yet" />;
    const chans = new Map(channels.map((c) => [c.id, c]));
    const filtered = posts.filter(
      (p) =>
        p.status !== "deleted" &&
        (!account || p.channels.some((c) => c.channel_id === account)) &&
        (!plan || pieces[p.id]?.plan === plan) &&
        (!madeBy || (pieces[p.id]?.made_by ?? "person") === madeBy),
    );
    const rows = filtered.filter((p) => inTab(p, tab)).sort((a, b) => (b.publish_at ?? "").localeCompare(a.publish_at ?? ""));
    const plans = [...new Map(Object.values(pieces).map((x) => [x.plan, x.plan_name])).entries()];
    return (
      <>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Tabs inline value={tab} onChange={setTab} tabs={(Object.keys(POST_TABS) as PostTab[]).map((t) => ({ value: t, label: TAB_LABEL[t], count: filtered.filter((p) => inTab(p, t)).length }))} />
          <span className="flex-1" />
          <Select ariaLabel="Account" value={account} onChange={setAccount} options={[{ value: "", label: "Every account" }, ...channels.map((c) => ({ value: c.id, label: `${c.name} ${c.network_name}` }))]} down />
          {plans.length ? <Select ariaLabel="Campaign" value={plan} onChange={setPlan} options={[{ value: "", label: "Every campaign" }, ...plans.map(([value, label]) => ({ value, label }))]} down /> : null}
          <Select ariaLabel="Made by" value={madeBy} onChange={setMadeBy} options={MADE_BY} down />
        </div>
        <ErrorNote message={error} onClose={() => setError("")} />
        {rows.length ? (
          <div className="min-w-0 overflow-x-auto rounded-xl bg-card shadow-rest">
            <table className="w-full min-w-[640px] border-collapse">
              <thead>
                <tr>
                  <Th>Post</Th>
                  <Th>Status</Th>
                  <Th>Goes out</Th>
                  <Th>Made by</Th>
                  <Th>Campaign</Th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => {
                  const piece = pieces[p.id];
                  const failed = p.status === "failed" ? (p.channels.map((c) => c.error).find(Boolean) ?? "It didn't go out.") : "";
                  return (
                    <tr key={p.id} onClick={() => navigate("social", `post/${p.id}`)} className="cursor-pointer hover:bg-hover">
                      <Td className="max-w-[360px] py-2 whitespace-normal">
                        <button type="button" onClick={() => navigate("social", `post/${p.id}`)} className="block w-full min-w-0 rounded-sm text-left focus-visible:shadow-focus">
                          <span className="block truncate text-ink" title={p.text}>
                            {postTitle(p.text)}
                          </span>
                          <span className="block text-[12px]">
                            <Account c={chans.get(p.channels[0]?.channel_id ?? "")} />
                            {p.channels.length > 1 ? <span className="text-muted">{` and ${p.channels.length - 1} more`}</span> : null}
                          </span>
                          {failed ? <span className="block text-[12px] break-words text-rose">{failed}</span> : null}
                        </button>
                      </Td>
                      <Td>
                        <span className="flex items-center gap-2">
                          <PostStatusTag status={p.status} />
                          {p.status === "failed" ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              busy={busy === p.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                void retry(p);
                              }}
                            >
                              Try again
                            </Button>
                          ) : null}
                        </span>
                      </Td>
                      <Td className="text-muted tabular-nums">{when(p.publish_at) || "Next free slot"}</Td>
                      <Td>{piece?.made_by === "tia" ? <AiTag /> : <span className="text-muted">You</span>}</Td>
                      <Td className="text-muted">{piece?.plan_name ?? ""}</Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-[13px] text-muted">No posts here.</p>
        )}
      </>
    );
  };

  return (
    <Page
      title="Posts"
      actions={
        noAccounts(accounts) ? null : (
          <Button size="sm" onClick={() => navigate("social", "post/new")}>
            <Plus size={14} />
            New post
          </Button>
        )
      }
    >
      {noAccounts(accounts) ? <NoAccounts q={accounts} navigate={navigate} icon={<ListIcon size={20} />} title="No posts yet" /> : <div className="flex min-w-0 flex-col gap-4 pb-16">{body()}</div>}
    </Page>
  );
}
