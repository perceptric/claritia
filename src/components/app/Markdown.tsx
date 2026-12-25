"use client";

// Markdown, read: bold words, lists and links with no raw marks (src/lib/agent/skills/markdown.ts). A skill's file on its
// page (`Markdown`) and Tia's replies wherever she talks (`Reply`: the shared thread in AgentBar.tsx and the Blog's).

import { useMemo } from "react";
import { blocks, type Block, type Inline } from "@/lib/agent/skills/markdown";
import { NAV } from "@/lib/nav";

type Open = (href: string) => void;

/** A page of the app opens in place; anything else in a new tab. */
const inApp = (href: string) => NAV.some((n) => n.route === href.split(/[/?#]/)[1]) && href.startsWith("/");

function Line({ text, onOpen }: { text: Inline[]; onOpen?: Open }) {
  return (
    <>
      {text.map((t, i) =>
        t.kind === "bold" ? (
          <strong key={i} className="font-semibold text-ink">
            {t.text}
          </strong>
        ) : t.kind === "italic" ? (
          <em key={i}>{t.text}</em>
        ) : t.kind === "code" ? (
          <code
            key={i}
            className="rounded-[4px] bg-paper-deep px-1 py-px font-mono text-[12px] text-ink"
          >
            {t.text}
          </code>
        ) : t.kind === "link" ? (
          <a
            key={i}
            href={t.href}
            {...(onOpen && inApp(t.href)
              ? {
                  onClick: (e: React.MouseEvent) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
                    e.preventDefault();
                    onOpen(t.href);
                  },
                }
              : { target: "_blank", rel: "noopener noreferrer" })}
            className={`rounded-sm text-ink underline decoration-line-strong underline-offset-2 hover:decoration-ink focus-visible:shadow-focus ${t.bold ? "font-semibold" : ""}`}
          >
            {t.text}
          </a>
        ) : (
          <span key={i}>{t.text}</span>
        ),
      )}
    </>
  );
}

function BlockView({ b, chat, onOpen }: { b: Block; chat?: boolean; onOpen?: Open }) {
  // In a reply a new line is a new line.
  const lines = chat ? "whitespace-pre-line" : "";
  switch (b.kind) {
    case "heading":
      // A chat has no titles: a heading there is a bold line.
      return chat ? (
        <p className="font-semibold break-words text-ink">
          <Line text={b.text} onOpen={onOpen} />
        </p>
      ) : b.level === 1 ? (
        <h2 className="text-[22px] leading-[1.25] font-bold tracking-[-0.028em] break-words text-ink">
          <Line text={b.text} />
        </h2>
      ) : (
        <h3
          className={`pt-2 font-semibold break-words text-ink ${b.level === 2 ? "text-[16px]" : "text-[14px]"}`}
        >
          <Line text={b.text} />
        </h3>
      );
    case "para":
      return (
        <p className={`break-words ${lines}`}>
          <Line text={b.text} onOpen={onOpen} />
        </p>
      );
    case "list": {
      const L = b.ordered ? "ol" : "ul";
      return (
        <L
          {...(b.ordered && b.start !== 1 ? { start: b.start } : {})}
          className={`flex flex-col gap-1.5 pl-5 ${b.ordered ? "list-decimal" : "list-disc"} marker:text-faint`}
        >
          {b.items.map((it, i) => (
            <li key={i} className="pl-1 break-words">
              <Line text={it} onOpen={onOpen} />
              {b.under[i] ? (
                <div className="pt-1.5">
                  <BlockView b={b.under[i]} chat={chat} onOpen={onOpen} />
                </div>
              ) : null}
            </li>
          ))}
        </L>
      );
    }
    case "quote":
      return (
        <blockquote className={`border-l-2 border-line-strong pl-3 break-words text-muted ${lines}`}>
          <Line text={b.text} onOpen={onOpen} />
        </blockquote>
      );
    case "code":
      return (
        <pre className="overflow-x-auto rounded-md bg-paper px-3 py-2.5 font-mono text-[12px] leading-relaxed text-ink">
          {b.text}
        </pre>
      );
    case "rule":
      return <hr className="border-line" />;
  }
}

/** A skill file, read: headings, lists and words, no raw marks. */
export function Markdown({ md }: { md: string }) {
  const list = useMemo(() => blocks(md), [md]);
  return (
    <div className="flex min-w-0 flex-col gap-3 text-[14px] leading-relaxed text-body">
      {list.map((b, i) => (
        <BlockView key={i} b={b} />
      ))}
    </div>
  );
}

/** What Tia says in a chat. What a person types stays as they typed it. */
export function Reply({ text, onOpen, className = "text-body" }: { text: string; onOpen?: Open; className?: string }) {
  const list = useMemo(() => blocks(text, true), [text]);
  return (
    <div className={`flex min-w-0 flex-col gap-3 text-[14px] leading-relaxed ${className}`}>
      {list.map((b, i) => (
        <BlockView key={i} b={b} chat onOpen={onOpen} />
      ))}
    </div>
  );
}
