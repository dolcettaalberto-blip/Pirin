import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { toNight } from "../lib/garmin";

describe("toNight", () => {
  it("reads the flat sleep object the Personal API returns", () => {
    const night = toNight("2026-12-15", {
      sleep: {
        sleepTimeSeconds: 19139,
        deepSleepSeconds: 2940,
        sleepStartTimestampLocal: Date.UTC(2026, 11, 14, 23, 14),
        sleepEndTimestampLocal: "2026-12-15T07:02:00.0",
        averageRespirationValue: 15,
        sleepScores: { overall: { value: 75 } },
      },
      hrv: { hrvSummary: { lastNightAvg: 43, weeklyAvg: 47 } },
    });
    expect(night).toMatchObject({
      bedtime: "23:14", wakeTime: "07:02", asleepSecs: 19139, deepSecs: 2940,
      respiration: 15, sleepScore: 75, hrvLastNight: 43,
    });
  });
});
