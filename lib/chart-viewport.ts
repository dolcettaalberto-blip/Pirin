/** Visible slice of a time axis, in (fractional) days from the first date. */
export type Viewport = { start: number; end: number };

export const MIN_SPAN_DAYS = 14;
const MIN_PINCH_PX = 24;

/** Keep the span within [MIN_SPAN_DAYS, total] and the window inside [0, total]. */
export function clampViewport(start: number, span: number, total: number): Viewport {
  const s = Math.min(total, Math.max(Math.min(MIN_SPAN_DAYS, total), span));
  const from = Math.min(total - s, Math.max(0, start));
  return { start: from, end: from + s };
}

/** Scale the window by `factor` (<1 zooms in), keeping the day at `ratio` (0..1 across the plot) in place. */
export function zoomAt(v: Viewport, factor: number, ratio: number, total: number): Viewport {
  const span = v.end - v.start;
  const anchor = v.start + span * ratio;
  const next = Math.min(total, Math.max(Math.min(MIN_SPAN_DAYS, total), span * factor));
  return clampViewport(anchor - next * ratio, next, total);
}

export type PinchAnchor = { view: Viewport; mid: number; distance: number };

/** Window that keeps the day first pinched under the fingers' midpoint. All x values are px from the plot's left edge. */
export function pinchTo(anchor: PinchAnchor, mid: number, distance: number, width: number, total: number): Viewport {
  const span = anchor.view.end - anchor.view.start;
  const day = anchor.view.start + (anchor.mid / width) * span;
  const factor = Math.max(MIN_PINCH_PX, anchor.distance) / Math.max(MIN_PINCH_PX, distance);
  const next = Math.min(total, Math.max(Math.min(MIN_SPAN_DAYS, total), span * factor));
  return clampViewport(day - (mid / width) * next, next, total);
}
