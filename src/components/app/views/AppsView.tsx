"use client";

// Apps (docs/audienceful-gaps-plan.md G2, docs/redesign-plan.md R2): every tool Claritia connects to, on its own page
// in the sidebar. All, Connected, Recommended and Move from another tool tabs with a search; on All the Connected list
// (status, last sync, Manage), then categories down the left beside groups of app cards, each a logo, the name, one
// line, a plan tag where one is needed and Connect on hover (Finish connecting first, for the tools picked in setup). The
// connecting itself is Settings › Integrations' code (SourcesSettings in apps mode). AI assistants and the API are a
// group of their own: an assistant opens a sheet with the MCP address and the steps for each. Move from another tool
// holds the imports (G7). Request app is in the header.

import { useState } from "react";
import { APP_URL } from "@/lib/site";
import { BrandLogo } from "../BrandLogo";
import { CopyButton } from "../CopyButton";
import { Wizard } from "../Wizard";
import { ConnectPicture } from "../WizardPictures";
import { Button, Field, Input, Page, Tabs, useLoad, must, type ViewProps } from "../ui";
import { Code, Search } from "../../Icons";
import { AppGroup, AppTile } from "./AppPieces";
import { appCounts, SourcesSettings } from "./SourcesSettings";
import { MoveApps } from "./MoveApps";
import { RequestApp } from "./RequestApp";

const MCP = `${APP_URL}/api/mcp`;
const RECOMMENDED_COUNT = appCounts().recommended;
const JSON_INDENT = 2;

type Assistant = { id: "claude" | "chatgpt" | "claude_code" | "cursor" | "codex"; name: string; domain: string; line: string };
const API = { id: "api", name: "API", domain: "", line: "" } as const;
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
    <Wizard name="Apps" title={`Connect ${a.name}`} onClose={onClose} stage={<ConnectPicture apps={[{ key: a.id, logo: <BrandLogo domain={a.domain} name={a.name} size={48} />, name: a.name }]} />}>
      <div className="flex min-w-0 flex-col gap-5">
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
    </Wizard>
  );
}

type Tab = "all" | "connected" | "recommended" | "move";

export function AppsView(props: ViewProps) {
  const { sb, session, ws, role, navigate } = props;
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<Tab>(props.id === "move" ? "move" : "all");
  const [assistant, setAssistant] = useState<Assistant | null>(null);
  const [asking, setAsking] = useState(false);
  const [connected, setConnected] = useState<number | undefined>(undefined);
  const picked = useLoad(async () => ((must(await sb.from("workspaces").select("picked_tools").eq("id", ws.id).maybeSingle()) as { picked_tools?: string[] } | null)?.picked_tools ?? []), ws.id);
  const words = q.trim().toLowerCase();
  // Claude, ChatGPT and the coding tools connect from their side; the API takes a key from Settings.
  const ai = tab === "all" ? [...ASSISTANTS.filter((a) => !words || a.name.toLowerCase().includes(words)), ...(!words || "api".includes(words) ? [API] : [])] : [];
  const aiGroup = ai.length ? (
    <AppGroup label="AI and API">
      {ai.map((a) =>
        a.id === "api" ? (
          <AppTile key={a.id} logo={<span className="flex size-9 shrink-0 items-center justify-center bg-paper text-ink"><Code size={16} /></span>} name="API" line="Send and read with your own code" onOpen={() => navigate("settings", "keys")}>
            <Button variant="ghost" size="sm" onClick={() => navigate("settings", "keys")}>
              API keys
            </Button>
          </AppTile>
        ) : (
          <AppTile key={a.id} logo={<BrandLogo domain={a.domain} name={a.name} size={36} />} name={a.name} line={a.line} onOpen={() => setAssistant(a)}>
            <Button variant="ghost" size="sm" onClick={() => setAssistant(a)}>
              Set up
            </Button>
          </AppTile>
        ),
      )}
    </AppGroup>
  ) : null;

  return (
    <Page
      title="Apps"
      flush
      actions={
        <Button variant="ghost" onClick={() => setAsking(true)}>
          Request app
        </Button>
      }
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2 px-6 pt-5">
        <Tabs<Tab>
          inline
          value={tab}
          onChange={setTab}
          tabs={[
            { value: "all", label: "All" },
            { value: "connected", label: "Connected", count: connected || undefined },
            { value: "recommended", label: "Recommended", count: RECOMMENDED_COUNT },
            { value: "move", label: "Move from another tool" },
          ]}
        />
        {tab !== "move" ? (
          <label className="relative ml-auto flex w-full items-center sm:w-72">
            <Search size={14} className="pointer-events-none absolute left-3 text-faint" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search apps" aria-label="Search apps" className="h-8 pl-8" />
          </label>
        ) : null}
      </div>
      <div className="flex min-w-0 flex-col gap-7 px-6 pt-5 pb-10">
        {tab === "move" ? (
          <MoveApps {...props} />
        ) : (
          <SourcesSettings
            sb={sb}
            session={session}
            ws={ws}
            role={role}
            onBilling={() => navigate("settings", "billing")}
            onAudience={(view) => navigate("emails", `audiences/ready/${view}`)}
            apps={{ q, cat: tab, picked: picked.data ?? [], tail: { node: aiGroup, count: ai.length }, onConnected: setConnected, onClear: () => setQ("") }}
          />
        )}
        {words && tab !== "move" ? (
          <p className="text-[13px] text-muted">
            Don&apos;t see yours?{" "}
            <button type="button" onClick={() => setAsking(true)} className="rounded-sm font-medium text-ink underline-offset-2 hover:underline focus-visible:shadow-focus">
              Request it
            </button>
          </p>
        ) : null}
      </div>
      {assistant ? <AssistantSheet a={assistant} onClose={() => setAssistant(null)} /> : null}
      {asking ? <RequestApp session={session} wsId={ws.id} initial={q.trim()} onClose={() => setAsking(false)} /> : null}
    </Page>
  );
}
