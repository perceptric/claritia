"use client";

// Design from your own AI (docs/mcp.md): the first way to make a form, offered on every Forms page. A pop-up with the MCP address to copy into the
// person's own assistant and, one click on, that assistant's steps (views/Assistants.tsx). The address asks for sign-in,
// so the form the assistant designs lands in this workspace.

import { useState } from "react";
import { WORKSPACE_MCP_URL } from "@/lib/oauth/meta";
import { Plug } from "../../Icons";
import { Mark } from "../../Logo";
import { BrandLogo } from "../BrandLogo";
import { Popup } from "../Popup";
import { FieldName } from "../fieldIcons";
import { Button } from "../ui";
import { ASSISTANTS, AssistantSheet, type Assistant } from "../views/Assistants";
import { copyText, useNote } from "./parts";

/** How long the button says Copied (ms). */
const COPIED_MS = 1600;
const TILE = "flex size-12 shrink-0 items-center justify-center rounded-xl bg-card shadow-hover";
/** The assistants in the picture: the first three, on their way to Claritia. */
const SHOWN = 3;

/** A named part of the pop-up. Not a label: what's in it is read or clicked, never filled in. */
function Part({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex min-w-0 flex-col gap-1.5">
      <FieldName>{label}</FieldName>
      {children}
    </div>
  );
}

/** Its button, for the pages where a form starts: it opens the pop-up. */
export function OwnAiButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="ghost" icon={<Plug size={14} />} onClick={() => setOpen(true)}>
        Design from your own AI
      </Button>
      {open ? <OwnAi onClose={() => setOpen(false)} /> : null}
    </>
  );
}

export function OwnAi({ onClose }: { onClose: () => void }) {
  const [steps, setSteps] = useState<Assistant | null>(null);
  const [copied, setCopied] = useState(false);
  const note = useNote();
  if (steps) return <AssistantSheet name="Forms" a={steps} onClose={onClose} />;
  const copy = async () => {
    if (!(await copyText(WORKSPACE_MCP_URL))) return note.show("Copy failed. Select the address and copy it manually.");
    setCopied(true);
    setTimeout(() => setCopied(false), COPIED_MS);
  };
  return (
    <Popup
      wide
      title="Design from your own AI"
      body="You know what you want best. Connect to Claritia MCP from your own AI assistant, ask it to design the exact form you want, then let Claritia handle the backend."
      art={
        <span className="m-auto flex items-center">
          {ASSISTANTS.filter((a) => a.id !== "claude_code")
            .slice(0, SHOWN)
            .map((a) => (
              <span key={a.id} className={`${TILE} mr-1.5`}>
                <BrandLogo domain={a.domain} name={a.name} size={26} />
              </span>
            ))}
          <span className="ml-0.5 h-px w-10 border-t border-dashed border-line-strong" />
          <span className={`${TILE} ml-2`}>
            <Mark size={30} />
          </span>
        </span>
      }
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button autoFocus onClick={() => void copy()}>
            {copied ? "Copied" : "Copy address"}
          </Button>
        </>
      }
    >
      <div className="flex min-w-0 flex-col gap-4">
        <Part label="MCP address">
          <code className="block min-w-0 rounded-md bg-paper px-3 py-2.5 font-mono text-[12px] leading-[18px] [overflow-wrap:anywhere] text-ink shadow-input select-all">{WORKSPACE_MCP_URL}</code>
        </Part>
        <Part label="Setup steps">
          <div className="flex min-w-0 flex-wrap gap-1.5">
            {ASSISTANTS.map((a) => (
              <button key={a.id} type="button" onClick={() => setSteps(a)} className="press flex h-8 items-center gap-1.5 rounded-sm bg-card px-2.5 text-[13px] text-ink shadow-chip hover:bg-hover focus-visible:shadow-focus focus-visible:outline-none">
                <span aria-hidden="true" className="flex">
                  <BrandLogo domain={a.domain} name={a.name} size={14} />
                </span>
                {a.name}
              </button>
            ))}
          </div>
        </Part>
      </div>
    </Popup>
  );
}
