import "server-only";
import { one, q } from "./db";
import { addDays, diffDays, todayLA } from "./dates";

export type Period = { from: string; to: string }; // [from, to)

/** Recognised rental revenue = payments received (net of refunds) for rental purposes. */
export async function financeSummary(p: Period) {
  const [rev, byVehicle, bySource, outstanding, deposits, expenses, refunds] = await Promise.all([
    one<{ cents: number }>(`SELECT coalesce(sum(amount_cents - refunded_cents),0)::int cents FROM payments WHERE status IN ('succeeded','partially_refunded','refunded') AND purpose NOT IN ('deposit_hold','deposit_charge') AND paid_at >= $1::date::timestamp AT TIME ZONE \'America/Los_Angeles\' AND paid_at < $2::date::timestamp AT TIME ZONE \'America/Los_Angeles\'`, [p.from, p.to]),
    q<{ name: string; cents: number; vehicle_id: string }>(`SELECT v.id vehicle_id, v.name, coalesce(sum(pm.amount_cents - pm.refunded_cents),0)::int cents FROM vehicles v
        LEFT JOIN bookings b ON b.vehicle_id=v.id LEFT JOIN payments pm ON pm.booking_id=b.id AND pm.status IN ('succeeded','partially_refunded','refunded') AND pm.purpose NOT IN ('deposit_hold','deposit_charge') AND pm.paid_at >= $1::date::timestamp AT TIME ZONE \'America/Los_Angeles\' AND pm.paid_at < $2::date::timestamp AT TIME ZONE \'America/Los_Angeles\'
        GROUP BY v.id ORDER BY cents DESC`, [p.from, p.to]),
    q<{ source: string; bookings: number; booked_cents: number }>(`SELECT source, count(*)::int bookings, coalesce(sum(total_cents),0)::int booked_cents FROM bookings
        WHERE status IN ('confirmed','in_progress','completed') AND start_date >= $1 AND start_date < $2 GROUP BY source ORDER BY booked_cents DESC`, [p.from, p.to]),
    q<{ id: string; ref: string; total_cents: number; paid: number; balance_due_date: string | null; start_date: string }>(`SELECT b.id, b.ref, b.total_cents, b.balance_due_date, b.start_date,
        coalesce((SELECT sum(amount_cents - refunded_cents) FROM payments WHERE booking_id=b.id AND status IN ('succeeded','partially_refunded','refunded') AND purpose IN ('reservation','balance','full','manual')),0)::int paid
        FROM bookings b WHERE b.status IN ('confirmed','in_progress') ORDER BY b.start_date`),
    q<{ id: string; ref: string; amount_cents: number; status: string; authorization_expires_at: string | null; booking_id: string }>(`SELECT p.id, b.ref, p.amount_cents, p.status, p.authorization_expires_at, p.booking_id FROM payments p JOIN bookings b ON b.id=p.booking_id
        WHERE p.purpose IN ('deposit_hold','deposit_charge') AND p.status IN ('authorized','succeeded','partially_refunded') ORDER BY p.created_at DESC`),
    one<{ cents: number }>(`SELECT coalesce(sum(amount_cents),0)::int cents FROM expenses WHERE incurred_on >= $1 AND incurred_on < $2`, [p.from, p.to]),
    one<{ cents: number }>(`SELECT coalesce(sum(amount_cents),0)::int cents FROM refunds WHERE status='succeeded' AND created_at >= $1::date::timestamp AT TIME ZONE \'America/Los_Angeles\' AND created_at < $2::date::timestamp AT TIME ZONE \'America/Los_Angeles\'`, [p.from, p.to]),
  ]);
  return {
    revenueCents: rev?.cents ?? 0, byVehicle, bySource, expensesCents: expenses?.cents ?? 0, refundsCents: refunds?.cents ?? 0,
    outstanding: outstanding.filter((o) => o.total_cents > o.paid).map((o) => ({ ...o, balance: o.total_cents - o.paid })),
    deposits,
  };
}

/** Booked nights / available nights per vehicle in the period (blocks & maintenance reduce availability). */
export async function utilization(p: Period) {
  const days = diffDays(p.from, p.to);
  const rows = await q<{ id: string; name: string; booked: number; blocked: number }>(`
    SELECT v.id, v.name,
      coalesce(sum(CASE WHEN o.kind IN ('confirmed','external') THEN upper(o.period * daterange($1::date,$2::date)) - lower(o.period * daterange($1::date,$2::date)) END),0)::int booked,
      coalesce(sum(CASE WHEN o.kind IN ('blocked','maintenance') THEN upper(o.period * daterange($1::date,$2::date)) - lower(o.period * daterange($1::date,$2::date)) END),0)::int blocked
    FROM vehicles v LEFT JOIN occupancy o ON o.vehicle_id=v.id AND o.active AND o.period && daterange($1::date,$2::date)
    WHERE v.is_active GROUP BY v.id ORDER BY v.sort_order`, [p.from, p.to]);
  return rows.map((r) => ({ ...r, available: Math.max(0, days - r.blocked), pct: days - r.blocked > 0 ? Math.round((r.booked / (days - r.blocked)) * 100) : 0 }));
}

export async function funnel(p: Period) {
  const r = await q<{ name: string; visitors: number; events: number }>(`SELECT name, count(DISTINCT visitor_hash)::int visitors, count(*)::int events FROM analytics_events WHERE created_at >= $1::date::timestamp AT TIME ZONE \'America/Los_Angeles\' AND created_at < $2::date::timestamp AT TIME ZONE \'America/Los_Angeles\' GROUP BY name`, [p.from, p.to]);
  const get = (n: string) => r.find((x) => x.name === n);
  const sources = await q<{ source: string; visitors: number }>(`SELECT coalesce(source,'direct') source, count(DISTINCT visitor_hash)::int visitors FROM analytics_events WHERE name='pageview' AND created_at >= $1::date::timestamp AT TIME ZONE \'America/Los_Angeles\' AND created_at < $2::date::timestamp AT TIME ZONE \'America/Los_Angeles\' GROUP BY 1 ORDER BY 2 DESC`, [p.from, p.to]);
  const pages = await q<{ path: string; views: number }>(`SELECT path, count(*)::int views FROM analytics_events WHERE name='pageview' AND created_at >= $1::date::timestamp AT TIME ZONE \'America/Los_Angeles\' AND created_at < $2::date::timestamp AT TIME ZONE \'America/Los_Angeles\' GROUP BY 1 ORDER BY 2 DESC LIMIT 10`, [p.from, p.to]);
  const rvViews = await q<{ name: string; views: number }>(`SELECT v.name, count(*)::int views FROM analytics_events e JOIN vehicles v ON v.id=e.vehicle_id WHERE e.name='rv_view' AND e.created_at >= $1::date::timestamp AT TIME ZONE \'America/Los_Angeles\' AND e.created_at < $2::date::timestamp AT TIME ZONE \'America/Los_Angeles\' GROUP BY 1 ORDER BY 2 DESC`, [p.from, p.to]);
  const visitors = get("pageview")?.visitors ?? 0;
  const requests = get("request_submitted")?.events ?? 0;
  const checkouts = get("checkout_started")?.events ?? 0;
  const paid = get("payment_completed")?.events ?? 0;
  const confirmed = (await one<{ n: number }>(`SELECT count(*)::int n FROM bookings WHERE source='direct' AND confirmed_at >= $1::date::timestamp AT TIME ZONE \'America/Los_Angeles\' AND confirmed_at < $2::date::timestamp AT TIME ZONE \'America/Los_Angeles\'`, [p.from, p.to]))?.n ?? 0;
  const returning = (await one<{ n: number }>(`SELECT count(DISTINCT customer_id)::int n FROM bookings b WHERE created_at >= $1::date::timestamp AT TIME ZONE \'America/Los_Angeles\' AND created_at < $2::date::timestamp AT TIME ZONE \'America/Los_Angeles\' AND EXISTS (SELECT 1 FROM bookings o WHERE o.customer_id=b.customer_id AND o.status='completed' AND o.created_at < b.created_at)`, [p.from, p.to]))?.n ?? 0;
  const quotes = get("quote_started")?.visitors ?? 0;
  const abandoned = Math.max(0, quotes - requests);
  return { visitors, quotes, organic: sources.find((s) => s.source === "organic_search")?.visitors ?? 0, sources, pages, rvViews, requests, checkouts, paid, confirmed, returning, abandoned,
    conversionPct: visitors ? Math.round((confirmed / visitors) * 1000) / 10 : 0 };
}

/** Periods are calendar days in Pacific time; timestamp columns are compared against Pacific midnight (not UTC). */
export function periodFor(kind: "7d" | "30d" | "90d" | "ytd" | "12m"): Period {
  const today = todayLA();
  const to = addDays(today, 1);
  if (kind === "ytd") return { from: `${today.slice(0, 4)}-01-01`, to };
  const n = { "7d": 7, "30d": 30, "90d": 90, "12m": 365 }[kind];
  return { from: addDays(to, -n), to };
}
