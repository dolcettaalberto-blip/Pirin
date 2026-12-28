import { describe, expect, it } from "vitest";
import { parseBlood, parseCheckIn, withBlood, withCheckIn } from "../lib/checkin";
import type { HealthDay, Reading } from "../lib/health";
import type { Readiness } from "../lib/readiness";
import { weeklyReview } from "../lib/review";
import { computeVerdict } from "../lib/verdict";

const today = "2026-12-28";

describe("wellness comment", () => {
  it("round-trips a check-in and blood result and keeps the athlete's own text", () => {
    let c = withCheckIn("My own note", { feel: "rough", tags: ["alcohol", "late meal"] });
    c = withBlood(c, "Ferritin", 55.5);
    c = withCheckIn(c, { feel: "ok", tags: ["cough"] });
    expect(parseCheckIn(c)).toEqual({ feel: "ok", tags: ["cough"] });
    expect(parseBlood(today, c)).toEqual([{ date: today, marker: "Ferritin", value: 55.5, unit: "ng/mL" }]);
    expect(withBlood(c, "Ferritin", null)).toBe("My own note\n[check-in] ok; cough");
    expect(parseCheckIn(null)).toBeNull();
  });
});

const green: Readiness = { level: "green", instruction: "Train as planned", reasons: [] };
const reading = (value: number, status: Reading["status"]): Reading => ({ latest: { date: today, value }, usual: { low: 48, high: 60 }, status });
const base = { today, hrv: null, breathing: null, checkIn: null };

describe("verdict", () => {
  it("ignores high breathing alone but turns amber with low HRV", () => {
    expect(computeVerdict({ ...base, readiness: green, breathing: reading(15, "concern"), hrv: reading(55, "usual") }).level).toBe("green");
    expect(computeVerdict({ ...base, readiness: green, breathing: reading(15, "concern"), hrv: reading(47, "concern") })).toMatchObject({ level: "amber", instruction: "Easy only, no intensity" });
  });
  it("lets the check-in add caution and never remove it", () => {
    expect(computeVerdict({ ...base, readiness: green, checkIn: { feel: "rough", tags: ["cough"] } }).level).toBe("red");
    expect(computeVerdict({ ...base, readiness: green, checkIn: { feel: "rough", tags: [] } }).level).toBe("amber");
    const amber: Readiness = { level: "amber", instruction: "Cut 25%", reasons: ["HRV 43, low"] };
    expect(computeVerdict({ ...base, readiness: amber, checkIn: { feel: "good", tags: [] } })).toEqual(amber);
  });
});

describe("weekly review", () => {
  const days = (sick: number): HealthDay[] =>
    Array.from({ length: 90 }, (_, i) => {
      const off = i >= 90 - sick;
      return { date: `d${String(i).padStart(2, "0")}`, hrv: off ? 40 : 55 + (i % 5), rhr: 47 + (i % 3), breathing: off ? 16 : 13 + (i % 2), sleepH: 7 + (i % 3) / 4, battery: 80 + (i % 5), stress: 25 + (i % 4), bed: 0, wake: 7 };
    });
  const rest = { checkIns: [], loadNow: 100, loadBefore: 200, tsb: 10 };
  it("names illness when HRV and breathing go off together", () => {
    const r = weeklyReview({ days: days(3), ...rest });
    expect(r.cause).toContain("illness");
    expect(r.changes.find((c) => c.label === "HRV")!.off).toBe(3);
  });
  it("stays quiet in a normal week", () => {
    expect(weeklyReview({ days: days(0), ...rest }).action).toBe("Train as planned.");
  });
});
