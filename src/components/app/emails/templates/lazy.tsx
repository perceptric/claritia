"use client";

// The email template screens, loaded when they're first shown: the 112 templates and their words stay out of the pages
// that can open them.

import dynamic from "next/dynamic";

export const TemplateGallery = dynamic(() => import("./TemplateGallery").then((m) => m.TemplateGallery), { ssr: false });
export const Suggested = dynamic(() => import("./TemplateCards").then((m) => m.Suggested), { ssr: false, loading: () => <div className="mt-7 h-[230px] basis-full animate-pulse rounded-[10px] bg-paper" /> });
