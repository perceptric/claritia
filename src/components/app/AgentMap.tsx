import { Mark } from "../Logo";

// The sign-in panel's drawing: your AI asks, Claritia runs the job, and each marketing tool gets its piece in turn.
// Positions are in a 600x600 stage; the chips sit on top of the SVG at the same spots (in %).

type Node = { x: number; y: number; logos: string[]; label: string; path: string };

const NODES: Node[] = [
  { x: 300, y: 62, logos: ["claude", "openai", "gemini", "cursor"], label: "Your AI", path: "M300 82V250" },
  { x: 118, y: 150, logos: ["linkedin", "instagram"], label: "Posts scheduled", path: "M118 170V270Q118 292 140 292H200" },
  { x: 482, y: 150, logos: ["gmail"], label: "Emails sent", path: "M482 170V270Q482 292 460 292H400" },
  { x: 140, y: 470, logos: ["hubspot"], label: "Leads in HubSpot", path: "M140 450V340Q140 318 162 318H200" },
  { x: 460, y: 470, logos: ["slack"], label: "Team notified", path: "M460 450V340Q460 318 438 318H400" },
  { x: 300, y: 548, logos: ["googlesheets"], label: "Report in Sheets", path: "M300 528V350" },
];

const CYCLE = 9; // seconds for one full round
const SLOT = CYCLE / NODES.length;

export function AgentMap({ className = "" }: { className?: string }) {
  return (
    <div className={`agentmap relative aspect-square w-full ${className}`}>
      <svg viewBox="0 0 600 600" className="absolute inset-0 h-full w-full" aria-hidden="true">
        <g fill="none" strokeWidth="1" strokeLinecap="round" vectorEffect="non-scaling-stroke">
          {NODES.map((n) => (
            <path key={n.label} d={n.path} className="am-wire" />
          ))}
        </g>
        {NODES.map((n, k) => {
          const s = (k * SLOT) / CYCLE;
          const e = s + (SLOT * 0.55) / CYCLE;
          // The first node (your AI) sends toward Claritia; the rest go out from Claritia to the tool.
          const pts = k === 0 ? "0;0;1;1" : "1;1;0;0";
          return (
            <circle key={n.label} r="3.5" className="am-dot" opacity="0">
              <animateMotion dur={`${CYCLE}s`} repeatCount="indefinite" calcMode="spline" keySplines="0 0 1 1;0.45 0 0.25 1;0 0 1 1" keyTimes={`0;${s.toFixed(3)};${e.toFixed(3)};1`} keyPoints={pts} path={n.path} />
              <animate attributeName="opacity" dur={`${CYCLE}s`} repeatCount="indefinite" calcMode="discrete" keyTimes={`0;${s.toFixed(3)};${e.toFixed(3)}`} values="0;1;0" />
            </circle>
          );
        })}
      </svg>

      <div className="am-core absolute left-1/3 top-[41.667%] flex h-[16.667%] w-1/3 flex-col items-center justify-center gap-2 rounded-xl">
        <Mark size={36} />
        <span className="font-logo [font-feature-settings:'cv11','ss01'] text-[16px] font-semibold tracking-[-0.03em] text-ink">Claritia</span>
      </div>

      {NODES.map((n, k) => (
        <div
          key={n.label}
          className="am-chip absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-md px-2.5 py-1.5 whitespace-nowrap"
          style={{ left: `${n.x / 6}%`, top: `${n.y / 6}%`, animationDelay: `${k * SLOT + SLOT * 0.45}s`, animationDuration: `${CYCLE}s` }}
        >
          <span className="flex items-center gap-1">
            {n.logos.map((l) => (
              <span key={l} className="grid size-[22px] place-items-center rounded-[5px] bg-white">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/logos/${l}.svg`} alt="" width={14} height={14} className="size-[14px] object-contain" />
              </span>
            ))}
          </span>
          <span className="text-[13px] font-medium">{n.label}</span>
        </div>
      ))}
    </div>
  );
}
