interface BrandMarkProps {
  size?: 'sm' | 'md' | 'lg';
}

export function BrandMark({ size = 'md' }: BrandMarkProps) {
  const dims =
    size === 'sm' ? 'h-8 w-8 rounded-lg' : size === 'lg' ? 'h-12 w-12 rounded-xl' : 'h-10 w-10 rounded-xl';

  return (
    <div
      className={`${dims} shrink-0 flex items-center justify-center border border-[var(--accent-emerald)]/30 bg-[var(--accent-emerald-soft)]`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 42 42" fill="none" className="h-full w-full">
        <text
          x="8"
          y="27"
          fontFamily="Plus Jakarta Sans, sans-serif"
          fontSize="16"
          fontWeight="800"
          fill="var(--accent-emerald)"
        >
          J
        </text>
        <circle cx="21" cy="25" r="2.2" fill="var(--accent-amber)" />
        <text
          x="24.5"
          y="27"
          fontFamily="Plus Jakarta Sans, sans-serif"
          fontSize="16"
          fontWeight="800"
          fill="var(--text-primary)"
        >
          V
        </text>
      </svg>
    </div>
  );
}
