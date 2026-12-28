import type { Metadata } from "next";
import { Geist_Mono, Inter } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";

// The website's fonts (docs/brand.md): Aptos for text and Corbel for headings where the reader has them, and Hanken
// Grotesk and Mukta, cut to their size, for everyone else. Inter for the logo and landing pages, and Geist Mono for
// eyebrows, code and ids. All come from our own origin (next/font). Inter and Geist Mono keep their names, so every
// stylesheet that says "Inter" or "Geist Mono" (globals.css, the booking and form looks) gets them.
const text = localFont({ src: "./fonts/hanken-grotesk-latin.woff2", weight: "400 700", display: "swap", variable: "--font-hanken", declarations: [{ prop: "size-adjust", value: "104%" }] });
const head = localFont({
  src: [
    { path: "./fonts/mukta-latin-400.woff2", weight: "400" },
    { path: "./fonts/mukta-latin-700.woff2", weight: "700" },
  ],
  display: "swap",
  variable: "--font-mukta",
  declarations: [
    { prop: "ascent-override", value: "95%" },
    { prop: "descent-override", value: "25%" },
    { prop: "line-gap-override", value: "0%" },
  ],
});
const inter = Inter({ subsets: ["latin"], weight: ["400", "500", "600", "700"], display: "swap", variable: "--font-inter" });
const mono = Geist_Mono({ subsets: ["latin"], weight: ["400", "500"], display: "swap", variable: "--font-geist-mono", preload: false });

export const metadata: Metadata = {
  title: "Claritia",
  description: "Emails, Workflows and Forms: forms that turn visitors into leads, and emails and workflows that follow up.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`h-full ${text.variable} ${head.variable} ${inter.variable} ${mono.variable}`} suppressHydrationWarning>
      <body className="grain min-h-full font-sans antialiased">{children}</body>
    </html>
  );
}
