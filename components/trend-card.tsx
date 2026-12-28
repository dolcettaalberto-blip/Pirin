"use client";

import { useState, type PointerEvent } from "react";
import { daysBetween, formatShort } from "@/lib/dates";

const W = 320;
const H = 84;

/** A slow metric with irregular readings, spaced by real time. */
export function TrendCard({ label, unit, decimals, points }: { label: string; unit: string; decimals: number; points: { date: string; value: number }[] }) {
  const [picked, setPicked] = useState<number | null>(null);
  if (points.length === 0)
    return (
      <section className="rounded-2xl bg-surface border border-[var(--hairline)] p-4">
        <h2 className="text-[13px] font-semibold">{label}</h2>
        <p className="text-[13px] text-muted mt-1">No readings in the last year.</p>
      </section>
    );
  const first = points[0];
  const last = points[points.length - 1];
  const span = Math.max(1, daysBetween(first.date, last.date));
  const lo = Math.min(...points.map((p) => p.value));
  const hi = Math.max(...points.map((p) => p.value));
  const x = (d: string) => 6 + (daysBetween(first.date, d) / span) * (W - 12);
  const y = (v: number) => (hi === lo ? H / 2 : H - 8 - ((v - lo) / (hi - lo)) * (H - 16));
  const at = picked == null ? last : points[picked];
  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    let best = 0;
    points.forEach((p, i) => { if (Math.abs(x(p.date) - px) < Math.abs(x(points[best].date) - px)) best = i; });
    setPicked(best);
  };
  const day = (d: string) => `${formatShort(d)} ${d.slice(0, 4)}`;
  return (
    <section className="rounded-2xl bg-surface border border-[var(--hairline)] p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-[13px] font-semibold">{label}</h2>
          <p className="text-[11px] text-muted">{day(at.date)}</p>
        </div>
        <p className="text-2xl font-semibold tabular leading-none">
          {at.value.toFixed(decimals)}
          {unit && <span className="text-sm font-normal text-ink-2 ml-0.5">{unit}</span>}
        </p>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="w-full h-[84px] mt-2 touch-pan-y overflow-visible" role="img"
        aria-label={`${label}: ${last.value.toFixed(decimals)} ${unit}, between ${lo.toFixed(decimals)} and ${hi.toFixed(decimals)}`}
        onPointerDown={pick} onPointerMove={pick} onPointerLeave={() => setPicked(null)} onPointerCancel={() => setPicked(null)}>
        <polyline points={points.map((p) => `${x(p.date)},${y(p.value)}`).join(" ")} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        <path d={`M${x(at.date)} ${y(at.value)}h0`} stroke="var(--surface)" strokeWidth="12" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        <path d={`M${x(at.date)} ${y(at.value)}h0`} stroke="var(--accent)" strokeWidth="8" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="flex justify-between text-[11px] text-muted mt-1"><span>{day(first.date)}</span><span>{day(last.date)}</span></div>
      <p className="text-[12px] text-ink-2 mt-2">
        {points.length} readings · range {lo.toFixed(decimals)} to {hi.toFixed(decimals)}
      </p>
    </section>
  );
}
