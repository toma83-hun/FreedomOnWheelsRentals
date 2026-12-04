// Calendar-date helpers working on 'YYYY-MM-DD' strings in UTC so no timezone drift occurs.
export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function parseDate(s: string): Date {
  if (!ISO_DATE.test(s)) throw new Error(`Invalid date: ${s}`);
  const d = new Date(`${s}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) throw new Error(`Invalid date: ${s}`);
  return d;
}
export function fmt(d: Date): string {
  return d.toISOString().slice(0, 10);
}
export function addDays(s: string, n: number): string {
  const d = parseDate(s);
  d.setUTCDate(d.getUTCDate() + n);
  return fmt(d);
}
export function diffDays(a: string, b: string): number {
  return Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / 86_400_000);
}
export function eachNight(start: string, end: string): string[] {
  const out: string[] = [];
  for (let d = start; d < end; d = addDays(d, 1)) out.push(d);
  return out;
}
export function dayOfWeek(s: string): number {
  return parseDate(s).getUTCDay();
}
/** Today's date in the business timezone (America/Los_Angeles). */
export function todayLA(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
export function isValidDate(s: unknown): s is string {
  if (typeof s !== "string") return false;
  try { parseDate(s); return true; } catch { return false; }
}
export function prettyDate(s: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric", year: "numeric" }): string {
  return new Intl.DateTimeFormat("en-US", { ...opts, timeZone: "UTC" }).format(parseDate(s));
}

/** Format a timestamp (Date or ISO string) in the business timezone. */
export function fmtDay(ts: Date | string): string {
  return new Date(ts).toLocaleDateString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", year: "numeric" });
}
export function fmtDateTime(ts: Date | string): string {
  return new Date(ts).toLocaleString("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" });
}
