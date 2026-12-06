import Link from "next/link";
import Image from "next/image";
import { RvPlaceholder } from "./brand";
import { AmenityIcon, Icon } from "./amenity-icon";
import { MarketplaceRatings } from "./marketplace-rating";
import { AiBadge } from "./ai-badge";
import { usd } from "@/lib/money";
import { prettyDate } from "@/lib/dates";
import type { Vehicle } from "@/lib/booking";
import type { AllInPrice } from "@/lib/pricing";
import { mediaUrl, type Photo } from "@/lib/content";

/** Listing card: photo (or brand illustration until the owner's photos are uploaded), key facts, amenities, live availability. */
export function VehicleCard({ v, photo, priority = false, showPrice = false, allIn, available, wide = false }: { v: Vehicle; photo?: Photo; priority?: boolean; showPrice?: boolean; allIn?: AllInPrice | null; available?: string | null; wide?: boolean }) {
  const highlights = (v.amenities ?? []).slice(0, wide ? 6 : 4);
  return (
    <article className={`card group relative overflow-hidden transition duration-300 hover:shadow-[var(--shadow-lift)] ${wide ? "md:grid md:grid-cols-[1.15fr_1fr]" : ""}`}>
      <Link href={`/rvs/${v.slug}`} className="relative block aspect-[4/3] overflow-hidden md:aspect-auto md:min-h-[22rem]" tabIndex={-1} aria-hidden="true">
        {photo ? (
          <Image src={mediaUrl(photo.storage_key)} alt="" fill sizes={wide ? "(min-width:768px) 55vw, 100vw" : "(min-width:1024px) 40vw, 100vw"} className="object-cover transition duration-700 group-hover:scale-[1.03]" priority={priority} />
        ) : (
          <RvPlaceholder className="h-full w-full" />
        )}
        {photo?.ai && <AiBadge className="bottom-3 left-3" />}
        {v.vehicle_class && <span className="absolute left-3 top-3 rounded-full bg-white/95 px-3 py-1 text-xs font-semibold text-forest-900 shadow-sm">{v.vehicle_class}</span>}
      </Link>
      <div className="flex flex-col p-5 sm:p-7">
        {available !== undefined && (
          <p className={`flex items-center gap-2 text-xs font-semibold ${available ? "text-emerald-700" : "text-muted"}`} data-testid="next-available">
            <span className={`h-2 w-2 rounded-full ${available ? "bg-emerald-500" : "bg-zinc-400"}`} />
            {available ? `Available from ${prettyDate(available, { month: "short", day: "numeric" })}` : "Ask us about dates"}
          </p>
        )}
        <h3 className="mt-2 text-2xl text-forest-950 sm:text-[1.7rem]"><Link href={`/rvs/${v.slug}`} className="after:absolute after:inset-0 focus-visible:outline-none">{v.year} {v.name}</Link></h3>
        {v.tagline && <p className="mt-1.5 text-[0.95rem] leading-snug text-muted">{v.tagline}</p>}
        {v.marketplace_ratings?.length > 0 && <div className="mt-3"><MarketplaceRatings ratings={v.marketplace_ratings} compact /></div>}
        <dl className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-forest-800">
          {v.sleeps && <div className="flex items-center gap-1.5"><Icon name="people" className="h-4 w-4 text-muted" /><dt className="sr-only">Sleeps</dt><dd>Sleeps {v.sleeps}</dd></div>}
          {v.length_ft && <div className="flex items-center gap-1.5"><Icon name="ruler" className="h-4 w-4 text-muted" /><dt className="sr-only">Length</dt><dd>{Number(v.length_ft)} ft</dd></div>}
          {v.min_nights > 1 && <div className="flex items-center gap-1.5"><Icon name="moon" className="h-4 w-4 text-muted" /><dt className="sr-only">Minimum stay</dt><dd>{v.min_nights}+ nights</dd></div>}
        </dl>
        {highlights.length > 0 && (
          <ul className="mt-5 grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-line pt-5 text-sm text-forest-900">
            {highlights.map((a) => <li key={a} className="flex items-center gap-2"><AmenityIcon text={a} className="h-4 w-4 shrink-0 text-sunset-600" /><span className="truncate">{a}</span></li>)}
          </ul>
        )}
        <div className="relative mt-6 flex items-end justify-between gap-4 pt-1 md:mt-auto">
          {showPrice && allIn ? (
            <p data-testid="all-in-price"><span className="text-sm text-muted">From </span><span className="font-display text-2xl font-medium text-forest-950">{usd(allIn.totalCents)}</span><span className="block text-xs text-muted">{allIn.nights} night{allIn.nights > 1 ? "s" : ""}, all required fees included</span></p>
          ) : <span className="text-sm text-muted">Itemized quote for your dates</span>}
          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-forest-900 px-4 py-2 text-sm font-semibold text-white transition group-hover:bg-forest-800">View & book <span aria-hidden="true" className="transition group-hover:translate-x-0.5">→</span></span>
        </div>
      </div>
    </article>
  );
}
