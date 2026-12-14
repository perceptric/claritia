import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Claritia",
  description: "The agentic marketing platform: Claritia turns website visitors into leads and leads into meetings.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Geist:wght@300..600&family=Geist+Mono:wght@400;500&display=swap" />
      </head>
      <body className="min-h-full font-sans antialiased">{children}</body>
    </html>
  );
}
