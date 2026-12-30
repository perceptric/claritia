"use client";

// Inbound › Forms › Studio (/forms/studio, docs/studio-v2-plan.md): the form with its pages on the left, Tia's bar
// under it and the panel on the right. The screen itself is plain DOM in a shadow root (studio.ts); this part hands it the
// workspace: its brands with their real logos and CSS, its forms' chats (form_chats, 112), each
// form's chats with Tia (studio_threads, 166) and the calls to
// /api/studio. Until 112 is applied, chats and brand CSS are kept in this browser. The app's sidebar stays as it was;
// the Studio's three columns fit the room beside it.

import { useEffect, useRef, type MutableRefObject } from "react";
import { logoOf, logosOf, type KitLite } from "./brandKit";
import { freshStyle, styleOf } from "@/lib/studio/styleCss";
import { brandName } from "@/lib/brand/name";
import { readProfile } from "@/lib/studio/industries";
import { invalidate, must, postJson, type ViewProps } from "../../ui";
import { mountStudio, STUDIO_CSS, STUDIO_HTML, type StudioApi, type StudioControl, type StudioState } from "./studio";
import { readLines as readStream } from "../../streamLines";
import { dropFirstAsk, firstAsk } from "@/lib/studio/firstAsk";
import { askConfirm, tell } from "../../Dialogs";
import { lockLine, planFor } from "@/lib/plans";
import { planHas, readPlan } from "../../PlanLock";
import { workspacePeople } from "../../shared";
import { UserError } from "@/lib/errors";

type Line = { t?: string; done?: string; cut?: boolean; css?: string; say?: string; profile?: unknown; error?: string; working?: number; beat?: number };

/** Read a stream of JSON lines from /api/studio, one line at a time. */
const readLines = (res: Response, onLine: (l: Line) => void) => readStream<Line>(res, onLine);

const KIT_COLS = "id, name, source_url, scan_status, logo_url, logo_svg";
type Chat = Awaited<ReturnType<StudioApi["chats"]>>[number];
const CHAT_COLS = "id, name, state, brand_kit_id, form_id, updated_at, body, forms(name, updated_at)";
type ChatRow = { id: string; name: string; state: Chat["state"]; brand_kit_id: string | null; form_id: string | null; updated_at: string; body: Chat["body"]; forms: { name: string; updated_at: string } | null };
/** A form renamed on its page after its chat was saved: the chat shows the form's name. */
const chatOf = (r: ChatRow): Chat => ({ id: r.id, name: r.forms?.name && r.forms.updated_at > r.updated_at ? r.forms.name : r.name, state: r.state, brandId: r.brand_kit_id ?? "", formId: r.form_id ?? "", updatedAt: r.updated_at, body: r.body });
const THREAD_COLS = "id, title, created_by, messages, updated_at";
type ThreadRow = { id: string; title: string; created_by: string | null; messages: unknown; updated_at: string };
const MOST_THREADS = 100;
const read = <T,>(k: string, d: T): T => {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : d;
  } catch {
    return d;
  }
};
const write = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {}
};
const hostOf = (u: string | null | undefined) => {
  try {
    return u ? new URL(/^https?:\/\//.test(u) ? u : `https://${u}`).hostname.replace(/^www\./, "") : "";
  } catch {
    return "";
  }
};

/**
 * `formId`: a studio form to open in its chat (`noChat` when it has none yet). `chatId`: one chat. `fresh`: New form, a new chat. The page's header
 * (FormHeader) shows the state from `onState` and publishes through `controlRef`.
 */
export function Studio({ sb, session, ws, navigate, formId = "", noChat = false, chatId = "", fresh = false, text = "", onState, onPublish, onOwnAi, controlRef }: Pick<ViewProps, "sb" | "session" | "ws" | "navigate"> & { formId?: string; noChat?: boolean; chatId?: string; fresh?: boolean; text?: string; onPublish?: () => void; onOwnAi?: () => void; onState?: (s: StudioState) => void; controlRef?: MutableRefObject<StudioControl | null> }) {
  const hostRef = useRef<HTMLDivElement>(null);
  // The session changes as its token refreshes; the studio always calls with the newest.
  const sessionRef = useRef(session);
  const navRef = useRef(navigate);
  const stateRef = useRef(onState);
  const partsRef = useRef({ onPublish, onOwnAi });
  useEffect(() => {
    sessionRef.current = session;
    navRef.current = navigate;
    stateRef.current = onState;
    partsRef.current = { onPublish, onOwnAi };
  }, [session, navigate, onState, onPublish, onOwnAi]);

  // The app's sidebar stays as the person left it: the Studio's columns shrink to fit beside it (docs/redesign-plan.md
  // R2), so its panels never sit under the sidebar when it opens.

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const shell = el.shadowRoot ?? el.attachShadow({ mode: "open" });
    shell.innerHTML = `<style>${STUDIO_CSS}</style>${STUDIO_HTML}`;
    const post = (b: object, signal?: AbortSignal) =>
      fetch("/api/studio", { method: "POST", signal, headers: { "Content-Type": "application/json", Authorization: `Bearer ${sessionRef.current.access_token}` }, body: JSON.stringify({ workspaceId: ws.id, ...b }) });
    const LOCAL = `clr-studio-chats:${ws.id}`;
    const cssKey = (id: string) => `clr-studio-css:${id}`;
    const profileKey = (id: string) => `clr-studio-profile:${id}`;
    // Before 112 the chats live in this browser; the browser copy stays as a backup after.
    let local = false;
    // The first form's chats with Tia, read with it (formChat), for its first threads().
    let early: { chatId: string; rows: ThreadRow[] } | null = null;
    const localChats = () => read<Chat[]>(LOCAL, []);
    // Who started each chat about a form, by name (their profile name, else their email's first part).
    let names: Promise<Map<string, string>> | null = null;
    const nameMap = () =>
      (names ??= Promise.all([workspacePeople(sb, ws.id), sb.from("booking_profiles").select("user_id, name").eq("workspace_id", ws.id)])
        .then(([people, prof]) => {
          const own = new Map(((prof.data ?? []) as { user_id: string; name: string | null }[]).map((p) => [p.user_id, p.name]));
          return new Map(people.map((p) => [p.id, own.get(p.id) || p.email.replace(/@.*/, "")]));
        })
        .catch(() => new Map<string, string>()));
    const keepLocal = (c: Chat) => write(LOCAL, [c, ...localChats().filter((x) => x.id !== c.id)].slice(0, 40));

    const api: StudioApi = {
      company: ws.name,
      start: { formId, noChat, chatId, fresh, text, ask: formId ? firstAsk(formId) : "" },
      asked: () => dropFirstAsk(formId),
      onState: (st) => stateRef.current?.(st),
      brands: async () => {
        // The brand's CSS (112) and industry (113), falling back as the database catches up.
        let res = await sb.from("brand_kits").select(`${KIT_COLS}, studio_css, studio_profile`).eq("workspace_id", ws.id).order("created_at");
        if (res.error) res = (await sb.from("brand_kits").select(`${KIT_COLS}, studio_css`).eq("workspace_id", ws.id).order("created_at")) as typeof res;
        if (res.error) res = (await sb.from("brand_kits").select(KIT_COLS).eq("workspace_id", ws.id).order("created_at")) as typeof res;
        const kits = (must(res) ?? []) as (KitLite & { name?: string | null; studio_css?: string | null; studio_profile?: unknown })[];
        return kits
          .filter((k) => k.source_url)
          .map((k) => ({ id: k.id, name: brandName(k), site: hostOf(k.source_url), logo: logoOf(k), logos: logosOf(k), css: k.studio_css || read<string>(cssKey(k.id), ""), profile: readProfile(k.studio_profile) ?? readProfile(read(profileKey(k.id), null)) }));
      },
      // Signatures and payments are on Growth and up (docs/pricing.md): Add field marks the fields; publishing holds them.
      planLocks: async () => {
        const plan = await readPlan(sb, ws.id).catch(() => null);
        const out: Record<string, { plan: string; line: string }> = {};
        for (const [type, f] of [["signature", "signatures"], ["payment", "form_payments"]] as const) if (!planHas(plan, f)) out[type] = { plan: planFor(f).name, line: lockLine(f) };
        return out;
      },
      chats: async () => {
        const res = await sb.from("form_chats").select("id, name, state, brand_kit_id, form_id, updated_at").eq("workspace_id", ws.id).order("updated_at", { ascending: false }).limit(200);
        if (res.error) {
          local = true;
          return localChats();
        }
        const rows = ((res.data ?? []) as { id: string; name: string; state: Chat["state"]; brand_kit_id: string | null; form_id: string | null; updated_at: string }[]).map((r) => ({ id: r.id, name: r.name, state: r.state, brandId: r.brand_kit_id ?? "", formId: r.form_id ?? "", updatedAt: r.updated_at }));
        // Chats kept in this browser before 112 move to the server.
        const extra = localChats().filter((c) => !rows.some((r) => r.id === c.id) && c.body?.html);
        for (const c of extra) void api.saveChat(c);
        return [...rows, ...extra].sort((a, b) => String(b.updatedAt ?? "").localeCompare(String(a.updatedAt ?? "")));
      },
      chat: async (id) => {
        if (!local) {
          const r = (await sb.from("form_chats").select(CHAT_COLS).eq("id", id).maybeSingle()).data as ChatRow | null;
          if (r) return chatOf(r);
        }
        return localChats().find((c) => c.id === id) ?? null;
      },
      formChat: async (id) => {
        const r = (await sb.from("form_chats").select(`${CHAT_COLS}, studio_threads(${THREAD_COLS})`).eq("form_id", id).order("updated_at", { referencedTable: "studio_threads", ascending: false }).limit(MOST_THREADS, { referencedTable: "studio_threads" }).maybeSingle()).data as (ChatRow & { studio_threads: ThreadRow[] }) | null;
        if (!r) return null;
        early = { chatId: r.id, rows: r.studio_threads };
        return chatOf(r);
      },
      fromForm: async (id) => {
        const row = must(await sb.from("forms").select("id, name, status, draft, brand_kit_id").eq("id", id).maybeSingle()) as { id: string; name: string; status: string; draft: { page?: { html: string; css: string; brand: string; after?: Record<string, unknown> } } | null; brand_kit_id: string | null } | null;
        const pg = row?.draft?.page;
        if (!row || !pg) return null;
        // A form in one of the website's styles keeps it (src/lib/studio/styleCss.ts), with the stylesheet it was made with.
        const style = styleOf(pg.brand);
        if (row.brand_kit_id && pg.brand && !style && !read<string>(cssKey(row.brand_kit_id), "")) write(cssKey(row.brand_kit_id), pg.brand);
        const look = style ? { style, styleCss: freshStyle(pg.brand) } : {};
        // A new chat has no threads to read.
        const chatId = crypto.randomUUID();
        early = { chatId, rows: [] };
        return { id: chatId, name: row.name, state: row.status === "live" ? "live" : "draft", brandId: row.brand_kit_id ?? "", formId: row.id, brandCss: style ? "" : pg.brand, body: { ...look, html: pg.html, css: pg.css, after: { kind: "thanks", url: "", meeting: "", routes: [], ...(pg.after ?? {}) }, turns: [], log: [] } };
      },
      saveChat: async (c) => {
        keepLocal(c);
        if (local) return;
        const res = await post({ mode: "chat-save", chat: c });
        if (res.status === 503) local = true;
        if (res.status === 409) return "stale";
      },
      // What someone's own AI assistant wrote since (lib/forms/studioCopy.ts), or null when nothing did.
      outside: async (id, known) => {
        if (local) return null;
        const at = ((await sb.from("form_chats").select("outside:body->>outside").eq("id", id).maybeSingle()).data as { outside?: string | null } | null)?.outside;
        if (!at || at === known) return null;
        const b = (await sb.from("form_chats").select("body").eq("id", id).maybeSingle()).data as { body: { html?: string; css?: string; outside?: string } } | null;
        return b?.body.html ? { html: b.body.html, css: b.body.css ?? "", at: b.body.outside ?? at } : null;
      },
      choiceFields: async () => must(await sb.from("fields").select("key, label").eq("workspace_id", ws.id).eq("object", "contact").eq("type", "select").order("position")) as { key: string; label: string }[],
      ownAi: () => partsRef.current.onOwnAi?.(),
      deleteChat: async (id) => {
        write(LOCAL, localChats().filter((x) => x.id !== id));
        if (!local) await post({ mode: "chat-delete", id });
      },
      // A form's chats with Tia (166), newest first. Null before 166: the Studio keeps them with the form.
      threads: async (chatId) => {
        let rows = early?.chatId === chatId ? early.rows : null;
        early = null;
        if (!rows) {
          const res = await sb.from("studio_threads").select(THREAD_COLS).eq("form_chat_id", chatId).order("updated_at", { ascending: false }).limit(MOST_THREADS);
          if (res.error) return null;
          rows = (res.data ?? []) as ThreadRow[];
        }
        const me = sessionRef.current.user.id;
        const who = rows.some((r) => r.created_by && r.created_by !== me) ? await nameMap() : new Map<string, string>();
        return rows.map((r) => ({
          id: r.id,
          title: r.title,
          mine: r.created_by === me,
          byName: r.created_by === me ? "You" : (r.created_by && who.get(r.created_by)) || "A team member",
          updatedAt: r.updated_at,
          messages: Array.isArray(r.messages) ? r.messages : [],
        }));
      },
      saveThread: async (chatId, t) => {
        const res = await post({ mode: "thread-save", thread: { id: t.id, chatId, title: t.title, messages: t.messages } });
        if (res.status === 503) throw Object.assign(new UserError("Saved chats aren't available on this server."), { missing: true });
        if (!res.ok) throw new UserError(((await res.json().catch(() => ({}))) as { error?: string }).error || "Couldn't save the chat.");
      },
      deleteThread: async (id) => {
        const res = await post({ mode: "thread-delete", id });
        if (!res.ok && res.status !== 503) throw new UserError(((await res.json().catch(() => ({}))) as { error?: string }).error || "Couldn't delete the chat.");
      },
      confirmSwitch: (to, from) => askConfirm(`Switch this form to ${to}`, { body: `Tia updates the styling and replaces ${from}'s name in the text.`, ok: "Switch", cancel: `Keep ${from}` }),
      confirmDeleteThread: (title) => askConfirm(`Delete "${title}"`, { body: "The form isn't affected.", ok: "Delete", danger: true }),
      keepProfile: (id, profile) => {
        write(profileKey(id), profile);
        // Kept in this browser too, so a failed copy to the server is read from here next time.
        void post({ mode: "brand-profile", kitId: id, profile }).catch(() => undefined);
      },
      keepCss: (id, css) => {
        write(cssKey(id), css);
        // As above: the browser copy stands in when the server's doesn't save.
        void post({ mode: "brand-css", kitId: id, css }).catch(() => undefined);
      },
      publish: async (p) => {
        const { formId: id } = await postJson<{ formId: string }>(sessionRef.current, "/api/studio", { workspaceId: ws.id, mode: "save", ...p });
        const r = await postJson<{ routing?: { problems?: string[]; error?: string; locked?: string } }>(sessionRef.current, "/api/forms/publish", { workspaceId: ws.id, id });
        invalidate(`forms:${ws.id}:home`);
        const problem = r.routing?.error || r.routing?.locked || r.routing?.problems?.[0];
        return { formId: id, ...(problem ? { problem } : {}) };
      },
      formUrl: (id) => `${location.origin}/f/${id}`,
      readSite: async (host) => {
        const res = await post({ mode: "site", url: host });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw Object.assign(new UserError(data.error ?? `Couldn't open ${host}.`), { browser: !!data.browser });
        return data;
      },
      page: async (url) => {
        const res = await post({ mode: "page", url });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new UserError(data.error ?? "The page couldn't be opened.");
        return data;
      },
      scan: (host) => postJson<{ kitId: string }>(sessionRef.current, "/api/studio", { workspaceId: ws.id, mode: "scan", url: host }),
      kit: async (id) => {
        const k = must(await sb.from("brand_kits").select(KIT_COLS).eq("id", id).maybeSingle()) as (KitLite & { name: string | null }) | null;
        return k ? { name: brandName(k), logo: logoOf(k), logoUrl: k.logo_url ?? null, logoSvg: k.logo_svg ?? null, scanStatus: k.scan_status } : null;
      },
      confirm: async (b) => {
        const r = await postJson<{ kitId: string }>(sessionRef.current, "/api/studio", { workspaceId: ws.id, mode: "confirm", ...b });
        invalidate((k) => k.startsWith(`forms:${ws.id}`));
        return r;
      },
      look: async (kitId, again) => {
        let out: { css: string; say: string; profile: ReturnType<typeof readProfile> } | null = null;
        let err = "";
        await readLines(await post({ mode: "look", kitId, fresh: again }), (l) => {
          if (l.error) err = l.error;
          if (l.css) out = { css: l.css, say: l.say ?? "", profile: readProfile(l.profile) };
        });
        if (!out) throw new UserError(err || "The brand styles couldn't be loaded. Try again.");
        return out;
      },
      translate: async (texts, lang) => (await postJson<{ texts: string[] }>(sessionRef.current, "/api/studio", { workspaceId: ws.id, mode: "translate", texts, lang })).texts,
      tia: async (turns, onText, signal, o) => {
        let all = "";
        let done: { text: string; cut: boolean } | null = null;
        let err = "";
        try {
          await readLines(await post({ mode: "chat", turns, brand: o?.brand ?? "", built: !!o?.built, files: o?.files ?? [] }, signal), (l) => {
            if (l.t) {
              all += l.t;
              onText(all);
            }
            if (l.error) err = l.error;
            if (typeof l.done === "string") done = { text: l.done, cut: !!l.cut };
          });
        } catch (e) {
          // What came before a stop or a dropped line still counts.
          throw Object.assign(e instanceof Error ? e : new Error(String(e)), { text: all });
        }
        if (done) return done;
        throw Object.assign(new UserError(err || "Tia couldn't complete the request. Try again."), { text: all });
      },
      deleteBrand: async (id) => {
        must(await sb.rpc("brand_kit_delete", { p_id: id }));
      },
      saveDraft: async (p) => {
        const r = await postJson<{ formId: string }>(sessionRef.current, "/api/studio", { workspaceId: ws.id, mode: "save", ...p });
        invalidate(`forms:${ws.id}:home`);
        return r;
      },
      // The form's emails are its own workflow's (234): it's made with the form, and Back there comes back here.
      openFormWorkflow: async (id) => {
        const flow = (await sb.from("workflows").select("id").eq("form_id", id).maybeSingle()).data as { id: string } | null;
        if (flow) navRef.current("workflows", flow.id, "from=form");
        else await tell("No workflow yet", "Save the form and try again.");
      },
      // Loaded only when an empty canvas shows them, so the catalog stays out of the Studio's first load.
      templates: async () => (await import("@/lib/forms/gallery/studioList")).studioTemplates(),
      templatePage: async (id, css, pages) => (await import("@/lib/forms/gallery/studioList")).templatePreview(id, css, pages),
      useTemplate: async (id, look) => {
        const r = await postJson<{ id: string; workflowError?: string }>(sessionRef.current, "/api/forms/templates", { workspaceId: ws.id, template: id, ...look });
        invalidate(`forms:${ws.id}:home`);
        invalidate(`form_names:${ws.id}`);
        invalidate("app_counts");
        invalidate(`workflows:${ws.id}`);
        return r;
      },
      openForm: (id) => navRef.current("forms", id),
      publishOrShare: () => partsRef.current.onPublish?.(),
    };
    const ctl = mountStudio(shell, api);
    if (controlRef) controlRef.current = ctl;
    return () => {
      ctl.stop();
      if (controlRef?.current === ctl) controlRef.current = null;
      shell.innerHTML = "";
    };
  }, [sb, ws.id, formId, chatId, fresh, text, controlRef]);

  return <div ref={hostRef} data-studio-host="" className="relative flex h-full min-h-0 flex-1 flex-col bg-card" />;
}
