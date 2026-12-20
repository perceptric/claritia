/** The Claritia mark: a check inside a viewfinder, in a rounded square. */
export function Logo({ compact = false, size = 26 }: { compact?: boolean; size?: number }) {
  return (
    <span className="inline-flex items-center" style={{ gap: size * 0.3 }}>
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
        <rect width="32" height="32" rx="8" fill="var(--color-brand)" />
        <path d="M7 12V7h5M20 7h5v5M25 20v5h-5M12 25H7v-5" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M11.5 16.5l3 3 6-7" fill="none" stroke="white" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {compact ? null : (
        <span className="font-medium tracking-[-0.02em]" style={{ fontSize: size * 0.65 }}>
          Claritia
        </span>
      )}
    </span>
  );
}
