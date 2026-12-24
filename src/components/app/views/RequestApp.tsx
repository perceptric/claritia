"use client";

// Request app (docs/audienceful-gaps-plan.md G2): on the Apps page, and "Don't see yours?" in setup's Connect your tools
// step. The tool's name and what it should do go to /api/apps/request.

import { useState } from "react";
import { Wizard } from "../Wizard";
import { BrandLogo } from "../BrandLogo";
import { ConnectPicture } from "../WizardPictures";
import { toast } from "../Toaster";
import { Button, ErrorNote, errorText, Field, Input, postJson, type ViewProps } from "../ui";

const TEXTAREA = "min-h-24 w-full resize-y rounded-md bg-card px-3 py-2 text-[14px] text-ink shadow-input outline-none placeholder:text-faint";

/** Request app: the tool's name and what it should do. */
export function RequestApp({ session, wsId, onClose, initial = "" }: { session: ViewProps["session"]; wsId: string; onClose: () => void; initial?: string }) {
  const [name, setName] = useState(initial);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const send = async () => {
    setBusy(true);
    setError("");
    try {
      await postJson(session, "/api/apps/request", { workspaceId: wsId, name, note });
      toast("Thank you. We'll notify you when it's available.");
      onClose();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  return (
    <Wizard
      title="Request app"
      stage={<ConnectPicture apps={name.trim() ? [{ key: "app", logo: <BrandLogo domain="" name={name.trim()} size={52} />, name: name.trim() }] : []} />}
      onClose={onClose}
      footer={
        <>
          <Button disabled={!name.trim() || busy} busy={busy} onClick={() => void send()}>
            Send request
          </Button>
        </>
      }
    >
      <form
        className="flex min-w-0 flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) void send();
        }}
      >
        <ErrorNote message={error} />
        <Field label="Tool">
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoFocus placeholder="Squarespace Commerce" />
        </Field>
        <Field label="Use case">
          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} rows={4} className={TEXTAREA} placeholder="Add new customers to a list" />
        </Field>
      </form>
    </Wizard>
  );
}

