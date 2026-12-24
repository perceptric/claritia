// The sidebar for scripts/sidebar-check.ts: the real one with chats from a fake server that remembers what's pinned,
// renamed, deleted and named. Every call goes to window.calls and every move to window.nav. ?dark=1 opens it dark,
// ?at=<route>/<id> on that page.

import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Session } from "@supabase/supabase-js";
import { DialogHost } from "../../src/components/app/Dialogs";
import { Sidebar } from "../../src/components/app/Sidebar";

type W = Window & { calls: { method: string; path: string; body: Record<string, unknown> }[]; nav: unknown[][] };
const w = window as unknown as W;
w.calls = [];
w.nav = [];
const search = new URLSearchParams(location.search);
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
type Chat = { id: string; title: string; topic: string | null; place: { route: string; id: string; title: string } | null; updatedAt: string; pinnedAt: string | null; named: boolean; waiting: boolean };
let n = 0;
const chat = (title: string, topic: string | null, more: Partial<Chat> = {}): Chat => ({ id: id(++n), title, topic, place: null, updatedAt: new Date(Date.UTC(2026, 11, 24, 12) - n * 3600_000).toISOString(), pinnedAt: null, named: true, waiting: false, ...more });
let chats: Chat[] = search.get("empty")
  ? []
  : [
      chat("how do i get more people to fill the demo form", null, { named: false }),
      chat("Welcome series for new trial customers", "emails", { waiting: true }),
      chat("Spring launch campaign plan", "campaigns", { pinnedAt: "2026-12-20T00:00:00Z" }),
      ...["Shorter order receipt", "Win back quiet subscribers", "Reminder two days before the webinar", "Subject lines for the December sale", "Renewal notice", "Holiday hours announcement"].map((x) => chat(x, "emails")),
      chat("Tax intake form with file upload", "forms"),
      chat("Compare Growth and Pro plans", "other"),
    ];

window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(String(input), location.origin);
  const method = init?.method ?? "GET";
  const body = init?.body && typeof init.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : {};
  w.calls.push({ method, path: url.pathname, body });
  let out: unknown = {};
  if (url.pathname === "/api/agent") {
    if (method === "GET") out = { chats };
    if (method === "PATCH") chats = chats.map((c) => (c.id !== body.chatId ? c : { ...c, ...(typeof body.title === "string" ? { title: body.title, named: true } : {}), ...("pinned" in body ? { pinnedAt: body.pinned ? "2026-12-24T00:00:00Z" : null } : {}) }));
    if (method === "DELETE") chats = chats.filter((c) => c.id !== url.searchParams.get("chatId"));
    if (method === "POST" && Array.isArray(body.name)) {
      const ids = body.name as string[];
      chats = chats.map((c) => (ids.includes(c.id) ? { ...c, title: "Increase demo form submissions", topic: "forms", named: true } : c));
      out = { named: chats.filter((c) => ids.includes(c.id)).map((c) => ({ id: c.id, title: c.title })) };
    }
  }
  if (url.pathname === "/api/skills") out = { skills: Array.from({ length: 24 }, (_, i) => ({ slug: `s${i}`, title: `Skill ${i}`, group: "emails" })) };
  return new Response(JSON.stringify(out), { status: 200, headers: { "content-type": "application/json" } });
};

const session = { access_token: "t", user: { id: id(900), email: "me@acme.com" } } as unknown as Session;

function App() {
  const [at, setAt] = useState<[string, string]>(() => {
    const [r = "forms", i = ""] = (search.get("at") ?? "forms").split("/");
    return [r, i];
  });
  const [theme, setTheme] = useState<"light" | "dark">(search.get("dark") ? "dark" : "light");
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  return (
    <div className="flex h-screen flex-col bg-shell md:flex-row">
      <Sidebar
        route={at[0] as never}
        id={at[1]}
        navigate={(r, i = "", q = "") => (w.nav.push([r, i, q]), setAt([r, i]))}
        counts={{}}
        wsName="Acme"
        wsId={id(1000)}
        email="me@acme.com"
        theme={theme}
        onTheme={() => setTheme(theme === "dark" ? "light" : "dark")}
        onSignOut={() => w.nav.push(["signout"])}
        create={[]}
        session={session}
        onNewChat={() => (w.nav.push(["new-chat"]), setAt(["chat", ""]))}
        bell={<button type="button" aria-label="Notifications" className="size-8 shrink-0 rounded-full" />}
      />
      <main data-page="" className="min-w-0 flex-1 bg-card" />
      <DialogHost />
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
