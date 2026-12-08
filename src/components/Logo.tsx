/** The CueDesk mark: a cue ball lining up a rack of reds on green baize. */
export function LogoMark({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="#0b7a55" />
      <rect x="7" y="7" width="50" height="50" rx="9" fill="none" stroke="#5fd3a6" strokeOpacity=".35" strokeWidth="2" />
      <circle cx="23" cy="40" r="9" fill="#f8faf9" />
      <circle cx="40" cy="22" r="5.2" fill="#e03a3a" />
      <circle cx="46.5" cy="29" r="5.2" fill="#e03a3a" />
      <circle cx="33.5" cy="29" r="5.2" fill="#e03a3a" />
    </svg>
  );
}

export const PRODUCT_NAME = "CueDesk";
