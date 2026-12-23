// Shadows as the Effects panel handles them: up to two, each with its place, blur, spread and color.

import { splitTop } from "./gradient.ts";

export type Shadow = { inset: boolean; x: number; y: number; blur: number; spread: number; color: string };
export const MAX_SHADOWS = 2;

export function parseShadows(raw: string | null | undefined): Shadow[] {
  const v = (raw ?? "").trim();
  if (!v || v === "none") return [];
  return splitTop(v).flatMap((one) => {
    const inset = /(^|\s)inset(\s|$)/.test(one);
    const rest = one.replace(/(^|\s)inset(?=\s|$)/, " ").trim();
    const color = /(rgba?\([^)]*\)|hsla?\([^)]*\)|#[0-9a-f]{3,8}|\$[a-z][a-z0-9-]*|white|black|transparent)/i.exec(rest)?.[0];
    const nums = rest.replace(color ?? "", " ").trim().split(/\s+/).map((n) => parseFloat(n));
    if (nums.length < 2 || nums.some((n) => !Number.isFinite(n))) return [];
    return [{ inset, x: nums[0]!, y: nums[1]!, blur: nums[2] ?? 0, spread: nums[3] ?? 0, color: color ?? "rgba(0, 0, 0, 0.2)" }];
  }).slice(0, MAX_SHADOWS);
}

export const writeShadows = (list: Shadow[]): string =>
  list.slice(0, MAX_SHADOWS).map((s) => `${s.inset ? "inset " : ""}${s.x}px ${s.y}px ${Math.max(0, s.blur)}px ${s.spread}px ${s.color}`).join(", ");

export const SHADOW_PRESETS: { name: string; shadows: Shadow[] }[] = [
  { name: "Small", shadows: [{ inset: false, x: 0, y: 1, blur: 3, spread: 0, color: "rgba(0, 0, 0, 0.12)" }] },
  { name: "Medium", shadows: [{ inset: false, x: 0, y: 4, blur: 12, spread: 0, color: "rgba(0, 0, 0, 0.12)" }] },
  { name: "Large", shadows: [{ inset: false, x: 0, y: 12, blur: 32, spread: 0, color: "rgba(0, 0, 0, 0.16)" }] },
];
