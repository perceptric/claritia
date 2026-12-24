"use client";

// The AI assistants that work with Claritia over MCP, and how each one connects: in Apps, and from Forms › Design from
// your own AI (forms/OwnAi.tsx).

import { WORKSPACE_MCP_URL as MCP } from "@/lib/oauth/meta";
import { BrandLogo } from "../BrandLogo";
import { CopyButton } from "../CopyButton";
import { Field } from "../ui";
import { Wizard } from "../Wizard";
import { ConnectPicture } from "../WizardPictures";

const JSON_INDENT = 2;

export type Assistant = { id: "claude" | "chatgpt" | "claude_code" | "cursor" | "codex"; name: string; domain: string; line: string };
export const ASSISTANTS: Assistant[] = [
  { id: "claude", name: "Claude", domain: "claude.ai", line: "Draft emails, build lists and check results from Claude" },
  { id: "chatgpt", name: "ChatGPT", domain: "chatgpt.com", line: "Work on your forms, emails and lists from ChatGPT" },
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

export function AssistantSheet({ a, onClose, name = "Apps" }: { a: Assistant; onClose: () => void; /** The page it opens from. */ name?: string }) {
  const s = steps(a.id);
  return (
    <Wizard name={name} title={`Connect ${a.name}`} onClose={onClose} stage={<ConnectPicture apps={[{ key: a.id, logo: <BrandLogo domain={a.domain} name={a.name} size={48} />, name: a.name }]} />}>
      <div className="flex min-w-0 flex-col gap-5">
        <div className="flex min-w-0 items-center gap-3">
          <BrandLogo domain={a.domain} name={a.name} size={36} />
          <p className="min-w-0 text-[14px] text-muted">{a.line}</p>
        </div>
        <ol className="flex flex-col gap-2 text-[14px] text-ink">
          {s.lines.map((l, i) => (
            <li key={l} className="flex min-w-0 gap-2.5">
              <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-paper text-[12px] text-muted shadow-chip tabular-nums">{i + 1}</span>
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
            <pre className="overflow-x-auto rounded-md bg-paper px-3 py-2.5 font-mono text-[12px] leading-relaxed whitespace-pre text-ink shadow-input">{s.code}</pre>
            <div>
              <CopyButton text={s.code} label="Copy" />
            </div>
          </div>
        ) : null}
      </div>
    </Wizard>
  );
}
