"use client";

// The whole email as HTML (the Brew comparison, step 3): what goes out, built with the same styles the builder shows,
// to read, copy or save as a file for another email tool. A page over the builder.

import { useEffect, useMemo } from "react";
import { Download } from "../../Icons";
import { copyText } from "../CopyButton";
import { toast } from "../Toaster";
import { Button } from "../ui";
import { Wizard } from "../Wizard";
import { HtmlPicture } from "../WizardPictures";

export function CodeView({
  html,
  name,
  onClose,
}: {
  html: string;
  name: string;
  onClose: () => void;
}) {
  const kb = Math.round(new TextEncoder().encode(html).length / 1024);
  const url = useMemo(
    () => URL.createObjectURL(new Blob([html], { type: "text/html" })),
    [html],
  );
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  const file = `${
    (name || "email")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "email"
  }.html`;
  return (
    <Wizard
      title="HTML code"
      sub={`${kb} KB`}
      size="wide"
      stage={<HtmlPicture html={html} />}
      onClose={onClose}
      footer={
        <>
          <Button
            onClick={async () =>
              (await copyText(html))
                ? toast("HTML copied")
                : toast({ text: "Copy failed. Select the code and copy it manually.", tone: "error" })
            }
          >
            Copy HTML
          </Button>
          <a href={url} download={file} className="inline-flex h-8 items-center gap-1.5 rounded-sm bg-card px-3.5 text-[13px] font-medium text-ink shadow-outline hover:bg-paper">
            <Download size={14} />
            Download
          </a>
        </>
      }
    >
      <pre className="m-0 max-h-[60vh] overflow-auto rounded-xl bg-paper px-5 py-4 font-mono text-[12px] leading-[1.6] whitespace-pre-wrap text-text wrap-anywhere shadow-rest">{html}</pre>
    </Wizard>
  );
}
