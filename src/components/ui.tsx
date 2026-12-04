import Link from "next/link";

export function JsonLd({ data }: { data: unknown }) {
  // JSON.stringify output is safe in a script tag once "<" is escaped.
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}

export function Breadcrumbs({ items }: { items: { name: string; path?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="text-sm text-muted">
      <ol className="flex flex-wrap items-center gap-1.5">
        {items.map((it, i) => (
          <li key={i} className="flex items-center gap-1.5">
            {i > 0 && <span aria-hidden="true" className="text-sand-300">/</span>}
            {it.path ? <Link href={it.path} className="hover:text-forest-800 hover:underline">{it.name}</Link> : <span aria-current="page" className="text-forest-800">{it.name}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function PageHero({ eyebrow, title, intro, children }: { eyebrow?: string; title: string; intro?: string; children?: React.ReactNode }) {
  return (
    <section className="relative overflow-hidden border-b border-sand-200 bg-gradient-to-b from-sand-100 to-sand-50">
      <div className="mx-auto max-w-7xl px-4 pb-12 pt-10 sm:px-6 lg:pb-16 lg:pt-14">
        {children}
        {eyebrow && <p className="mt-6 text-xs font-semibold uppercase tracking-[0.22em] text-sunset-600">{eyebrow}</p>}
        <h1 className="mt-3 max-w-3xl text-4xl font-semibold text-forest-900 sm:text-5xl">{title}</h1>
        {intro && <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted">{intro}</p>}
      </div>
    </section>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warn" | "success" | "error"; children: React.ReactNode }) {
  const cls = { info: "bg-forest-100 text-forest-900 border-forest-600/20", warn: "bg-amber-50 text-amber-900 border-amber-300", success: "bg-emerald-50 text-emerald-900 border-emerald-300", error: "bg-red-50 text-red-900 border-red-300" }[tone];
  return <div role={tone === "error" ? "alert" : "status"} className={`rounded-xl border px-4 py-3 text-sm ${cls}`}>{children}</div>;
}

export function PreviewBanner() {
  if (process.env.SITE_MODE === "live") return null;
  return (
    <div className="bg-forest-900 px-4 py-2 text-center text-xs font-medium text-sand-100">
      Private preview — not yet launched. Test data only; bookings and payments are not real.
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    requested: "bg-amber-100 text-amber-900", approved: "bg-sky-100 text-sky-900", confirmed: "bg-emerald-100 text-emerald-900",
    in_progress: "bg-indigo-100 text-indigo-900", completed: "bg-forest-100 text-forest-900", declined: "bg-red-100 text-red-800",
    cancelled: "bg-zinc-200 text-zinc-700", expired: "bg-zinc-200 text-zinc-700", pending: "bg-amber-100 text-amber-900",
    succeeded: "bg-emerald-100 text-emerald-900", authorized: "bg-sky-100 text-sky-900", refunded: "bg-zinc-200 text-zinc-700",
    partially_refunded: "bg-zinc-200 text-zinc-700", failed: "bg-red-100 text-red-800", signed: "bg-emerald-100 text-emerald-900",
    draft: "bg-amber-100 text-amber-900", published: "bg-emerald-100 text-emerald-900", submitted: "bg-amber-100 text-amber-900",
  };
  const label: Record<string, string> = { requested: "Awaiting approval", approved: "Approved · awaiting payment", confirmed: "Confirmed", in_progress: "On trip", completed: "Completed", declined: "Declined", cancelled: "Cancelled", expired: "Expired" };
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${map[status] ?? "bg-zinc-100 text-zinc-700"}`}>{label[status] ?? status.replace(/_/g, " ")}</span>;
}
