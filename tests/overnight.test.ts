import { describe, expect, it } from "vitest";
import { applyOvernight } from "../.github/scripts/overnight.mjs";
import { mergeHealth, withOvernight } from "../lib/health";

const row = (id: string, hrv: number | null, restingHR: number | null) => ({ id, hrv, restingHR, ctl: 38 });
const days = mergeHealth({
  oldest: "2026-12-30",
  today: "2027-01-01",
  sleep: [],
  hrv: [{ calendarDate: "2026-12-31", lastNightAvg: 54 }, { calendarDate: "2027-01-01", lastNightAvg: 48 }],
  summaries: [{ calendarDate: "2027-01-01", heartRate: { restingValue: 52 } }],
});

// The Action's plain-JS copy must follow the same rule as the app.
const versions = {
  app: withOvernight,
  action: (rows: ReturnType<typeof row>[], d: typeof days) => applyOvernight(rows, JSON.stringify(d)),
};

describe.each(Object.entries(versions))("overnight readings (%s)", (_, apply) => {
  it("replaces a Health Snapshot with the night and keeps the other fields", () => {
    expect(apply([row("2027-01-01", 29, 69)], days)).toEqual([row("2027-01-01", 48, 52)]);
  });
  it("leaves an unmeasured night empty instead of using the snapshot", () => {
    expect(apply([row("2026-12-30", 29, 69)], days)).toEqual([row("2026-12-30", null, null)]);
  });
  it("keeps intervals.icu when Garmin is down or does not cover the day", () => {
    expect(apply([row("2027-01-01", 29, 69)], [])).toEqual([row("2027-01-01", 29, 69)]);
    expect(apply([row("2026-09-01", 60, 45)], days)).toEqual([row("2026-09-01", 60, 45)]);
  });
  it("keeps one metric when only the other came back", () => {
    const hrvOnly = days.map((d) => ({ ...d, rhr: null }));
    expect(apply([row("2027-01-01", 29, 51)], hrvOnly)).toEqual([row("2027-01-01", 48, 51)]);
  });
});
