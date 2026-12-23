/** A template's card: its picture, its name, one line, and what it's for at the foot. */
export function TemplateTile({ name, line, foot, end, picture, small = false, label = `Preview ${name}`, onOpen }: { name: string; line?: string; foot?: string; /** Beside the foot: how many pages. */ end?: React.ReactNode; picture: React.ReactNode; small?: boolean; label?: string; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} aria-label={label} className="press flex min-w-0 flex-col overflow-hidden rounded-[10px] bg-card text-left shadow-rest transition-shadow duration-[120ms] hover:shadow-input-hover focus-visible:shadow-focus">
      {picture}
      <span className={`flex flex-1 flex-col gap-1 ${small ? "p-2.5" : "p-3.5"}`}>
        <span className={`font-semibold text-ink ${small ? "text-[13px]" : "text-[14px]"}`}>{name}</span>
        {line ? <span className="text-[13px] text-muted">{line}</span> : null}
        {foot || end ? (
          <span className="mt-auto flex items-baseline justify-between gap-2 pt-1.5 text-[12px] text-muted">
            <span className="min-w-0">{foot}</span>
            <span className="shrink-0 tabular-nums">{end}</span>
          </span>
        ) : null}
      </span>
    </button>
  );
}
