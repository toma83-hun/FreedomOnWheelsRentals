import { FileInput } from "@/components/file-input";
import { notFound } from "next/navigation";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { getVehicle } from "@/lib/booking";
import { q } from "@/lib/db";
import { mediaUrl, vehiclePhotos } from "@/lib/content";
import { AdminPage, Check, Field, Panel, Submit, dollars } from "../../_ui";
import { saveVehicle, uploadPhotos, updatePhoto } from "../actions";
import { BulkPhotoUpload } from "./bulk-upload";

export const metadata = { title: "Edit RV" };

export default async function EditVehicle({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string; err?: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const v = await getVehicle(id);
  if (!v) notFound();
  const [photos, owners] = await Promise.all([vehiclePhotos([id]), q<{ id: string; name: string; owner_share_bps: number }>("SELECT id, name, owner_share_bps FROM vehicle_owners ORDER BY is_business DESC, name")]);
  const pets = v.rules?.petsAllowed === true ? "yes" : v.rules?.petsAllowed === false ? "no" : "ask";
  return (
    <AdminPage title={`${v.year ?? ""} ${v.name}`} sp={sp} actions={<>{v.is_active && <Link className="btn btn-ghost" href={`/rvs/${v.slug}`} target="_blank">View live</Link>}<Link className="btn btn-ghost" href={`/admin/calendar?vehicle=${v.id}`}>Calendar</Link></>}>
      <form action={saveVehicle} className="space-y-6">
        <input type="hidden" name="id" value={v.id} />
        <Panel title="Visibility">
          <Check name="is_active" label="Show on website & accept booking requests" defaultChecked={v.is_active} />
          <Check name="data_verified" label="I've verified the specs and description are accurate" defaultChecked={v.data_verified} hint="Removes the 'details being verified' notice." />
        </Panel>
        <Panel title="Basics">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Display name" name="name" defaultValue={v.name} required /><Field label="URL slug" name="slug" defaultValue={v.slug} hint="Changing this changes the page address" />
            <Field label="Year" name="year" type="number" defaultValue={v.year} /><Field label="Class" name="vehicle_class" defaultValue={v.vehicle_class} placeholder="Class A motorhome" />
            <Field label="Make" name="make" defaultValue={v.make} /><Field label="Model" name="model" defaultValue={v.model} />
            <Field label="Length (ft)" name="length_ft" type="number" step="0.1" defaultValue={v.length_ft} /><Field label="Sleeps" name="sleeps" type="number" defaultValue={v.sleeps} />
            <Field label="Seatbelts" name="seatbelts" type="number" defaultValue={v.seatbelts} /><Field label="Sort order" name="sort_order" type="number" defaultValue={v.sort_order} />
            <div className="sm:col-span-2"><Field label="Tagline" name="tagline" defaultValue={v.tagline} /></div>
            <div className="sm:col-span-2"><Field label="Description (Markdown: ## heading, - list, **bold**)" name="description" textarea rows={10} defaultValue={v.description} /></div>
            <Field label="Specifications (one per line, Label: value)" name="specs" textarea rows={10} defaultValue={Object.entries(v.specs).map(([k, x]) => `${k}: ${x}`).join("\n")} />
            <Field label="Amenities (one per line)" name="amenities" textarea rows={10} defaultValue={v.amenities.join("\n")} />
            <Field label="Included equipment (one per line)" name="equipment" textarea rows={5} defaultValue={v.included_equipment.join("\n")} />
            <div><label className="label" htmlFor="pets">Pets</label><select className="input" id="pets" name="pets" defaultValue={pets}><option value="ask">On request</option><option value="yes">Allowed</option><option value="no">Not allowed</option></select></div>
            <Field label="Pickup time for this RV" name="pickup_time" defaultValue={(v.rules?.pickupTime as string) ?? ""} placeholder="e.g. 10:00 am" hint="Blank = the general time in Settings" />
            <Field label="Return time for this RV" name="return_time" defaultValue={(v.rules?.returnTime as string) ?? ""} placeholder="e.g. 10:00 am" />
          </div>
        </Panel>
        <Panel title="Rates & rules">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Nightly rate ($)" name="base_nightly" type="number" step="0.01" defaultValue={dollars(v.base_nightly_cents)} />
            <Field label="Fri/Sat nightly ($)" name="weekend_nightly" type="number" step="0.01" defaultValue={dollars(v.weekend_nightly_cents)} hint="Blank = same as nightly" />
            <Field label="Security deposit ($)" name="deposit" type="number" step="0.01" defaultValue={dollars(v.security_deposit_cents)} />
            <Field label="Minimum nights" name="min_nights" type="number" defaultValue={v.min_nights} /><Field label="Maximum nights" name="max_nights" type="number" defaultValue={v.max_nights} />
            <Field label="Prep days between rentals" name="turnaround_days" type="number" defaultValue={v.turnaround_days} hint="Blocks days after each return" />
            <div><Field label="Miles included per night" name="included_miles" type="number" defaultValue={v.included_miles_per_night} /><Check name="unlimited_miles" label="Unlimited miles" defaultChecked={v.included_miles_per_night == null} /></div>
            <Field label="Extra mile rate ($)" name="extra_mile" type="number" step="0.01" defaultValue={dollars(v.extra_mile_cents)} />
            <div><Field label="Generator hours per night" name="generator_hours" type="number" defaultValue={v.generator_hours_per_night} /><Check name="unlimited_generator" label="Unlimited generator" defaultChecked={v.generator_hours_per_night == null} /></div>
            <Field label="Extra generator hour ($)" name="extra_generator" type="number" step="0.01" defaultValue={dollars(v.extra_generator_hour_cents)} />
            <div><label className="label" htmlFor="owner_id">Vehicle owner</label><select className="input" id="owner_id" name="owner_id" defaultValue={v.owner_id ?? ""}>{owners.map((o) => <option key={o.id} value={o.id}>{o.name} ({o.owner_share_bps / 100}% owner share)</option>)}</select></div>
          </div>
          <p className="mt-3 text-xs text-muted">Seasonal, weekend, holiday and event rates, fees and extras are managed under <Link className="underline" href="/admin/pricing">Pricing</Link>.</p>
        </Panel>
        <Panel title="Marketplace ratings & reviews">
          <p className="mb-3 text-sm text-muted">Shown as plain text, e.g. &ldquo;4.95 out of 5 from 20 reviews by guests who booked this RV on Outdoorsy&rdquo;. No link or logo. Copy the numbers exactly as the marketplace shows them; clear a score to hide that row.</p>
          {[0, 1, 2].map((i) => { const r = v.marketplace_ratings[i]; return (
            <div key={i} className="mb-3 grid gap-4 sm:grid-cols-4">
              <Field label="Marketplace" name={`rating_source_${i}`} defaultValue={r?.source} />
              <Field label="Average score (0–5)" name={`rating_score_${i}`} type="number" step="0.01" defaultValue={r?.score} />
              <Field label="Number of reviews" name={`rating_count_${i}`} type="number" defaultValue={r?.count} />
              <Field label="As of" name={`rating_as_of_${i}`} type="date" defaultValue={r?.asOf} />
            </div>); })}
          {v.marketplace_reviews.length > 0 && (
            <fieldset className="mt-4">
              <legend className="text-sm font-semibold text-forest-950">Quoted reviews ({v.marketplace_reviews.length})</legend>
              <p className="text-xs text-muted">Shown word for word with their source and date. Tick a review to remove it from the website.</p>
              <ul className="mt-2 space-y-2">{v.marketplace_reviews.map((r, i) => (
                <li key={i} className="rounded-xl border border-sand-200 p-3 text-sm">
                  <label className="flex items-start gap-2"><input type="checkbox" name={`review_remove_${i}`} className="mt-1" />
                    <span><span className="font-semibold">{r.author}</span> · {r.source} · {r.date} · {r.rating}★<span className="block text-muted">{r.text.slice(0, 160)}{r.text.length > 160 ? "…" : ""}</span></span></label>
                </li>))}</ul>
            </fieldset>
          )}
        </Panel>
        <Panel title="Search engines">
          <div className="grid gap-4"><Field label="SEO title" name="seo_title" defaultValue={v.seo_title} hint="~50–60 characters" /><Field label="Meta description" name="seo_description" textarea rows={2} defaultValue={v.seo_description} hint="~150–160 characters" /></div>
        </Panel>
        <div className="sticky bottom-16 z-10 lg:bottom-4"><Submit tone="primary">Save changes</Submit></div>
      </form>

      <Panel title={`Photos (${photos.length})`} className="mt-8">
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">{photos.map((p, i) => (
          <li key={p.id} className="overflow-hidden rounded-xl border border-sand-200">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={mediaUrl(p.storage_key)} alt={p.alt} className="aspect-[4/3] w-full object-cover" loading="lazy" />
            <form action={updatePhoto} className="space-y-1 p-2"><input type="hidden" name="id" value={v.id} /><input type="hidden" name="photoId" value={p.id} />
              <input className="input !py-1 text-xs" name="alt" defaultValue={p.alt} aria-label="Alt text" />
              <div className="flex flex-wrap gap-1"><select className="input !w-auto !py-1 text-xs" name="category" defaultValue={p.category} aria-label="Category"><option>exterior</option><option>interior</option><option>amenity</option><option>other</option></select>
                <button className="rounded-lg bg-sand-100 px-2 text-xs" name="op" value="save">Save</button>{i > 0 && <button className="rounded-lg bg-sand-100 px-2 text-xs" name="op" value="up" aria-label="Move earlier">←</button>}{i < photos.length - 1 && <button className="rounded-lg bg-sand-100 px-2 text-xs" name="op" value="down" aria-label="Move later">→</button>}{i > 0 ? <button className="rounded-lg bg-sand-100 px-2 text-xs" name="op" value="first">Make cover</button> : <span className="rounded-lg bg-forest-100 px-2 text-xs leading-6 text-forest-900">Cover</span>}<button className="rounded-lg px-2 text-xs text-red-700" name="op" value="delete">Delete</button></div>
            </form>
          </li>))}</ul>
        <div className="mt-5"><BulkPhotoUpload vehicleId={v.id} /></div>
        <details className="mt-3"><summary className="cursor-pointer text-sm font-medium text-forest-800">Upload a few photos with a description</summary>
        <form action={uploadPhotos} className="mt-3 space-y-3 rounded-xl bg-sand-100 p-4">
          <input type="hidden" name="id" value={v.id} />
          <FileInput name="photos" multiple accept="image/jpeg,image/png,image/webp,image/heic" className="input" required aria-label="Photos" />
          <div className="grid gap-3 sm:grid-cols-[1fr_160px]"><input className="input" name="alt" placeholder="Describe the photo, e.g. 'King bed in rear bedroom of the Fortis 33HB'" required aria-label="Alt text" />
            <select className="input" name="category" aria-label="Category"><option value="exterior">Exterior</option><option value="interior">Interior</option><option value="amenity">Amenity</option><option value="other">Other</option></select></div>
          <Check name="authorized" label="I own these photos or have permission to use them" />
          <Submit>Upload photos</Submit>
          <p className="text-xs text-muted">Up to 11 MB per upload (usually 2–3 phone photos). Photos are resized, converted to WebP and stripped of location metadata automatically.</p>
        </form></details>
        <p className="mt-3 text-xs text-muted">Every photo is optimized for phones and desktops automatically; a full-resolution copy without location data is kept privately. Use ← → to reorder and “Make cover” for the main photo (homepage and listing).</p>
      </Panel>
    </AdminPage>
  );
}
