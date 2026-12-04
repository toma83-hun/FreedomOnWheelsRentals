import { safeEqual } from "@/lib/crypto";
import { runCleanup, runExpire, runReminders, runWeeklyReport } from "@/lib/jobs";

export const dynamic = "force-dynamic";
const JOBS: Record<string, () => Promise<unknown>> = { expire: runExpire, reminders: runReminders, "weekly-report": runWeeklyReport, cleanup: runCleanup };

/** Scheduled jobs. Call with: Authorization: Bearer $CRON_SECRET (e.g. from system cron, GitHub Actions or a free cron service). */
async function handle(req: Request, { params }: { params: Promise<{ job: string }> }) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization") ?? "";
  if (!secret || !safeEqual(auth, `Bearer ${secret}`)) return new Response("Unauthorized", { status: 401 });
  const { job } = await params;
  const fn = JOBS[job];
  if (!fn) return new Response("Unknown job", { status: 404 });
  return Response.json({ job, result: await fn() });
}
export { handle as GET, handle as POST };
