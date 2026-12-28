import { describe, expect, it } from "vitest";
import { adjustSession } from "../lib/adjust";
import { parseBlood, parseCheckIn, withBlood, withCheckIn } from "../lib/checkin";
import type { HealthDay, Reading } from "../lib/health";
import type { Session } from "../lib/schemas";
import type { Readiness } from "../lib/readiness";
import { weeklyReview } from "../lib/review";
import { computeVerdict } from "../lib/verdict";

const today = "2026-12-28";

describe("wellness comment", () => {
  it("round-trips a check-in and blood result and keeps the athlete's own text", () => {
    let c = withCheckIn("My own note", { feel: "rough", tags: ["alcohol", "late meal", "late night"] });
    expect(parseCheckIn(c)?.tags).toEqual(["alcohol", "late meal", "late night"]);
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
    expect(computeVerdict({ ...base, readiness: amber, checkIn: { feel: "good", tags: [] } })).toEqual({ ...amber, plan: "keep" });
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
  it("does not blame illness alone when alcohol was logged", () => {
    const r = weeklyReview({ days: days(3), ...rest, checkIns: [{ feel: "good", tags: ["alcohol"] }] });
    expect(r.cause).toContain("Alcohol");
  });
  it("stays quiet in a normal week", () => {
    expect(weeklyReview({ days: days(0), ...rest }).action).toBe("Train as planned.");
  });
});

describe("automatic session change", () => {
  const long: Session = { date: today, type: "long", title: "Trail 1h30m", estimatedLoad: 90, steps: [{ kind: "work", duration: "1h30m" }], icuWorkoutText: "- 1h30m 138-152bpm" };
  const verdict = (plan: "keep" | "easy" | "rest") => ({ level: "red" as const, instruction: "", reasons: ["fever logged"], plan });
  it("rests on fever even before the watch has synced", () => {
    const unknown: Readiness = { level: "unknown", instruction: "", reasons: [] };
    const v = computeVerdict({ ...base, readiness: unknown, checkIn: { feel: "ok", tags: ["fever"] } });
    expect(v).toMatchObject({ level: "red", plan: "rest" });
    expect(adjustSession(long, v, false)).toEqual({ session: null, changed: { from: "Trail 1h30m", load: 90, why: "fever logged" } });
  });
  it("swaps a big session for 30 easy minutes and leaves a short recovery alone", () => {
    expect(adjustSession(long, verdict("easy"), false).session).toMatchObject({ type: "recovery", estimatedLoad: 20 });
    const short: Session = { ...long, type: "recovery", steps: [{ kind: "work", duration: "30m" }] };
    expect(adjustSession(short, verdict("easy"), false).changed).toBeNull();
  });
  it("never touches a race, a normal day, or a session already done", () => {
    expect(adjustSession({ ...long, type: "race" }, verdict("rest"), false).changed).toBeNull();
    expect(adjustSession(long, verdict("keep"), false).session).toBe(long);
    expect(adjustSession(long, verdict("rest"), true).session).toBe(long);
  });
});
