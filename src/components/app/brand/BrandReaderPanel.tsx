"use client";

// The brand reader on Settings › Brand (docs/brand-reader.md): the brand card for the workspace's brand, its steps
// live while a read runs (polled every few seconds), Read again that keeps a person's edits, and Start over that
// doesn't. Before migration 226 the reader's columns aren't there, and the panel stays out of the way.

import { useEffect } from "react";
import { CARD_COLS, type CardKit } from "@/lib/brand/card";
import { cleanSteps, stillReading } from "@/lib/brand/readSteps";
import { AiMark } from "../Ai";
import { CardHead, invalidate, must, Panel, postJson, useQuery, type ViewProps } from "../ui";
import { BrandCard } from "./BrandCard";

const POLL_MS = 3000;

type Props = Pick<ViewProps, "sb" | "session" | "ws"> & { kitId: string; scanning: boolean };

export function BrandReaderPanel({ sb, session, ws, kitId, scanning }: Props) {
  const kit = useQuery(`brand_reader:${kitId}`, async () => {
    const r = await sb.from("brand_kits").select(CARD_COLS).eq("id", kitId).maybeSingle();
    return r.error ? null : ((r.data as CardKit | null) ?? null);
  });
  const k = kit.data ?? null;
  const reading = scanning || (k ? stillReading(cleanSteps(k.read_steps)) : false);

  useEffect(() => {
    if (!reading) return;
    const t = setInterval(() => kit.reload(), POLL_MS);
    return () => clearInterval(t);
  }, [reading, kit]);

  if (!k) return null;
  const readAgain = async (startOver: boolean) => {
    must(await sb.rpc("brand_read_reset", { p_kit: k.id, p_start_over: startOver }));
    await postJson(session, "/api/forms/scan", { workspaceId: ws.id, url: k.source_url, kitId: k.id });
    invalidate(`brand:${ws.id}`);
    kit.reload();
  };
  return (
    <Panel>
      <CardHead label="Brand card">
        <AiMark size={13} />
      </CardHead>
      <BrandCard sb={sb} kit={k} reading={reading} onChanged={() => kit.reload()} onReadAgain={readAgain} />
    </Panel>
  );
}
