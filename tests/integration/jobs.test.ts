/** Combined schedules used on Cloud Run (two Cloud Scheduler jobs instead of five crontab lines). */
import { describe, expect, it } from "vitest";
import { runDaily, runHourly } from "@/lib/jobs";

describe("combined scheduled jobs", () => {
  it("hourly runs hold/payment expiry", async () => {
    const r = await runHourly();
    expect(r.ok).toBe(true);
    expect(Object.keys(r.results)).toEqual(["expire"]);
  });

  it("daily runs reminders + cleanup, and adds the weekly report only on Mondays (Pacific time)", async () => {
    // 2026-12-07 is a Monday. 17:00 UTC is 09:00 in Los Angeles.
    const monday = await runDaily(new Date("2026-12-07T17:00:00Z"));
    expect(monday.ok).toBe(true);
    expect(Object.keys(monday.results)).toEqual(["reminders", "cleanup", "weekly-report"]);

    const tuesday = await runDaily(new Date("2026-12-08T17:00:00Z"));
    expect(Object.keys(tuesday.results)).toEqual(["reminders", "cleanup"]);

    // 2026-12-08 06:00 UTC is still Monday evening in Los Angeles: Pacific time decides, not UTC.
    const lateMondayLA = await runDaily(new Date("2026-12-08T06:00:00Z"));
    expect(Object.keys(lateMondayLA.results)).toContain("weekly-report");
  });
});
