/** A small crescent-and-dot mark for Luna Match. Decorative. */
export function MoonMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <circle cx="16" cy="16" r="15" fill="var(--color-teal-800)" />
      <path d="M19.5 7.5a9 9 0 1 0 5 15.6A10 10 0 0 1 19.5 7.5Z" fill="var(--color-cream)" />
      <circle cx="22.5" cy="11" r="2.2" fill="var(--color-amber-400)" />
    </svg>
  );
}
