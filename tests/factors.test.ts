import { describe, expect, it } from "vitest";
import { addDays } from "../lib/dates";
import { factorEffects, nightFactors, type TimedActivity } from "../lib/factors";
import type { HealthDay } from "../lib/health";

const start = "2026-10-01";
const dates = Array.from({ length: 60 }, (_, i) => addDays(start, i));
const act = (date: string, time: string, mins: number, load: number, type = "VirtualRide"): TimedActivity =>
  ({ type, start_date_local: `${date}T${time}:00`, elapsed_time: mins * 60, moving_time: null, icu_training_load: load });
const bed = (date: string, h: number) => ({ date, bed: h }) as HealthDay;

describe("night factors", () => {
  it("assigns late sport to the next morning and splits hard from easy", () => {
    const n = nightFactors({ dates, days: [], checkIns: new Map(), activities: [
      act("2026-10-05", "21:30", 75, 60), act("2026-10-07", "20:45", 30, 25), act("2026-10-09", "18:00", 60, 80), act("2026-10-11", "22:00", 20, 5, "Walk"),
    ] });
    const on = (d: string) => n.find((x) => x.date === d)!;
    expect(on("2026-10-06")).toMatchObject({ keys: ["lateHard"], detail: ["hard sport until 22:45"] });
    expect(on("2026-10-08").keys).toEqual(["lateEasy"]);
    expect(on("2026-10-10").keys).toEqual([]);
    expect(on("2026-10-12").keys).toEqual([]);
  });
  it("calls a night late against his own average bedtime", () => {
    const days = dates.map((d, i) => bed(d, i === 40 ? 1.75 : 0));
    const n = nightFactors({ dates, days, checkIns: new Map(), activities: [] });
    expect(n.filter((x) => x.keys.includes("lateBed"))).toEqual([{ date: dates[40], keys: ["lateBed"], detail: ["bed at 01:45"] }]);
  });
  it("measures the HRV change only once there are 5 nights", () => {
    const hit = [30, 35, 40, 45, 50];
    const hrv = new Map(dates.map((d, i) => [d, hit.includes(i) ? 45 : 55 + (i % 2)]));
    const nights = (idx: number[]) => dates.map((date, i) => ({ date, keys: idx.includes(i) ? ["lateHard" as const] : [], detail: [] }));
    const of = (idx: number[]) => factorEffects(nights(idx), hrv).find((e) => e.key === "lateHard")!;
    expect(of(hit)).toMatchObject({ nights: 5, verdict: "early" });
    expect(of(hit).hrv).toBeLessThan(-8);
    expect(of(hit.slice(0, 3))).toMatchObject({ hrv: null, verdict: "few" });
  });
});
