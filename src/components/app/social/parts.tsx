"use client";

// Parts every Social page shares (docs/social-plan.md): the posts query, times shown on this computer's clock, an
// account's name with its network, a post's status tag, and Tia's chat for the page.

import { useState } from "react";
import { POST_STATUS_LABEL, type PostChannel, type PostStatus, type PostsView, type SocialView } from "@/lib/social/shape";
import { useTiaChat } from "../AgentBar";
import { NetworkLogo } from "../NetworkLogo";
import type { DrawingKind } from "../Drawing";
import { ToolIntro } from "../ToolIntro";
import { Badge, Button, getJson, useQuery, type ViewProps } from "../ui";
import { socialKey } from "./AccountsPage";

export const postsKey = (ws: string, from: string, to: string) => `social-posts:${ws}:${from}:${to}`;
export const isPostsKey = (ws: string) => (k: string) => k.startsWith(`social-posts:${ws}:`);
/** The posts and every open post, after Tia or a person changed one. */
export const isPostKey = (ws: string) => (k: string) => k.startsWith(`social-posts:${ws}:`) || k.startsWith(`social-post:${ws}:`);

/** The posts between two times, with the accounts, each post's campaign piece and the next free slot. */
export function usePosts({ session, ws }: Pick<ViewProps, "session" | "ws">, from: Date, to: Date) {
  const f = from.toISOString();
  const t = to.toISOString();
  return useQuery(postsKey(ws.id, f, t), () => getJson<PostsView>(session, `/api/social/posts?workspaceId=${ws.id}&from=${encodeURIComponent(f)}&to=${encodeURIComponent(t)}`));
}

/** The workspace's accounts, the same query Accounts uses. */
export function useAccounts({ session, ws }: Pick<ViewProps, "session" | "ws">) {
  return useQuery(socialKey(ws.id), () => getJson<SocialView>(session, `/api/social?workspaceId=${ws.id}`));
}
/** True once the accounts are loaded and there are none. */
export const noAccounts = (q: ReturnType<typeof useAccounts>) => !!q.data && q.data.channels.length === 0;

/** A Social page while no account is connected: its drawing, what will show here, and the way to connect one. */
export function NoAccounts({ q, navigate, drawing, title }: { q: ReturnType<typeof useAccounts>; navigate: ViewProps["navigate"]; drawing: DrawingKind; title: string }) {
  const on = q.data?.on ?? true;
  return (
    <ToolIntro
      drawing={drawing}
      title={title}
      lead={on ? "Connect an account to get started." : "Social isn't available on this server yet."}
      action={
        on ? (
          <Button onClick={() => navigate("social", "accounts")}>
            Connect an account
          </Button>
        ) : null
      }
    />
  );
}

type Tone = "gray" | "green" | "amber" | "red" | "sky";
const STATUS_TONE: Record<PostStatus, Tone> = { draft: "gray", review: "amber", scheduled: "sky", publishing: "sky", published: "green", partial: "amber", failed: "red", deleted: "gray" };

export function PostStatusTag({ status }: { status: PostStatus }) {
  return <Badge tone={STATUS_TONE[status]}>{POST_STATUS_LABEL[status]}</Badge>;
}

/** "09:30", on this computer's clock. */
export const clock = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false }) : "");
/** "Mon, Dec 21". */
export const dayName = (d: Date) => d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
/** "Dec 21, 09:30". */
export const when = (iso: string | null) => (iso ? `${new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" })}, ${clock(iso)}` : "");

/** An account as people know it: its name, then its network in gray. */
export function Account({ c }: { c: PostChannel | undefined }) {
  if (!c) return <span className="text-muted">Removed account</span>;
  return (
    <span className="inline-flex min-w-0 items-start gap-1.5 break-words">
      <span className="mt-px">
        <NetworkLogo id={c.network} name={c.network_name} size={16} />
      </span>
      <span className="min-w-0">
        <span className="font-medium text-ink">{c.name}</span> <span className="text-muted">{c.network_name}</span>
      </span>
    </span>
  );
}

/** Where a new post starts: the day picked on the Calendar, read once by the editor. */
let pickedDay: string | null = null;
export const pickDay = (day: string | null) => {
  pickedDay = day;
};
export const takeDay = () => {
  const d = pickedDay;
  pickedDay = null;
  return d;
};

/** Tia's chat on a Social page, calling onChanged after each reply so the page shows what she did. */
export function useSocialTia({ session, ws }: Pick<ViewProps, "session" | "ws">, id: string, title: string, onChanged?: () => void) {
  const t = useTiaChat({ session, ws, on: true, page: { route: "social", id, title } });
  const [seen, setSeen] = useState(0);
  if (t.messages.length !== seen) {
    setSeen(t.messages.length);
    if (seen && t.messages.at(-1)?.role === "assistant") onChanged?.();
  }
  return t;
}

const HALF_HOURS = 48;
const MINUTES_PER_STEP = 30;
const MINUTES_PER_HOUR = 60;
const PAD = 2;
const pad = (n: number) => String(n).padStart(PAD, "0");
/** Every half hour of the day, "09:30". */
export const TIMES = Array.from({ length: HALF_HOURS }, (_, n) => {
  const m = n * MINUTES_PER_STEP;
  const hhmm = `${pad(Math.floor(m / MINUTES_PER_HOUR))}:${pad(m % MINUTES_PER_HOUR)}`;
  return { value: hhmm, label: hhmm };
});
/** An ISO time → this computer's day and half hour. */
export function localParts(iso: string | null): { day: string; time: string } {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return { day: "", time: "09:00" };
  const m = d.getMinutes() < MINUTES_PER_STEP ? "00" : "30";
  return { day: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${m}` };
}
/** A day and a time on this computer's clock → an ISO time, or null. */
export function isoOf(day: string, time: string): string | null {
  if (!day) return null;
  const d = new Date(`${day}T${time}`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
