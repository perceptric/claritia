"use client";

// A field drawn as plain text with one hairline under it, for property rows (a campaign's or a task's) where a boxed
// input looks like a form. The line darkens on hover and while typing.

import type { InputHTMLAttributes } from "react";

/** The look of a line field, for buttons that should match it (a date). */
export const LINE_FIELD =
  "h-8 min-w-0 rounded-none border-0 border-b border-line bg-transparent px-0 text-[13px] text-ink outline-none transition-colors duration-[140ms] placeholder:text-faint hover:border-ink/40 focus:border-ink";

export function LineInput({ className = "", ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...rest} className={`${LINE_FIELD} ${className}`} />;
}
