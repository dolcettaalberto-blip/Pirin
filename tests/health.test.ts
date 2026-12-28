import { describe, expect, it } from "vitest";
import { METRICS, headline, mergeHealth, readMetric } from "../lib/health";

const today = "2026-12-28";
const base = { oldest: "2026-12-01", today };
const dates = Array.from({ length: 28 }, (_, i) => `2026-12-${String(i + 1).padStart(2, "0")}`);
const hrvDef = METRICS.find((m) => m.key === "hrv")!;

describe("health", () => {
  it("joins the three sources by date and hides today's partial stress", () => {
    const days = mergeHealth({
      ...base,
      sleep: [{ calendarDate: today, sleepTimeSeconds: 27000, averageRespirationValue: 15, sleepStartTimestampLocal: Date.UTC(2026, 11, 27, 23, 30), sleepEndTimestampLocal: "2026-12-28T07:30:00.0" }],
      hrv: [{ calendarDate: today, lastNightAvg: 43 }],
      summaries: [{ calendarDate: today, heartRate: { restingValue: 50 }, bodyBattery: { maxValue: 70 }, stress: { avgLevel: 20 } }],
    });
    expect(days).toHaveLength(28);
    expect(days.at(-1)).toEqual({ date: today, hrv: 43, rhr: 50, breathing: 15, sleepH: 7.5, battery: 70, stress: null, bed: -0.5, wake: 7.5 });
    expect(days[0].hrv).toBeNull();
  });

  it("flags a low HRV against the athlete's own range", () => {
    const hrv = dates.map((d, i) => ({ calendarDate: d, lastNightAvg: d === today ? 43 : 52 + (i % 5) }));
    const days = mergeHealth({ ...base, sleep: [], hrv, summaries: [] });
    expect(readMetric(days, hrvDef).status).toBe("concern");
    expect(headline(days, today)).toMatchObject({ alert: true, title: "1 of 1 recovery signals off" });
  });

  it("does not judge without two weeks of history or without last night", () => {
    const hrv = dates.slice(20, 27).map((d) => ({ calendarDate: d, lastNightAvg: 50 }));
    const days = mergeHealth({ ...base, sleep: [], hrv, summaries: [] });
    expect(readMetric(days, hrvDef).status).toBe("unknown");
    expect(headline(days, today).title).toBe("Waiting for last night");
  });
});
