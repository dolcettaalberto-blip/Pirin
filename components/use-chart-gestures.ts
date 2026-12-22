"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { clampViewport, pinchTo, zoomAt, type PinchAnchor, type Viewport } from "@/lib/chart-viewport";

const DRAG_SLOP_PX = 6;
const HOLD_MS = 280;
const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_SPAN = 28;

type Gesture =
  | { kind: "pending"; x: number; y: number; view: Viewport }
  | { kind: "pan"; x: number; view: Viewport }
  | { kind: "scrub" }
  | { kind: "pinch"; anchor: PinchAnchor };

/**
 * Touch, mouse, trackpad and keyboard control of a chart's time window.
 * Two fingers pinch and pan. One finger pans when zoomed in and scrubs when the
 * whole range is visible; hold first to scrub while zoomed in. Vertical swipes
 * are left to the page.
 */
export function useChartGestures({
  ref,
  left,
  width,
  total,
  view,
  setView,
  marker,
  setMarker,
}: {
  ref: RefObject<HTMLDivElement | null>;
  left: number;
  width: number;
  total: number;
  view: Viewport;
  setView: (v: Viewport) => void;
  marker: number;
  setMarker: (day: number) => void;
}) {
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<Gesture | null>(null);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastTap = useRef({ time: 0, x: 0 });
  const [grabbing, setGrabbing] = useState(false);

  const span = view.end - view.start;
  const zoomed = span < total - 0.01;

  const plotX = (clientX: number) => clientX - (ref.current?.getBoundingClientRect().left ?? 0) - left;
  const markAt = (x: number) => {
    const day = view.start + (Math.min(width, Math.max(0, x)) / width) * span;
    setMarker(Math.min(total, Math.max(0, Math.round(day))));
  };
  const clearHold = () => clearTimeout(holdTimer.current);

  const pinchAnchor = (): PinchAnchor => {
    const [a, b] = [...pointers.current.values()];
    return { view, mid: (a.x + b.x) / 2, distance: Math.abs(a.x - b.x) + Math.abs(a.y - b.y) };
  };

  // React's touch and wheel listeners are passive, so blocking the browser's own zoom/scroll needs native ones.
  const wheelRef = useRef<(e: WheelEvent) => void>(() => {});
  useEffect(() => {
    wheelRef.current = (e) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        setView(zoomAt(view, Math.exp(e.deltaY * 0.01), Math.min(1, Math.max(0, plotX(e.clientX) / width)), total));
      } else if (zoomed && Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        e.preventDefault();
        setView(clampViewport(view.start + (e.deltaX / width) * span, span, total));
      }
    };
  });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => wheelRef.current(e);
    const onTouch = (e: TouchEvent) => {
      if (e.cancelable && (e.touches.length > 1 || gesture.current?.kind === "scrub")) e.preventDefault();
    };
    const onSafariPinch = (e: Event) => e.preventDefault();
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("touchstart", onTouch, { passive: false });
    el.addEventListener("touchmove", onTouch, { passive: false });
    el.addEventListener("gesturestart", onSafariPinch);
    return () => {
      clearTimeout(holdTimer.current);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchstart", onTouch);
      el.removeEventListener("touchmove", onTouch);
      el.removeEventListener("gesturestart", onSafariPinch);
    };
  }, [ref]);

  function onPointerDown(e: PointerEvent) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = { x: plotX(e.clientX), y: e.clientY };
    pointers.current.set(e.pointerId, p);
    clearHold();
    if (pointers.current.size === 2) {
      gesture.current = { kind: "pinch", anchor: pinchAnchor() };
    } else if (pointers.current.size === 1) {
      gesture.current = { kind: "pending", ...p, view };
      if (e.pointerType !== "mouse") {
        holdTimer.current = setTimeout(() => {
          gesture.current = { kind: "scrub" };
          markAt(p.x);
        }, HOLD_MS);
      }
    }
  }

  function onPointerMove(e: PointerEvent) {
    const x = plotX(e.clientX);
    if (!pointers.current.has(e.pointerId)) {
      if (e.pointerType === "mouse") markAt(x);
      return;
    }
    pointers.current.set(e.pointerId, { x, y: e.clientY });
    const g = gesture.current;
    if (g?.kind === "pinch" && pointers.current.size >= 2) {
      const now = pinchAnchor();
      setView(pinchTo(g.anchor, now.mid, now.distance, width, total));
      return;
    }
    if (g?.kind === "pending") {
      if (Math.hypot(x - g.x, e.clientY - g.y) < DRAG_SLOP_PX) return;
      clearHold();
      if (e.pointerType !== "mouse" && Math.abs(e.clientY - g.y) > Math.abs(x - g.x)) {
        gesture.current = null; // vertical swipe: the page scrolls
        return;
      }
      gesture.current = zoomed ? { kind: "pan", x: g.x, view: g.view } : { kind: "scrub" };
      setGrabbing(zoomed);
    }
    const active = gesture.current;
    if (active?.kind === "scrub") markAt(x);
    if (active?.kind === "pan") {
      const s = active.view.end - active.view.start;
      setView(clampViewport(active.view.start - ((x - active.x) / width) * s, s, total));
    }
  }

  function onPointerEnd(e: PointerEvent) {
    if (!pointers.current.delete(e.pointerId)) return;
    clearHold();
    const x = plotX(e.clientX);
    if (gesture.current?.kind === "pending" && e.type === "pointerup") {
      markAt(x);
      const tap = lastTap.current;
      if (e.timeStamp - tap.time < DOUBLE_TAP_MS && Math.abs(x - tap.x) < 30) {
        setView(zoomed ? { start: 0, end: total } : zoomAt(view, DOUBLE_TAP_SPAN / span, x / width, total));
        lastTap.current = { time: 0, x: 0 };
      } else {
        lastTap.current = { time: e.timeStamp, x };
      }
    }
    // Lifting one finger of a pinch carries on as a pan with the other.
    const [rest] = [...pointers.current.values()];
    if (pointers.current.size >= 2) gesture.current = { kind: "pinch", anchor: pinchAnchor() };
    else gesture.current = rest ? { kind: "pan", x: rest.x, view } : null;
    setGrabbing(false);
  }

  function onKeyDown(e: KeyboardEvent) {
    const step = { ArrowLeft: -1, ArrowRight: 1, PageUp: -7, PageDown: 7 }[e.key];
    if (step) {
      e.preventDefault();
      const next = Math.min(total, Math.max(0, marker + step));
      setMarker(next);
      if (next < view.start || next > view.end) setView(clampViewport(next - span / 2, span, total));
    } else if (e.key === "+" || e.key === "=" || e.key === "-") {
      e.preventDefault();
      const ratio = Math.min(1, Math.max(0, (marker - view.start) / span));
      setView(zoomAt(view, e.key === "-" ? 1.5 : 1 / 1.5, ratio, total));
    } else if (e.key === "0") {
      setView({ start: 0, end: total });
    }
  }

  return {
    zoomed,
    grabbing,
    handlers: { onPointerDown, onPointerMove, onPointerUp: onPointerEnd, onPointerCancel: onPointerEnd, onKeyDown },
  };
}
