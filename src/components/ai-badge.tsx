/** Visible label on AI-generated pictures, so they are never mistaken for photographs of the actual RV. */
export function AiBadge({ className = "left-2 top-2" }: { className?: string }) {
  return <span className={`pointer-events-none absolute z-10 rounded-full bg-black/70 px-2.5 py-1 text-[11px] font-semibold text-white ${className}`} data-testid="ai-badge">AI-generated image</span>;
}
