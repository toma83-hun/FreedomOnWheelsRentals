import { safeEqual } from "@/lib/crypto";
import { runCleanup, runDaily, runExpire, runHourly, runReminders, runWeeklyReport } from "@/lib/jobs";

export const dynamic = "force-dynamic";
const JOBS: Record<string, () => Promise<unknown>> = {
  expire: runExpire, reminders: runReminders, "weekly-report": runWeeklyReport, cleanup: runCleanup,
  // Combined schedules (Cloud Run + Cloud Scheduler): see runHourly / runDaily in src/lib/jobs.ts
  hourly: runHourly, daily: () => runDaily(),
};

/** Scheduled jobs. Call with: Authorization: Bearer $CRON_SECRET (e.g. from system cron, GitHub Actions or a free cron service). */
async function handle(req: Request, { params }: { params: Promise<{ job: string }> }) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization") ?? "";
  if (!secret || !safeEqual(auth, `Bearer ${secret}`)) return new Response("Unauthorized", { status: 401 });
  const { job } = await params;
  const fn = JOBS[job];
  if (!fn) return new Response("Unknown job", { status: 404 });
  const result = await fn();
  const failed = typeof result === "object" && result !== null && (result as { ok?: boolean }).ok === false;
  return Response.json({ job, result }, { status: failed ? 500 : 200 });
}
export { handle as GET, handle as POST };
