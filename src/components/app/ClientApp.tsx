"use client";

import { setCollabUrl } from "@/lib/collab/client";
import type { Session } from "@supabase/supabase-js";
import dynamic from "next/dynamic";
import { memo, useCallback, useEffect, useMemo, useState } from "react";
import { getSupabase, type SupaConfig } from "@/lib/supa";
import {
  activeItem,
  emailsPage,
  hueOf,
  NAV,
  campaignsPage,
  socialPage,
  identityPage,
  pagesPage,
  templatesPage,
  resolveRoute,
  inChats,
  START,
  START_PATH,
} from "@/lib/nav";
import { LogOut, Moon, Sun } from "../Icons";
import { Logo } from "../Logo";
import { AuthScreen, isAuthPath, takeNext } from "./AuthScreen";
import { OAuthApprove } from "./OAuthApprove";
import { ClaimForm } from "./ClaimForm";
import { AiMark } from "./Ai";
import { useIsFullWindow } from "./fullWindow";
import { CommandBar, type Command } from "./CommandBar";
import { watchPointer } from "./pointer";
import { DialogHost } from "./Dialogs";
import { NAVIGATE_EVENT } from "./wizardStack";
import {
  cache,
  ErrorBoundary,
  ErrorNote,
  errorText,
  Loading,
  mayLeave,
  must,
  PageAside,
  type Role,
  type Route,
  type ViewProps,
  type Workspace,
} from "./ui";
import { ToastHost } from "./Toaster";
import {
  NAV_ICONS,
  Sidebar,
  type CreateItem,
  type WorkspaceChoice,
} from "./Sidebar";
import { AlertBell } from "./AlertBell";
import { GetStarted } from "./GetStarted";
import { PlanNudge } from "./PlanLock";
import { PageLookProvider } from "./Hue";
import { BrandLookProvider } from "./BrandLook";
import { dockHere } from "@/lib/agent/chats";
import {
  AgentBar,
  ASK_TIA_EVENT,
  startChat,
} from "./AgentBar";
import { useChatList } from "./ChatRecents";
import { ChatsBar } from "./ChatsBar";
import { readSetup, Welcome } from "./Welcome";
import { setupStep, type SetupStep } from "@/lib/setup";
import { isMissingFn } from "@/lib/forms/newer";
import { useAppCounts } from "./appCounts";
import { isUuid } from "@/lib/uuid";

// Each section loads its own code when first opened (or when its sidebar item is hovered), so the app starts small.
const LOADERS = {
  chat: () => import("./ChatView").then((m) => m.ChatView),
  skills: () => import("./skills/SkillsView").then((m) => m.SkillsView),
  campaigns: () =>
    import("./campaigns/CampaignsView").then((m) => m.CampaignsView),
  social: () => import("./social/SocialView").then((m) => m.SocialView),
  pages: () => import("./pages/PagesView").then((m) => m.PagesView),
  blog: () => import("./blog/BlogView").then((m) => m.BlogView),
  ads: () => import("./ads/AdsView").then((m) => m.AdsView),
  identity: () => import("./visitors/VisitorsView").then((m) => m.VisitorsView),
  apps: () => import("./views/AppsView").then((m) => m.AppsView),
  workflows: () =>
    import("./workflows/WorkflowsView").then((m) => m.WorkflowsView),
  emails: () => import("./emails/EmailsView").then((m) => m.EmailsView),
  forms: () => import("./forms/FormsView").then((m) => m.FormsView),
  templates: () => import("./templates/TemplatesView").then((m) => m.TemplatesView),
  settings: () => import("./views/SettingsView").then((m) => m.SettingsView),
} satisfies Partial<
  Record<Route, () => Promise<React.ComponentType<ViewProps>>>
>;
type ViewRoute = keyof typeof LOADERS;

const loading = () => <Loading />;
const VIEWS: Record<ViewRoute, React.ComponentType<ViewProps>> = {
  chat: dynamic(LOADERS.chat, { ssr: false, loading }),
  skills: dynamic(LOADERS.skills, { ssr: false, loading }),
  campaigns: dynamic(LOADERS.campaigns, { ssr: false, loading }),
  social: dynamic(LOADERS.social, { ssr: false, loading }),
  pages: dynamic(LOADERS.pages, { ssr: false, loading }),
  blog: dynamic(LOADERS.blog, { ssr: false, loading }),
  ads: dynamic(LOADERS.ads, { ssr: false, loading }),
  identity: dynamic(LOADERS.identity, { ssr: false, loading }),
  workflows: dynamic(LOADERS.workflows, { ssr: false, loading }),
  emails: dynamic(LOADERS.emails, { ssr: false, loading }),
  forms: dynamic(LOADERS.forms, { ssr: false, loading }),
  templates: dynamic(LOADERS.templates, { ssr: false, loading }),
  settings: dynamic(LOADERS.settings, { ssr: false, loading }),
  apps: dynamic(LOADERS.apps, { ssr: false, loading }),
};
const viewOf = (r: Route): ViewRoute =>
  r in LOADERS ? (r as ViewRoute) : "settings";
const preloadView = (r: Route) =>
  void LOADERS[viewOf(r)]().catch(() => undefined);

/** The open section. Memoized, so the command bar and the sidebar counts don't redraw it. */
const OpenView = memo(function OpenView({
  route,
  ...props
}: ViewProps & { route: Route }) {
  const View = VIEWS[viewOf(route)];
  return <View {...props} />;
});

const GROUP_LABEL = { top: "Go to", main: "Go to", settings: "App" } as const;

type Loc = { route: Route; id: string };
const WITH_ID = new Set<Route>(["forms", "workflows", "pages", "blog", "chat"]);

const readLoc = (): Loc => {
  const [, first = "", ...parts] = window.location.pathname.split("/");
  const r = resolveRoute(first, parts.join("/"));
  const [a = ""] = r.id.split("/");
  // Settings pages: /settings/<page>.
  if (r.route === "settings")
    return { route: r.route, id: /^[a-z_]{2,30}$/.test(a) ? a : "" };
  if ((r.route === "forms" || r.route === "workflows") && a === "new")
    return { route: r.route, id: a };
  if (r.route === "forms" && a === "overview") return { route: r.route, id: a };
  // Pages inside a route (src/lib/nav.ts).
  if (r.route === "emails") return { route: r.route, id: emailsPage(r.id).id };
  if (r.route === "templates") return { route: r.route, id: templatesPage(r.id).id };
  if (r.route === "pages") return { route: r.route, id: pagesPage(r.id).id };
  if (r.route === "campaigns")
    return { route: r.route, id: campaignsPage(r.id).id };
  if (r.route === "social") return { route: r.route, id: socialPage(r.id).id };
  if (r.route === "identity") return { route: r.route, id: identityPage(r.id).id };
  // A skill's page: /skills/<slug>.
  if (r.route === "skills")
    return { route: r.route, id: /^[a-z0-9-]{2,64}$/.test(a) ? a : "" };
  return { route: r.route, id: WITH_ID.has(r.route) && isUuid(a) ? a : "" };
};

// The workspace picked on this computer, for people in more than one.
const PICK_KEY = "claritia:workspace";
const readPicked = (): string | null => {
  try {
    const v = localStorage.getItem(PICK_KEY);
    return v && isUuid(v) ? v : null;
  } catch {
    return null;
  }
};
const savePicked = (id: string) => {
  try {
    localStorage.setItem(PICK_KEY, id);
  } catch {}
};

function Splash() {
  return (
    <main className="flex min-h-screen items-center justify-center">
      <span className="animate-pulse">
        <Logo />
      </span>
    </main>
  );
}

type Theme = "light" | "dark";

/** Light or dark, saved on this computer; the page sets it before the first paint. */
function useTheme() {
  // The app shows a splash before anything themed, so reading the page here can't differ from the server's render.
  const [theme, setTheme] = useState<Theme>(() =>
    typeof document !== "undefined" &&
    document.documentElement.dataset.theme === "dark"
      ? "dark"
      : "light",
  );
  const flip = useCallback(() => {
    setTheme((t) => {
      const next: Theme = t === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = next;
      try {
        localStorage.setItem("claritia:theme", next);
      } catch {}
      return next;
    });
  }, []);
  return { theme, flip };
}

export function ClientApp({
  config,
  turnstileSiteKey = null,
}: {
  config: SupaConfig;
  turnstileSiteKey?: string | null;
}) {
  const sb = useMemo(() => getSupabase(config), [config]);
  setCollabUrl(config.collab ?? null);
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [ws, setWs] = useState<(Workspace & { named?: boolean }) | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceChoice[]>([]);
  // Bumped to open another workspace: app_start runs again with the new pick.
  const [wsPick, setWsPick] = useState(0);
  const [role, setRole] = useState<Role>("member");
  const [loc, setLoc] = useState<Loc>({ ...START });
  const [error, setError] = useState("");
  const [searching, setSearching] = useState(false);
  const fullWindow = useIsFullWindow();
  const { theme, flip } = useTheme();
  const route = loc.route;

  // The focus ring shows for the keyboard only.
  useEffect(() => watchPointer(document), []);

  // ⌘K or Ctrl+K opens the command bar.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearching((v) => !v);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  useEffect(() => {
    sb.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = sb.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, [sb]);

  useEffect(() => {
    const sync = () => {
      // An app's sign-in keeps its own address (the approve screen reads it); so do the sign-in screens.
      if (
        /^\/(oauth|claim)\//.test(window.location.pathname) ||
        isAuthPath(window.location.pathname)
      )
        return;
      const l = readLoc();
      setLoc(l);
      // Old and unknown addresses show where they landed.
      const want = `/${l.route}${l.id ? `/${l.id}` : ""}`;
      if (
        window.location.pathname !== want &&
        !(l.route === "settings" && !l.id)
      )
        window.history.replaceState(null, "", want + window.location.search);
    };
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  const userId = session?.user.id;

  // Signed in on /signin or /signup: on to the page they first opened, else Forms.
  useEffect(() => {
    if (!userId || !isAuthPath(window.location.pathname)) return;
    window.history.replaceState(null, "", takeNext());
    // The address sync reads the new page.
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, [userId]);

  // Your workspace (made on first sign-in), your role and the workspaces to switch to, in one call. A workspace just
  // joined from an invite opens first, then the one picked on this computer (133_signup.sql).
  useEffect(() => {
    if (!userId) return;
    (async () => {
      const picked = readPicked();
      let res = await sb.rpc("app_start", { p_ws: picked });
      // The database before 133: the old call, one workspace.
      if (isMissingFn(res.error)) res = await sb.rpc("app_start");
      const r = must(res) as {
        workspace: Workspace & { named?: boolean };
        role: Role;
        workspaces?: WorkspaceChoice[];
      };
      setWs(r.workspace);
      setRole(r.role);
      setWorkspaces(
        r.workspaces ?? [
          { id: r.workspace.id, name: r.workspace.name, role: r.role },
        ],
      );
      savePicked(r.workspace.id);
    })().catch((e) => setError(errorText(e)));
  }, [sb, userId, wsPick]);
  // A new workspace is named after the email: its owner gets the guided setup (Welcome.tsx, src/lib/setup.ts) once,
  // which names it. A step in progress comes back after the calendar's sign-in page.
  // Worked out while drawing, so the app never shows for a moment first; a step picked on the screen wins.
  const [picked, setPicked] = useState<{
    ws: string;
    step: SetupStep | null;
  } | null>(null);
  const setup = !ws
    ? null
    : picked?.ws === ws.id
      ? picked.step
      : setupStep({ named: ws.named, role, stored: readSetup(ws.id) });
  const setSetup = useCallback(
    (step: SetupStep | null) => {
      if (ws) setPicked({ ws: ws.id, step });
    },
    [ws],
  );
  const onNamed = useCallback(
    (name: string) => {
      setWs((w) => (w ? { ...w, name, named: true } : w));
      setWorkspaces((list) =>
        list.map((x) => (x.id === ws?.id ? { ...x, name } : x)),
      );
    },
    [ws?.id],
  );

  // Signing out empties the cache, so the next person starts clean.
  useEffect(() => {
    if (session === null) cache.clear();
  }, [session]);

  // Counts in the sidebar and its dots, from one call.
  const appCounts = useAppCounts(sb, ws?.id ?? null).data;
  const counts = appCounts?.sidebar ?? NO_COUNTS;
  const dots = appCounts?.dots ?? NO_DOTS;
  // Chats with Tia: Recents in the sidebar and every one in Search (ChatRecents.tsx).
  const chatList = useChatList(session ?? null, ws?.id ?? null);

  // Pages with unsaved changes get to ask first.
  const navigate = useCallback((to: Route, toId = "", query = "") => {
    // Moved pages open their new home (a workflow opens in Emails › Automations, availability in Meetings).
    const { route: r, id } = resolveRoute(to, toId);
    mayLeave().then((ok) => {
      if (!ok) return;
      window.history.pushState(
        null,
        "",
        `/${r}${id ? `/${id}` : ""}${query ? `?${query}` : ""}`,
      );
      setLoc({ route: r, id });
      window.dispatchEvent(new Event(NAVIGATE_EVENT));
    });
  }, []);
  const onWorkspace = useCallback(
    (patch: Partial<Workspace>) => {
      setWs((w) => (w ? { ...w, ...patch } : w));
      if (patch.name)
        setWorkspaces((list) =>
          list.map((x) => (x.id === ws?.id ? { ...x, name: patch.name! } : x)),
        );
    },
    [ws?.id],
  );
  // Another workspace: forget this one's screens and open Email › Campaigns there.
  // New chat (⌘⇧O or Ctrl+Shift+O): a fresh shared chat on the Chat page.
  const newChat = useCallback(() => {
    if (!ws) return;
    startChat(ws.id);
    navigate("chat");
  }, [ws, navigate]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        (e.metaKey || e.ctrlKey) &&
        e.shiftKey &&
        e.key.toLowerCase() === "o"
      ) {
        e.preventDefault();
        newChat();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [newChat]);
  // Chat's own sidebar of chats, beside the Chat and Skills pages (ChatsBar.tsx).
  const wsId = ws?.id ?? "";
  const chatsBar = useMemo(
    () =>
      session && wsId && inChats(route) ? (
        <ChatsBar
          session={session}
          ws={wsId}
          route={route}
          navigate={navigate}
          onNewChat={newChat}
        />
      ) : null,
    [session, wsId, route, navigate, newChat],
  );

  const pickWorkspace = useCallback((id: string) => {
    mayLeave().then((ok) => {
      if (!ok) return;
      savePicked(id);
      cache.clear();
      setWs(null);
      window.history.pushState(null, "", START_PATH);
      setLoc({ ...START });
      setWsPick((n) => n + 1);
    });
  }, []);

  if (session === undefined) return <Splash />;
  if (!session)
    return (
      <AuthScreen sb={sb} config={config} turnstileSiteKey={turnstileSiteKey} />
    );
  if (error && !ws)
    return (
      <main className="flex min-h-screen items-center justify-center px-4">
        <div className="w-full max-w-md space-y-4 rounded-2xl bg-card p-7 shadow-hover">
          <Logo />
          <ErrorNote message={error} />
        </div>
      </main>
    );
  if (!ws) return <Splash />;
  if (
    typeof window !== "undefined" &&
    window.location.pathname === "/oauth/authorize"
  )
    return (
      <BrandLookProvider sb={sb} ws={ws.id} name={ws.name}>
        <OAuthApprove session={session} ws={ws} />
      </BrandLookProvider>
    );
  if (
    typeof window !== "undefined" &&
    window.location.pathname.startsWith("/claim/")
  )
    return <ClaimForm session={session} pick={savePicked} />;

  const props: ViewProps = {
    sb,
    session,
    ws,
    role,
    navigate,
    id: loc.id,
    onWorkspace,
  };
  if (setup)
    return (
      <Welcome
        sb={sb}
        session={session}
        ws={ws}
        navigate={navigate}
        step={setup}
        onStep={setSetup}
        onNamed={onNamed}
      />
    );
  const email = session.user.email ?? "";

  const create: CreateItem[] = [
    { group: "Forms", label: "Form", run: () => navigate("forms", "new") },
    {
      group: "Emails",
      label: "Workflow",
      run: () => navigate("workflows", "new"),
    },
  ];

  const commands: Command[] = [
    ...NAV.map((n) => ({
      id: n.key,
      label: n.label,
      group: GROUP_LABEL[n.group],
      icon: NAV_ICONS[n.key] ?? NAV_ICONS[n.route],
      run: () => navigate(n.route, n.page),
    })),
    ...create.map((c) => ({
      id: `create-${c.label}`,
      label: `New ${c.label.toLowerCase()}`,
      group: "Create",
      icon: NAV_ICONS.objects,
      run: c.run,
    })),
    {
      id: "new-chat",
      label: "New chat",
      group: "Tia",
      icon: NAV_ICONS.chat,
      run: newChat,
    },
    ...chatList.chats.map((c) => ({
      id: `chat-${c.id}`,
      label: c.title || "New chat",
      group: "Chats",
      icon: NAV_ICONS.chat,
      run: () => navigate("chat", c.id),
      searchOnly: true,
    })),
    {
      id: "ask-tia",
      label: "Ask Tia",
      group: "Tia",
      icon: <AiMark size={15} />,
      run: () => window.dispatchEvent(new Event(ASK_TIA_EVENT)),
    },
    {
      id: "theme",
      label: theme === "dark" ? "Light mode" : "Dark mode",
      group: "Appearance",
      icon: theme === "dark" ? <Sun size={15} /> : <Moon size={15} />,
      run: flip,
    },
    {
      id: "out",
      label: "Sign out",
      group: "Account",
      icon: <LogOut size={15} />,
      run: () => void sb.auth.signOut(),
    },
  ];

  // The open page's hue and icon (docs/brand.md, Color by section), shown beside its title.
  const lit = activeItem(route, loc.id ?? "");
  const look = lit
    ? { hue: hueOf(lit), icon: NAV_ICONS[lit.key] ?? NAV_ICONS[lit.route], name: lit.label }
    : null;
  return (
    <BrandLookProvider sb={sb} ws={ws.id} name={ws.name}>
    <div className="flex h-screen min-h-0 flex-col bg-shell md:flex-row">
      <PageLookProvider look={look}>
        <DialogHost />
      </PageLookProvider>
      {searching ? (
        <CommandBar onClose={() => setSearching(false)} commands={commands} />
      ) : null}
      {/* Side rail on wide screens, a top bar on phones; away while a page takes the whole window */}
      <div className={fullWindow ? "hidden" : "contents"}>
      <Sidebar
        route={route}
        id={loc.id}
        navigate={navigate}
        counts={counts}
        dots={dots}
        wsName={ws.name}
        wsId={ws.id}
        workspaces={workspaces}
        onPickWorkspace={pickWorkspace}
        start={
          <>
            <GetStarted sb={sb} ws={ws} navigate={navigate} />
            <PlanNudge sb={sb} ws={ws} role={role} navigate={navigate} />
          </>
        }
        bell={<AlertBell sb={sb} ws={ws.id} navigate={navigate} />}
        email={email}
        theme={theme}
        onTheme={flip}
        onSignOut={() => void sb.auth.signOut()}
        onPreload={preloadView}
        create={create}
      />
      </div>
      <main
        data-page=""
        data-dock={dockHere(route, loc.id ?? "") ? "" : undefined}
        className={`relative min-h-0 min-w-0 flex-1 overflow-hidden bg-card ${fullWindow ? "" : "transition-[margin] duration-200 ease-out motion-reduce:transition-none md:my-2 md:mr-2 md:rounded-xl md:shadow-rest"}`}
      >
        {error ? (
          <div className="border-b border-line p-3">
            <ErrorNote message={error} />
          </div>
        ) : null}
        {/* A crash in one section shows the error box in its place; moving to another section starts it over. */}
        <ErrorBoundary key={route}>
          <PageLookProvider look={look}>
            {chatsBar ? (
              <PageAside aside={chatsBar}>
                <OpenView route={route} {...props} />
              </PageAside>
            ) : (
              <OpenView route={route} {...props} />
            )}
          </PageLookProvider>
        </ErrorBoundary>
        <AgentBar
          session={session}
          ws={ws}
          navigate={navigate}
          route={route}
          id={loc.id ?? ""}
          title={
            NAV.find(
              (n) =>
                n.route === route &&
                // Identity's tabs are one page with one name.
                (route === "identity" ||
                  (n.page || "") === (loc.id ?? "").split("/")[0]),
            )?.label ?? ""
          }
        />
      </main>
      <ToastHost />
    </div>
    </BrandLookProvider>
  );
}

const NO_COUNTS: Partial<Record<string, number>> = {};
const NO_DOTS: Partial<Record<string, boolean>> = {};
