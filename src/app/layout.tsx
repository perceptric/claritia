import type { Metadata } from "next";
import { Geist, Geist_Mono, Inter } from "next/font/google";
import "./globals.css";

// Geist for every word and Geist Mono for labels, code and ids (docs/brand.md), served from our own origin and
// preloaded (next/font). Inter stays loaded for the booking page and form looks that name it. The fonts keep their
// names, so every stylesheet that says "Geist", "Geist Mono" or "Inter" gets them.
const geist = Geist({ subsets: ["latin"], display: "swap", variable: "--font-geist" });
const mono = Geist_Mono({ subsets: ["latin"], weight: ["400", "500"], display: "swap", variable: "--font-geist-mono", preload: false });
const inter = Inter({ subsets: ["latin"], weight: ["400", "500", "600", "700"], display: "swap", variable: "--font-inter", preload: false });

export const metadata: Metadata = {
  title: "Claritia",
  description: "Forms, Meetings and Workflows: forms that turn visitors into leads, meetings that book them, and workflows that follow up.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`h-full ${geist.variable} ${inter.variable} ${mono.variable}`} suppressHydrationWarning>
      <body className="grain min-h-full font-sans antialiased">{children}</body>
    </html>
  );
}
