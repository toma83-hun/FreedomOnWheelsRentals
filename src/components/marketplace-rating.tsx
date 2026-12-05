import type { MarketplaceRatingT, MarketplaceReviewT } from "@/lib/booking";
import { prettyDate } from "@/lib/dates";

const fmt = (s: number) => s.toFixed(2).replace(/0$/, "");
const plural = (n: number) => `${n} review${n === 1 ? "" : "s"}`;
const day = (d: string) => prettyDate(d, { month: "short", day: "numeric", year: "numeric" });

/**
 * Ratings this RV earned on rental marketplaces, attributed in plain text. Deliberately no link or logo:
 * these are not reviews left on this website.
 */
export function MarketplaceRatings({ ratings, compact = false }: { ratings: MarketplaceRatingT[]; compact?: boolean }) {
  if (!ratings?.length) return null;
  if (compact) {
    return (
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-forest-900" data-testid="marketplace-rating">
        {ratings.map((r) => (
          <span key={r.source} className="flex items-center gap-1"><span aria-hidden="true" className="text-sunset-600">★</span><span className="font-semibold">{fmt(r.score)}</span> · {plural(r.count)} on {r.source}</span>
        ))}
      </p>
    );
  }
  return (
    <ul className="mt-4 grid gap-2 sm:grid-cols-2" data-testid="marketplace-rating">
      {ratings.map((r) => (
        <li key={r.source} className="flex items-start gap-3 rounded-2xl border border-line bg-white px-4 py-3">
          <span aria-hidden="true" className="text-2xl leading-none text-sunset-600">★</span>
          <p className="text-sm text-forest-900">
            <span className="font-display text-xl font-medium text-forest-950">{fmt(r.score)}</span><span className="text-muted"> out of 5</span>
            {" "}from {plural(r.count)} by guests who booked this RV on {r.source}
            <span className="block text-xs text-muted">As shown on {r.source} on {day(r.asOf)}. Left on {r.source}, not on this website.</span>
          </p>
        </li>
      ))}
    </ul>
  );
}

/** Guest reviews quoted word for word from a marketplace, each labelled with where it was written. */
export function MarketplaceReviews({ reviews }: { reviews: MarketplaceReviewT[] }) {
  if (!reviews?.length) return null;
  const sources = [...new Set(reviews.map((r) => r.source))].join(" and ");
  return (
    <section className="mt-12" aria-labelledby="rev-h" data-testid="marketplace-reviews">
      <h2 id="rev-h" className="text-2xl text-forest-950">Reviews from {sources} guests</h2>
      <p className="mt-1 text-sm text-muted">Quoted word for word from reviews guests wrote on {sources} after renting this RV. They were not written on this website.</p>
      <ul className="mt-5 grid gap-4">
        {reviews.map((r) => (
          <li key={`${r.source}-${r.author}-${r.date}`} className="rounded-2xl border border-line bg-white p-5">
            <p className="flex items-center justify-between gap-3 text-sm">
              <span className="font-semibold text-forest-950">{r.author}</span>
              <span className="text-sunset-600" aria-label={`${r.rating} out of 5 stars`}>{"★".repeat(r.rating)}<span className="text-sand-300">{"★".repeat(5 - r.rating)}</span></span>
            </p>
            <blockquote className="mt-2 whitespace-pre-line text-[0.95rem] leading-relaxed text-forest-900">{r.text}</blockquote>
            <p className="mt-3 text-xs text-muted">Review on {r.source} · {day(r.date)}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
