"use client";

// A link's QR code with its PNG and SVG downloads (a form's Share › QR code).

import { useEffect, useState } from "react";
import { Download } from "../Icons";
import { Button, ErrorNote, errorText } from "./ui";

/** QR codes are black on white whatever the theme: scanners need the contrast. */
const QR_COLORS = { dark: "#0a0a0a", light: "#ffffff" };
const PNG_WIDTH = 1024;
const PNG_MARGIN = 2;
/** The object URL of a saved SVG is let go after a second. */
const REVOKE_MS = 1000;
/**
 * Runs of anything but letters, digits, _ and - in a file name: "Demo form!" becomes "Demo-form-", "demo-form" stays
 * (https://regex101.com/?regex=%5B%5E%5Cw-%5D%2B&flags=g).
 */
const NOT_FILE_SAFE = /[^\w-]+/g;
/** Dashes at either end: matches the "-" in "-demo-", not the one in "de-mo" (https://regex101.com/?regex=%5E-%2B%7C-%2B%24&flags=g). */
const EDGE_DASHES = /^-+|-+$/g;
/** The scheme of a link: matches "https://" in "https://x.co", nothing in "x.co" (https://regex101.com/?regex=%5Ehttps%3F%3A%5C%2F%5C%2F). */
const SCHEME = /^https?:\/\//;

/** A link's QR code, made in the browser: the SVG to show and the PNG and SVG files to save. */
export function useQr(url: string, name: string) {
  const [svg, setSvg] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    const make = async () => {
      try {
        const q = await import("qrcode");
        const s = await q.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: QR_COLORS });
        if (live) setSvg(s);
      } catch (e) {
        if (live) setError(errorText(e));
      }
    };
    void make();
    return () => {
      live = false;
    };
  }, [url]);
  const file = `${name.replace(NOT_FILE_SAFE, "-").replace(EDGE_DASHES, "").toLowerCase() || "link"}-qr`;
  const png = async () => {
    const q = await import("qrcode");
    const a = document.createElement("a");
    a.href = await q.toDataURL(url, { width: PNG_WIDTH, margin: PNG_MARGIN, errorCorrectionLevel: "M" });
    a.download = `${file}.png`;
    a.click();
  };
  const saveSvg = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    a.download = `${file}.svg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), REVOKE_MS);
  };
  return { svg, error, setError, png, saveSvg };
}

/** A QR code in the page with its downloads. `center`: big, centered. */
export function QrCode({ url, name, center = false }: { url: string; name: string; center?: boolean }) {
  const q = useQr(url, name);
  const savePng = async () => {
    try {
      await q.png();
    } catch (e) {
      q.setError(errorText(e));
    }
  };
  return (
    <div className={`flex flex-col gap-3 ${center ? "items-center" : "items-start"}`}>
      <ErrorNote message={q.error} />
      {/* The SVG is made here from the link, never from outside text. */}
      <div aria-label={`QR code for ${url}`} role="img" className={`${center ? "size-64" : "size-56"} rounded-lg shadow-rest bg-white p-2 [&_svg]:size-full`} dangerouslySetInnerHTML={{ __html: q.svg }} />
      <code className="max-w-full truncate font-mono text-[12px] text-muted">{url.replace(SCHEME, "")}</code>
      <div className="flex flex-wrap gap-2">
        <Button variant="ghost" size="sm" disabled={!q.svg} onClick={() => void savePng()}>
          <Download size={14} />
          PNG
        </Button>
        <Button variant="ghost" size="sm" disabled={!q.svg} onClick={q.saveSvg}>
          <Download size={14} />
          SVG
        </Button>
      </div>
    </div>
  );
}
