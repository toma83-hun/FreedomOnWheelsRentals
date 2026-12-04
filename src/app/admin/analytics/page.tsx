import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { funnel, periodFor, utilization } from "@/lib/reports";
import { AdminPage, Panel, Stat } from "../_ui";

export const metadata = { title: "Analytics" };
const P = [["7d", "7 days"], ["30d", "30 days"], ["90d", "90 days"], ["12m", "12 months"]] as const;
const SRC: Record<string, string> = { organic_search: "Search engines (organic)", direct: "Direct / typed", social: "Social media", referral: "Other websites", ai_assistant: "AI assistants (ChatGPT, Perplexity…)", email: "Email", internal: "Internal" };

function Bar({ label, value, max }: { label: string; value: number; max: number }) {
  return <li className="text-sm"><div className="flex justify-between"><span>{label}</span><span className="tabular-nums">{value}</span></div><div className="mt-1 h-2 rounded-full bg-sand-100"><div className="h-2 rounded-full bg-forest-600" style={{ width: `${max ? Math.max(2, (value / max) * 100) : 0}%` }} /></div></li>;
}

export default async function Analytics({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const key = (P.find((p) => p[0] === sp.period)?.[0] ?? "30d") as (typeof P)[number][0];
  const period = periodFor(key);
  const [f, u] = await Promise.all([funnel(period), utilization(period)]);
  const maxSrc = Math.max(0, ...f.sources.map((s) => s.visitors));
  const steps = [["Visitors", f.visitors], ["Viewed an RV", f.rvViews.reduce((s, r) => s + r.views, 0)], ["Got a price quote", f.quotes], ["Sent a request", f.requests], ["Started checkout", f.checkouts], ["Paid", f.paid]] as const;
  return (
    <AdminPage title="Analytics" subtitle="Privacy-friendly, cookieless first-party analytics. Visitors are counted per day without tracking individuals.">
      <div className="mb-4 flex gap-2 overflow-x-auto">{P.map(([k, l]) => <Link key={k} href={`/admin/analytics?period=${k}`} className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium ${k === key ? "bg-forest-800 text-white" : "bg-white ring-1 ring-sand-200"}`}>{l}</Link>)}</div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Visitors" value={String(f.visitors)} /><Stat label="From search" value={String(f.organic)} />
        <Stat label="Confirmed direct bookings" value={String(f.confirmed)} hint={`${f.conversionPct}% of visitors`} /><Stat label="Returning guests booking" value={String(f.returning)} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Panel title="Booking funnel"><ul className="space-y-3">{steps.map(([l, v]) => <Bar key={l} label={l} value={v} max={steps[0][1]} />)}</ul><p className="mt-3 text-xs text-muted">Abandoned quotes (opened a quote, no request): {f.abandoned}</p></Panel>
        <Panel title="Where visitors come from"><ul className="space-y-3">{f.sources.map((s) => <Bar key={s.source} label={SRC[s.source] ?? s.source.replace("utm:", "Campaign: ")} value={s.visitors} max={maxSrc} />)}{f.sources.length === 0 && <li className="text-sm text-muted">No visits recorded yet.</li>}</ul></Panel>
        <Panel title="Most viewed RVs"><ul className="space-y-3">{f.rvViews.map((r) => <Bar key={r.name} label={r.name} value={r.views} max={f.rvViews[0]?.views ?? 0} />)}</ul></Panel>
        <Panel title="Top pages"><ul className="space-y-1 text-sm">{f.pages.map((p) => <li key={p.path} className="flex justify-between gap-2"><span className="truncate">{p.path}</span><span className="tabular-nums">{p.views}</span></li>)}</ul></Panel>
        <Panel title="Fleet utilization"><ul className="space-y-3">{u.map((x) => <Bar key={x.id} label={`${x.name} — ${x.booked}/${x.available} nights`} value={x.pct} max={100} />)}</ul></Panel>
        <Panel title="Search performance"><p className="text-sm text-muted">Keyword rankings and impressions come from Google Search Console and Bing Webmaster Tools (free). Connect them at launch — see docs/SEO.md.</p></Panel>
      </div>
    </AdminPage>
  );
}
