/** Penumbra dual-tone open book-page butterfly brand mark, inheriting theme & AI colors. */
export function PenumbraMark({ className }: { readonly className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M15.4 9.5C12.2 5.4 6.2 4.2 4.5 7.4c-1.1 2.1.4 6.2 1.8 9.2 1.1 2.4-.5 5.4 1.6 6.8 2.2 1.5 5.5-.6 7.5 1.8V9.5Z"
        fill="var(--color-ai)"
        fillOpacity="0.88"
      />
      <path
        d="M16.6 9.5C19.8 5.4 25.8 4.2 27.5 7.4c1.1 2.1-.4 6.2-1.8 9.2-1.1 2.4.5 5.4-1.6 6.8-2.2 1.5-5.5-.6-7.5 1.8V9.5Z"
        fill="var(--color-primary)"
        fillOpacity="0.84"
      />
      <path
        d="M25.6 5.9c1.2.4 2 1.2 2.2 2.4-1.4-.3-2.3-1.1-2.2-2.4Z"
        fill="var(--color-background)"
        fillOpacity="0.86"
      />
      <path
        d="M16 7.6c.7 2.8.7 13.8 0 18.2-.7-4.4-.7-15.4 0-18.2Z"
        fill="var(--color-background)"
        fillOpacity="0.92"
      />
    </svg>
  );
}
