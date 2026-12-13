"use client";

// Apps (docs/audienceful-gaps-plan.md G2): every tool Claritia connects to, on its own page in the sidebar. Groups on the
// left with their counts (a row of chips on a phone), a search with the count, and Request app. Installed apps first,
// then the Native apps (API, Claude, ChatGPT, Stripe, Shopify, Zapier, Make), then every app. The connecting itself is
// Settings › Integrations' code (SourcesSettings in apps mode). AI assistants open a sheet with the MCP address and the
// steps for each; Move from another tool holds the imports (G7).

import { useMemo, useState } from "react";
import { APP_URL } from "@/lib/site";
import { BrandLogo } from "../BrandLogo";
import { CopyButton } from "../CopyButton";
import { Sheet } from "../Sheet";
import { Button, Field, Input, Page, useLoad, must, type ViewProps } from "../ui";
import { Search } from "../../Icons";
import { appCounts, CATS, SourcesSettings } from "./SourcesSettings";
import { MoveApps, MOVE_TOOLS } from "./MoveApps";
import { RequestApp } from "./RequestApp";

const MCP = `${APP_URL}/api/mcp`;
const JSON_INDENT = 2;

type Assistant = { id: "claude" | "chatgpt" | "claude_code" | "cursor" | "codex"; name: string; domain: string; line: string };
export const ASSISTANTS: Assistant[] = [
  { id: "claude", name: "Claude", domain: "claude.ai", line: "Draft emails, build lists and check results from Claude" },
  { id: "chatgpt", name: "ChatGPT", domain: "chatgpt.com", line: "Work on your emails and lists from ChatGPT" },
  { id: "claude_code", name: "Claude Code", domain: "claude.com", line: "Use Claritia from your terminal" },
  { id: "cursor", name: "Cursor", domain: "cursor.com", line: "Use Claritia from your editor" },
  { id: "codex", name: "Codex", domain: "openai.com", line: "Use Claritia from OpenAI's coding agent" },
];

/** What to do in each assistant, in its own words for its own menus. */
function steps(id: Assistant["id"]): { lines: string[]; code?: string } {
  if (id === "claude") return { lines: ["In Claude, open Settings, then Connectors.", "Click Add custom connector and paste the address below.", "Click Connect and approve on Claritia's page."] };
  if (id === "chatgpt") return { lines: ["In ChatGPT, open Settings, then Apps and Connectors.", "Create a connector and paste the address below.", "Click Connect and approve on Claritia's page."] };
  if (id === "claude_code") return { lines: ["Make a key in Settings › API keys.", "Run this, with your key in place of clr_…"], code: `claude mcp add --transport http claritia ${MCP} --header "Authorization: Bearer clr_..."` };
  if (id === "cursor") return { lines: ["Make a key in Settings › API keys.", "Add this to .cursor/mcp.json, with your key in place of clr_…"], code: JSON.stringify({ mcpServers: { claritia: { url: MCP, headers: { Authorization: "Bearer clr_..." } } } }, null, JSON_INDENT) };
  return { lines: ["Make a key in Settings › API keys.", "Add this to ~/.codex/config.toml, with your key in place of clr_…"], code: `[mcp_servers.claritia]\nurl = "${MCP}"\nhttp_headers = { Authorization = "Bearer clr_..." }` };
}

function AssistantSheet({ a, onClose }: { a: Assistant; onClose: () => void }) {
  const s = steps(a.id);
  return (
    <Sheet title={a.name} onClose={onClose}>
      <div className="flex min-w-0 flex-col gap-5 p-5">
        <div className="flex min-w-0 items-center gap-3">
          <BrandLogo domain={a.domain} name={a.name} size={36} />
          <p className="min-w-0 text-[13.5px] text-muted">{a.line}</p>
        </div>
        <ol className="flex flex-col gap-2 text-[13.5px] text-ink">
          {s.lines.map((l, i) => (
            <li key={l} className="flex min-w-0 gap-2.5">
              <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-paper text-[11.5px] text-muted shadow-chip tabular-nums">{i + 1}</span>
              <span className="min-w-0">{l}</span>
            </li>
          ))}
        </ol>
        <Field label="Address">
          <div className="flex min-w-0 items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-md bg-paper px-3 py-2 font-mono text-[12px] text-ink shadow-input" title={MCP}>
              {MCP}
            </code>
            <CopyButton text={MCP} label="Copy" />
          </div>
        </Field>
        {s.code ? (
          <div className="flex min-w-0 flex-col gap-2">
            <pre className="overflow-x-auto rounded-md bg-paper px-3 py-2.5 font-mono text-[11.5px] leading-relaxed whitespace-pre text-ink shadow-input">{s.code}</pre>
            <div>
              <CopyButton text={s.code} label="Copy" />
            </div>
          </div>
        ) : null}
      </div>
    </Sheet>
  );
}

const GROUPS = [{ id: "recommended", label: "Recommended" }, ...CATS.filter((c) => c.id !== "other"), { id: "ai", label: "AI assistants" }, { id: "move", label: "Move from another tool" }];

export function AppsView(props: ViewProps) {
  const { sb, session, ws, role, navigate } = props;
  const [q, setQ] = useState("");
  const [cat, setCat] = useState(props.id === "move" ? "move" : "all");
  const [assistant, setAssistant] = useState<Assistant | null>(null);
  const [asking, setAsking] = useState(false);
  const picked = useLoad(async () => ((must(await sb.from("workspaces").select("picked_tools").eq("id", ws.id).maybeSingle()) as { picked_tools?: string[] } | null)?.picked_tools ?? []), ws.id);
  const counts = useMemo<Record<string, number>>(() => ({ ...appCounts(), ai: ASSISTANTS.length, move: MOVE_TOOLS.length }), []);
  const total = useMemo(() => CATS.reduce((n, c) => n + (counts[c.id] ?? 0), 0) + ASSISTANTS.length, [counts]);
  const groups = GROUPS.filter((g) => counts[g.id]);
  const words = q.trim().toLowerCase();
  const shownAssistants = ASSISTANTS.filter((a) => (cat === "ai" || (cat === "all" && words)) && (!words || a.name.toLowerCase().includes(words)));
  const pick = (id: string) => setCat(cat === id ? "all" : id);

  return (
    <Page
      title="Apps"
      actions={
        <Button variant="ghost" size="sm" onClick={() => setAsking(true)}>
          Request app
        </Button>
      }
    >
      <div className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-5 md:flex-row md:items-start md:gap-8">
        <nav aria-label="App groups" className="flex min-w-0 flex-wrap gap-1.5 md:sticky md:top-0 md:w-56 md:shrink-0 md:flex-col md:flex-nowrap md:gap-0.5">
          {groups.map((g) => {
            const on = cat === g.id;
            return (
              <button
                key={g.id}
                type="button"
                aria-pressed={on}
                onClick={() => pick(g.id)}
                className={`press flex min-w-0 items-center justify-between gap-3 rounded-full px-3 py-1.5 text-left text-[13px] focus-visible:shadow-focus md:rounded-md ${on ? "bg-card text-ink shadow-chip" : "text-body hover:bg-hover hover:text-ink"}`}
              >
                <span className="min-w-0">{g.label}</span>
                <span className="text-[12px] text-faint tabular-nums">{counts[g.id]}</span>
              </button>
            );
          })}
        </nav>
        <div className="flex min-w-0 flex-1 flex-col gap-5">
          <label className="relative flex min-w-0 items-center">
            <Search size={14} className="pointer-events-none absolute left-3 text-faint" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${total} apps`} aria-label="Search apps" className="pl-8" />
          </label>
          {cat === "move" ? <MoveApps {...props} /> : null}
          {cat !== "move" && (cat === "ai" || shownAssistants.length) ? (
            <section aria-label="AI assistants" className="flex min-w-0 flex-col gap-3">
              {cat !== "ai" ? <h2 className="text-[14px] font-medium text-ink">AI assistants</h2> : null}
              <ul className="flex min-w-0 flex-col overflow-hidden rounded-xl bg-card shadow-rest">
                {shownAssistants.map((a) => (
                  <li key={a.id} className="border-b border-line last:border-b-0">
                    <button type="button" onClick={() => setAssistant(a)} className="press flex w-full min-w-0 items-center gap-3 px-4 py-3 text-left hover:bg-paper focus-visible:shadow-focus">
                      <BrandLogo domain={a.domain} name={a.name} size={36} />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="text-[14px] font-medium text-ink">{a.name}</span>
                        <span className="text-[12.5px] text-muted">{a.line}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {cat === "ai" || cat === "move" ? null : (
            <SourcesSettings
              sb={sb}
              session={session}
              ws={ws}
              role={role}
              onBilling={() => navigate("settings", "billing")}
              apps={{ q, cat, picked: picked.data ?? [], onAssistant: (id) => setAssistant(ASSISTANTS.find((a) => a.id === id)!), onApi: () => navigate("settings", "keys") }}
            />
          )}
          {words && cat !== "move" ? (
            <p className="text-[13px] text-muted">
              Don&apos;t see yours?{" "}
              <button type="button" onClick={() => setAsking(true)} className="font-medium text-ink underline-offset-2 hover:underline">
                Request it
              </button>
            </p>
          ) : null}
        </div>
      </div>
      {assistant ? <AssistantSheet a={assistant} onClose={() => setAssistant(null)} /> : null}
      {asking ? <RequestApp session={session} wsId={ws.id} initial={q.trim()} onClose={() => setAsking(false)} /> : null}
    </Page>
  );
}
