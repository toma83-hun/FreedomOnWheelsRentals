import Link from "next/link";
import Image from "next/image";
import { RvPlaceholder } from "./brand";
import { usd } from "@/lib/money";
import type { Vehicle } from "@/lib/booking";
import { mediaUrl, type Photo } from "@/lib/content";

export function VehicleCard({ v, photo, priority = false, showPrice = false }: { v: Vehicle; photo?: Photo; priority?: boolean; showPrice?: boolean }) {
  const highlights = (v.amenities ?? []).slice(0, 4);
  return (
    <article className="card group overflow-hidden transition hover:-translate-y-0.5 hover:shadow-xl">
      <Link href={`/rvs/${v.slug}`} className="block focus-visible:outline-none" aria-label={`${v.year ?? ""} ${v.name}`}>
        <div className="relative aspect-[16/10] overflow-hidden">
          {photo ? (
            <Image src={mediaUrl(photo.storage_key)} alt={photo.alt} fill sizes="(min-width:1024px) 40vw, 100vw" className="object-cover transition duration-700 group-hover:scale-105" priority={priority} unoptimized />
          ) : (
            <RvPlaceholder className="h-full w-full" label="" />
          )}
          {v.vehicle_class && <span className="absolute left-3 top-3 rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-forest-900">{v.vehicle_class}</span>}
        </div>
        <div className="p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="text-2xl font-semibold text-forest-900">{v.year} {v.name}</h3>
              {v.tagline && <p className="mt-1 text-sm text-muted">{v.tagline}</p>}
            </div>
            {showPrice && v.base_nightly_cents > 0 && (
              <p className="shrink-0 text-right">
                <span className="block text-xs text-muted">from</span>
                <span className="font-display text-2xl font-semibold text-forest-900">{usd(v.base_nightly_cents)}</span>
                <span className="text-xs text-muted">/night</span>
              </p>
            )}
          </div>
          <dl className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-forest-800">
            {v.sleeps && <div><dt className="sr-only">Sleeps</dt><dd>Sleeps {v.sleeps}</dd></div>}
            {v.length_ft && <div><dt className="sr-only">Length</dt><dd>~{Number(v.length_ft)} ft</dd></div>}
            {v.min_nights > 1 && <div><dt className="sr-only">Minimum</dt><dd>{v.min_nights}-night minimum</dd></div>}
          </dl>
          {highlights.length > 0 && (
            <ul className="mt-4 flex flex-wrap gap-2">
              {highlights.map((a) => <li key={a} className="rounded-full bg-sand-100 px-3 py-1 text-xs font-medium text-forest-800">{a}</li>)}
            </ul>
          )}
          <span className="mt-6 inline-flex items-center gap-1 text-sm font-semibold text-sunset-700">Check availability <span aria-hidden="true" className="transition group-hover:translate-x-1">→</span></span>
        </div>
      </Link>
    </article>
  );
}
