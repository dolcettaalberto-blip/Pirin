import { describe, expect, it } from "vitest";
import { clampViewport, MIN_SPAN_DAYS, pinchTo, zoomAt } from "@/lib/chart-viewport";

const TOTAL = 120;
const WIDTH = 300;

describe("chart viewport", () => {
  it("stays inside the data when panned past either end", () => {
    expect(clampViewport(-10, 30, TOTAL)).toEqual({ start: 0, end: 30 });
    expect(clampViewport(115, 30, TOTAL)).toEqual({ start: 90, end: 120 });
  });

  it("limits zoom in and out", () => {
    const tight = zoomAt({ start: 40, end: 60 }, 0.01, 0.5, TOTAL);
    expect(tight.end - tight.start).toBeCloseTo(MIN_SPAN_DAYS);
    expect((tight.start + tight.end) / 2).toBeCloseTo(50);
    expect(zoomAt({ start: 40, end: 60 }, 100, 0.5, TOTAL)).toEqual({ start: 0, end: TOTAL });
  });

  it("keeps the pinched day under the fingers while zooming and moving", () => {
    const view = { start: 30, end: 90 };
    const next = pinchTo({ view, mid: 150, distance: 100 }, 180, 200, WIDTH, TOTAL);
    expect(next.end - next.start).toBeCloseTo(30);
    expect(next.start + (180 / WIDTH) * 30).toBeCloseTo(60);
  });

  it("does not blow up when fingers touch", () => {
    const next = pinchTo({ view: { start: 30, end: 60 }, mid: 150, distance: 0 }, 150, 0, WIDTH, TOTAL);
    expect(next).toEqual({ start: 30, end: 60 });
  });
});
