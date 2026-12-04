import "server-only";
import { q } from "./db";
import { expireStaleBookings } from "./booking";
import { notifyCustomer, notifyOwner } from "./notify";
import { addDays, dayOfWeek, prettyDate, todayLA } from "./dates";
import { financeSummary, funnel, periodFor, utilization } from "./reports";
import { usd } from "./money";

export async function runExpire() {
  const expired = await expireStaleBookings();
  for (const b of expired) {
    await notifyCustomer(b.customer_id, { subject: `Your hold on ${b.ref} has expired`, body: b.status === "approved" ? "The payment window passed, so the dates were released. If you'd still like to go, please send a new request." : "We weren't able to respond in time and the dates were released. Sorry about that — please contact us or send a new request.", url: `/account/bookings/${b.id}`, bookingId: b.id, dedupeKey: `expired:${b.id}` });
    await notifyOwner({ subject: `Hold expired — ${b.ref}`, body: `Booking ${b.ref} expired (${b.status === "approved" ? "unpaid after approval" : "request not answered"}). Dates released.`, url: `/admin/bookings/${b.id}`, bookingId: b.id, dedupeKey: `expired-owner:${b.id}` });
  }
  return { expired: expired.length };
}

export async function runReminders() {
  const today = todayLA();
  const soon = addDays(today, 2);
  let sent = 0;
  const pickups = await q<{ id: string; ref: string; customer_id: string | null; start_date: string; vname: string }>(
    "SELECT b.id, b.ref, b.customer_id, b.start_date, v.name vname FROM bookings b JOIN vehicles v ON v.id=b.vehicle_id WHERE b.status='confirmed' AND b.start_date BETWEEN $1 AND $2", [today, soon]);
  for (const b of pickups) {
    await notifyOwner({ subject: `Upcoming pickup ${prettyDate(b.start_date)} — ${b.ref}`, body: `${b.vname} goes out ${prettyDate(b.start_date)}. Check agreement, documents, balance and deposit.`, url: `/admin/bookings/${b.id}`, bookingId: b.id, dedupeKey: `pickup-owner:${b.id}` });
    await notifyCustomer(b.customer_id, { subject: `Your trip is almost here — ${b.ref}`, body: `Pickup is ${prettyDate(b.start_date)}. Please make sure your agreement is signed, documents uploaded and balance paid.`, url: `/account/bookings/${b.id}`, bookingId: b.id, dedupeKey: `pickup-customer:${b.id}` });
    sent++;
  }
  const returns = await q<{ id: string; ref: string; end_date: string; vname: string }>(
    "SELECT b.id, b.ref, b.end_date, v.name vname FROM bookings b JOIN vehicles v ON v.id=b.vehicle_id WHERE b.status IN ('confirmed','in_progress') AND b.end_date BETWEEN $1 AND $2", [today, soon]);
  for (const b of returns) { await notifyOwner({ subject: `Upcoming return ${prettyDate(b.end_date)} — ${b.ref}`, body: `${b.vname} returns ${prettyDate(b.end_date)}.`, url: `/admin/bookings/${b.id}`, bookingId: b.id, dedupeKey: `return-owner:${b.id}` }); sent++; }
  const { outstanding } = await financeSummary(periodFor("30d"));
  for (const o of outstanding) {
    if (!o.balance_due_date) continue;
    if (o.balance_due_date <= addDays(today, 3) && o.balance_due_date >= today) {
      const b = (await q<{ customer_id: string | null }>("SELECT customer_id FROM bookings WHERE id=$1", [o.id]))[0];
      await notifyCustomer(b?.customer_id ?? null, { subject: `Balance due ${prettyDate(o.balance_due_date)} — ${o.ref}`, body: `Your remaining balance of ${usd(o.balance, { cents: true })} is due ${prettyDate(o.balance_due_date)}.`, url: `/account/bookings/${o.id}`, bookingId: o.id, dedupeKey: `balance-due:${o.id}` });
      sent++;
    } else if (o.balance_due_date < today) {
      await notifyOwner({ subject: `Overdue balance — ${o.ref}`, body: `${usd(o.balance, { cents: true })} was due ${prettyDate(o.balance_due_date)}. Pickup ${prettyDate(o.start_date)}.`, url: `/admin/bookings/${o.id}`, bookingId: o.id, dedupeKey: `balance-overdue:${o.id}:${today}` });
      sent++;
    }
  }
  return { sent };
}

export async function runWeeklyReport() {
  const p = periodFor("7d");
  const [f, u, fn] = await Promise.all([financeSummary(p), utilization(p), funnel(p)]);
  const body = [
    `Week of ${prettyDate(p.from)} – ${prettyDate(addDays(p.to, -1))}`,
    ``,
    `Revenue received: ${usd(f.revenueCents)}  ·  Refunds: ${usd(f.refundsCents)}  ·  Expenses: ${usd(f.expensesCents)}`,
    `Website visitors: ${fn.visitors} (organic search: ${fn.organic})`,
    `Booking requests: ${fn.requests}  ·  Confirmed direct bookings: ${fn.confirmed}`,
    `Utilization: ${u.map((x) => `${x.name} ${x.pct}%`).join(", ") || "n/a"}`,
    `Outstanding balances: ${f.outstanding.length ? f.outstanding.map((o) => `${o.ref} ${usd(o.balance)}`).join(", ") : "none"}`,
  ].join("\n");
  await notifyOwner({ subject: "Your weekly FreedomOnWheels report", body, url: "/admin", dedupeKey: `weekly:${p.from}` });
  return { ok: true };
}

export async function runCleanup() {
  await q("DELETE FROM sessions WHERE expires_at < now()");
  await q("DELETE FROM rate_limits WHERE window_start < now() - interval '1 day'");
  await q("DELETE FROM password_resets WHERE expires_at < now() - interval '1 day'");
  await q("UPDATE payments SET status='expired', updated_at=now() WHERE status='pending' AND checkout_expires_at < now() - interval '1 hour'");
  // Analytics retention: raw events kept 25 months
  await q("DELETE FROM analytics_events WHERE created_at < now() - interval '25 months'");
  return { ok: true };
}

/**
 * Combined schedules for hosts with few free scheduler slots (Cloud Scheduler: 3 free jobs per billing account).
 *  hourly: hold and payment-window expiry (holds last 48 h, so hourly is ample; expiry also runs on every write)
 *  daily:  reminders + cleanup, plus the weekly owner report on Mondays (Pacific time; deduped per week)
 * Each part runs even if another fails; any failure makes the endpoint return 500 so the scheduler retries.
 * The individual jobs remain available for the VPS crontab.
 */
async function runParts(parts: [string, () => Promise<unknown>][]) {
  const results: Record<string, unknown> = {};
  let failed = false;
  for (const [name, fn] of parts) {
    try { results[name] = await fn(); }
    catch (e) { failed = true; results[name] = { error: String((e as Error).message).slice(0, 300) }; console.error(`cron ${name} failed`, e); }
  }
  return { ok: !failed, results };
}
export const runHourly = () => runParts([["expire", runExpire]]);
export function runDaily(now: Date = new Date()) {
  const parts: [string, () => Promise<unknown>][] = [["reminders", runReminders], ["cleanup", runCleanup]];
  if (dayOfWeek(todayLA(now)) === 1) parts.push(["weekly-report", runWeeklyReport]);
  return runParts(parts);
}
