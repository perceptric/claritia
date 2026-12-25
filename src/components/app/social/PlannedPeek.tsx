"use client";

// A planned piece's card on a calendar: a campaign's post nobody has written yet on Social's, and its emails and forms
// on the campaign's. Tia writes it from here; Move sets a new day and time, for a keyboard or a phone.

import { useState } from "react";
import { pieceKind, pieceName, pieceTarget, planned } from "@/lib/campaigns/pieces";
import type { Planned } from "@/lib/social/shape";
import { Clock } from "../../Icons";
import { AiMark, AiTag } from "../Ai";
import { PieceMark, PieceTag } from "../campaigns/pieceParts";
import { Popover } from "../FilterBar";
import { Button, type ViewProps } from "../ui";
import { MoveForm } from "./MoveForm";
import { clock, dayName } from "./parts";

const WIDTH = 340;

export function PlannedPeek({ piece, anchor, busy, write, move, navigate, campaign = true, onClose }: { piece: Planned; anchor: HTMLElement; /** Tia is working. */ busy: boolean; write: () => void; move: (at: string) => Promise<boolean>; navigate: ViewProps["navigate"]; /** Name the campaign and link to it; off on the campaign's own page. */ campaign?: boolean; onClose: () => void }) {
  const [moving, setMoving] = useState(false);
  const target = piece.status === "idea" && !piece.ref ? null : pieceTarget(piece);
  return (
    <Popover anchor={anchor} onClose={onClose} width={WIDTH}>
      <div role="group" aria-label="Piece" className="flex min-w-0 flex-col">
        <div className="flex min-w-0 flex-col gap-2.5 p-3.5">
          <div className="flex min-w-0 flex-wrap items-center gap-2 text-[14px]">
            <span className="font-semibold text-ink tabular-nums">{piece.goes_out ? `${dayName(new Date(piece.goes_out))}, ${clock(piece.goes_out)}` : "No date"}</span>
            <span className="flex-1" />
            <PieceMark piece={piece} size={18} />
          </div>
          <p className="text-[14px] leading-[21px] break-words text-body">{pieceName(piece)}</p>
          <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-[13px] text-muted">
            <PieceTag status={piece.status} />
            {pieceKind(piece)}
            {piece.made_by === "tia" ? <AiTag /> : null}
          </div>
        </div>
        <div className="border-t border-line p-3">
          {moving ? (
            <MoveForm at={piece.goes_out} move={move} onDone={onClose} onCancel={() => setMoving(false)} />
          ) : (
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              {piece.status === "idea" ? (
                <Button size="sm" disabled={busy} onClick={write}>
                  <AiMark size={13} />
                  Write with Tia
                </Button>
              ) : null}
              {target ? (
                <Button size="sm" variant="ghost" onClick={() => navigate(target.route, target.id)}>
                  Open
                </Button>
              ) : null}
              {planned(piece) ? (
                <Button size="sm" variant="ghost" icon={<Clock size={13} />} onClick={() => setMoving(true)}>
                  Move
                </Button>
              ) : null}
              {campaign ? (
                <Button size="sm" variant="ghost" onClick={() => navigate("campaigns", piece.plan_id)}>
                  Open campaign
                </Button>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </Popover>
  );
}
