"use client";

// A country as its flag, with its name on hover. The flags are SVG files in public/flags (country-flag-icons, MIT), so
// they look the same everywhere: Windows has no flag emoji. A code with no flag shows the name.

import { useState } from "react";
import { countryName } from "@/lib/visitors/story";
import { Tip } from "./Tip";

const WIDE = 3;
const TALL = 2;

/** `place` is what the hover and screen readers say, when there's more than the country to say ("Austin, United States"). */
export function CountryFlag({ code, place, height = 12 }: { code: string; place?: string; height?: number }) {
  const [failed, setFailed] = useState(false);
  if (!code) return null;
  const name = place || countryName(code);
  if (failed) return <span className="text-[13px] text-faint">{name}</span>;
  const width = (height * WIDE) / TALL;
  return (
    <Tip text={name} className="inline-flex shrink-0">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/flags/${code.toLowerCase()}.svg`} alt={name} width={width} height={height} loading="lazy" onError={() => setFailed(true)} className="rounded-[2px] shadow-[0_0_0_1px_var(--color-line)]" style={{ width, height }} />
    </Tip>
  );
}
