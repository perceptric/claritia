"use client";

// Publishing › Send setup instructions to your developer (docs/landing-sites-plan.md section 9): one email field, and
// Send instructions emails the setup steps (/api/pages/developer). Opened from Other platform, an embed step or the
// custom domain sheet; Back returns there.

import { useState } from "react";
import { Mail } from "../../Icons";
import { Sheet } from "../Sheet";
import { toast } from "../Toaster";
import { Button, ErrorNote, errorText, Field, Input, type ViewProps } from "../ui";
import { ICON } from "./SiteParts";
import { sendInstructions, type InstructionsBody } from "./sitesApi";

type Props = Pick<ViewProps, "session" | "ws"> & {
  title: string;
  /** What the email covers: the website code, or one domain's DNS record. */
  ask: Omit<InstructionsBody, "email">;
  onBack: () => void;
  onClose: () => void;
};

const FORM_ID = "developer-instructions";

export function DeveloperSheet({ session, ws, title, ask, onBack, onClose }: Props) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const send = async () => {
    setBusy(true);
    setError("");
    try {
      await sendInstructions(session, ws.id, { ...ask, email: email.trim() });
      toast(`Instructions sent to ${email.trim()}`);
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button variant="plain" onClick={onBack}>
            Back
          </Button>
          <Button type="submit" form={FORM_ID} disabled={!email.trim()} busy={busy}>
            Send instructions
          </Button>
        </>
      }
    >
      <form
        id={FORM_ID}
        className="flex min-w-0 flex-col gap-4 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (email.trim() && !busy) void send();
        }}
      >
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="text-[15px] font-medium tracking-[-0.01em] break-words text-ink">Send setup instructions to your developer</h3>
          <p className="text-[13px] break-words text-muted">Setup takes about 5 minutes.</p>
        </div>
        <Field label="Developer email">
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="dev@acme.com" autoComplete="off" autoFocus />
        </Field>
        <div className="flex min-w-0 items-center gap-2.5 rounded-lg bg-paper px-3 py-2.5 text-[13px] text-body">
          <Mail size={ICON} className="shrink-0 text-muted" />
          <span className="min-w-0 break-words">You&apos;ll be notified when the integration is live.</span>
        </div>
        {error ? <ErrorNote message={error} /> : null}
      </form>
    </Sheet>
  );
}
