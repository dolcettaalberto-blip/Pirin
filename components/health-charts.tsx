"use client";

import { useState, type PointerEvent } from "react";
import { formatShort } from "@/lib/dates";
import type { HealthDay, MetricDef, Reading } from "@/lib/health";

const W = 320;
const H = 84;
const PAD = 6;

export const clock = (h: number) => {
  const mins = ((Math.round(h * 60) % 1440) + 1440) % 1440;
  return `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
};

function usePick(count: number) {
  const [picked, setPicked] = useState<number | null>(null);
  const pick = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const i = Math.floor(((e.clientX - box.left) / box.width) * count);
    setPicked(Math.max(0, Math.min(count - 1, i)));
  };
  return {
    picked,
    handlers: {
      onPointerDown: pick,
      onPointerMove: pick,
      onPointerLeave: () => setPicked(null),
      onPointerCancel: () => setPicked(null),
    },
  };
}

function Dates({ days }: { days: { date: string }[] }) {
  return (
    <div className="flex justify-between text-[11px] text-muted mt-1">
      <span>{formatShort(days[0].date)}</span>
      <span>{formatShort(days[days.length - 1].date)}</span>
    </div>
  );
}

export function MetricCard({ def, reading, days }: { def: MetricDef; reading: Reading; days: HealthDay[] }) {
  const { picked, handlers } = usePick(days.length);
  const values = days.map((d) => d[def.key]);
  const known = values.filter((v): v is number => v != null);
  const { latest, usual, status } = reading;
  if (!latest || known.length === 0) {
    return (
      <section className="rounded-2xl bg-surface border border-[var(--hairline)] p-4">
        <h2 className="text-[13px] font-semibold">{def.label}</h2>
        <p className="text-[13px] text-muted mt-1">No data from Garmin.</p>
      </section>
    );
  }

  const lo = Math.min(...known, usual?.low ?? Infinity);
  const hi = Math.max(...known, usual?.high ?? -Infinity);
  const x = (i: number) => ((i + 0.5) / days.length) * W;
  const y = (v: number) => H - PAD - ((v - lo) / (hi - lo || 1)) * (H - 2 * PAD);
  const fmt = (v: number) => v.toFixed(def.decimals);

  // A missing night breaks the line instead of being drawn through.
  let path = "";
  values.forEach((v, i) => {
    if (v != null) path += `${i > 0 && values[i - 1] != null ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}h0`;
  });

  const lastIndex = values.findLastIndex((v) => v != null);
  const marked = picked ?? lastIndex;
  const markedValue = values[marked];
  const shown = picked == null ? latest.value : markedValue;
  const label = { usual: "", concern: def.concern === "low" ? "Low for you" : "High for you", better: "Better than usual", unknown: "" }[status];

  return (
    <section className="rounded-2xl bg-surface border border-[var(--hairline)] p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-[13px] font-semibold">{def.label}</h2>
          <p className="text-[11px] text-muted">{picked == null ? def.hint : formatShort(days[picked].date)}</p>
        </div>
        <p className="text-2xl font-semibold tabular leading-none">
          {shown == null ? "–" : fmt(shown)}
          {def.unit && <span className="text-sm font-normal text-ink-2 ml-0.5">{def.unit}</span>}
        </p>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="w-full h-[84px] mt-2 touch-pan-y overflow-visible"
        role="img"
        aria-label={`${def.label}: latest ${fmt(latest.value)} ${def.unit}${usual ? `, usual ${fmt(usual.low)} to ${fmt(usual.high)}` : ""}`}
        {...handlers}
      >
        {usual && <rect x="0" width={W} y={y(usual.high)} height={Math.max(1, y(usual.low) - y(usual.high))} fill="var(--grid)" />}
        {picked != null && <line x1={x(picked)} x2={x(picked)} y1="0" y2={H} stroke="var(--muted)" strokeWidth="1" vectorEffect="non-scaling-stroke" />}
        <path d={path} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        {markedValue != null && (
          <>
            <path d={`M${x(marked)} ${y(markedValue)}h0`} stroke="var(--surface)" strokeWidth="12" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            <path d={`M${x(marked)} ${y(markedValue)}h0`} stroke="var(--accent)" strokeWidth="8" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </>
        )}
      </svg>
      <Dates days={days} />
      <p className="text-[12px] text-ink-2 mt-2">
        {status === "concern" && <span aria-hidden className="inline-block size-2 rounded-full bg-warn mr-1.5" />}
        {usual ? status === "usual"
            ? `Within your usual ${fmt(usual.low)} to ${fmt(usual.high)}`
            : `${label} · usual ${fmt(usual.low)} to ${fmt(usual.high)}` : "Building your usual range"}
      </p>
    </section>
  );
}

export function SleepWindow({ days }: { days: HealthDay[] }) {
  const { picked, handlers } = usePick(days.length);
  const nights = days.filter((d) => d.bed != null && d.wake != null);
  if (nights.length === 0) return null;
  const top = Math.floor(Math.min(...nights.map((d) => d.bed!)));
  const bottom = Math.ceil(Math.max(...nights.map((d) => d.wake!)));
  const height = 140;
  const y = (h: number) => ((h - top) / (bottom - top)) * height;
  const slot = W / days.length;
  const recent = days.slice(-7).filter((d) => d.bed != null);
  const avgBed = recent.length ? recent.reduce((a, d) => a + d.bed!, 0) / recent.length : null;
  const day = picked == null ? null : days[picked];
  const ticks = [];
  for (let h = Math.ceil(top / 3) * 3; h <= bottom; h += 3) ticks.push(h);

  return (
    <section className="rounded-2xl bg-surface border border-[var(--hairline)] p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-[13px] font-semibold">Bedtime to wake-up</h2>
          <p className="text-[11px] text-muted">{day ? formatShort(day.date) : "Average bedtime, last 7 nights"}</p>
        </div>
        <p className="text-lg font-semibold tabular leading-none">
          {day ? (day.bed != null && day.wake != null ? `${clock(day.bed)} to ${clock(day.wake)}` : "–") : avgBed != null ? clock(avgBed) : "–"}
        </p>
      </div>
      <div className="flex gap-2 mt-3">
        <div className="relative w-9 shrink-0" style={{ height }}>
          {ticks.map((h) => (
            <span key={h} className="absolute right-0 -translate-y-1/2 text-[11px] text-muted tabular" style={{ top: y(h) }}>
              {clock(h)}
            </span>
          ))}
        </div>
        <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" className="w-full touch-pan-y" style={{ height }} role="img" aria-label="Sleep window for each night" {...handlers}>
          {ticks.map((h) => (
            <line key={h} x1="0" x2={W} y1={y(h)} y2={y(h)} stroke="var(--grid)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          ))}
          {days.map((d, i) =>
            d.bed == null || d.wake == null ? null : (
              <rect
                key={d.date}
                x={i * slot + slot * 0.18}
                width={slot * 0.64}
                y={y(d.bed)}
                height={y(d.wake) - y(d.bed)}
                rx="2"
                fill="var(--accent)"
                opacity={picked == null || picked === i ? 1 : 0.4}
              />
            )
          )}
        </svg>
      </div>
      <div className="pl-11">
        <Dates days={days} />
      </div>
    </section>
  );
}
