import type { Vehicle } from "@/lib/booking";
import { prettyDate } from "@/lib/dates";

/**
 * A rating this RV earned on a rental marketplace, attributed in plain text. Deliberately no link, logo or review text:
 * these are not reviews left on this website.
 */
export function MarketplaceRating({ r, compact = false }: { r: Vehicle["marketplace_rating"]; compact?: boolean }) {
  if (!r) return null;
  const score = r.score.toFixed(2).replace(/0$/, "");
  const reviews = `${r.count} review${r.count === 1 ? "" : "s"}`;
  if (compact) {
    return (
      <p className="flex items-center gap-1.5 text-sm text-forest-900" data-testid="marketplace-rating">
        <span aria-hidden="true" className="text-sunset-600">★</span>
        <span><span className="font-semibold">{score}</span> · {reviews} on {r.source}</span>
      </p>
    );
  }
  return (
    <div className="mt-4 flex items-start gap-3 rounded-2xl border border-line bg-white px-4 py-3" data-testid="marketplace-rating">
      <span aria-hidden="true" className="text-2xl leading-none text-sunset-600">★</span>
      <p className="text-sm text-forest-900">
        <span className="font-display text-xl font-medium text-forest-950">{score}</span><span className="text-muted"> out of 5</span>
        {" "}from {reviews} by guests who booked this RV on {r.source}
        <span className="block text-xs text-muted">Rating as shown on {r.source} on {prettyDate(r.asOf, { month: "short", day: "numeric", year: "numeric" })}. Reviews were left on {r.source}, not on this website.</span>
      </p>
    </div>
  );
}
