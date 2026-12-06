"use client";

import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export type CtlChartPoint = { date: string; plan?: number; actual?: number; projected?: number };
export type DplusChartPoint = { week: string; planned: number; actual: number | null };

const TOOLTIP_STYLE = {
  background: "var(--surface-2)",
  border: "1px solid var(--hairline)",
  borderRadius: 8,
  fontSize: 12,
  color: "var(--ink)",
};

function shortDate(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${Number(d)} ${["", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(m)]}`;
}

function LegendSwatch({ color, dash, label }: { color: string; dash?: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5 text-[12px] text-ink-2">
      <svg width="20" height="6" aria-hidden>
        <line x1="0" y1="3" x2="20" y2="3" stroke={color} strokeWidth="2.5" strokeDasharray={dash} />
      </svg>
      {label}
    </span>
  );
}

const ctlToday = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

const C_PLAN = "#c3c2b7";
const C_ACTUAL = "#3987e5";
const C_PROJ = "#fab219";

const RANGES: { label: string; days: number | null }[] = [
  { label: "1M", days: 30 },
  { label: "3M", days: 91 },
  { label: "6M", days: 182 },
  { label: "All", days: null },
];

function CtlChart({ data, raceDate }: { data: CtlChartPoint[]; raceDate: string }) {
  const today = ctlToday();
  const total = data.length;
  const [range, setRange] = useState<[number, number]>([0, Math.max(0, total - 1)]);
  const [marker, setMarker] = useState<string>(today);

  const [start, end] = range;
  const visible = data.slice(start, end + 1);
  const step = Math.max(1, Math.round(visible.length / 6));
  const ticks = visible.filter((_, i) => i % step === 0).map((p) => p.date);
  const vals = visible.flatMap((p) => [p.plan, p.actual, p.projected]).filter((v): v is number => v != null);
  const yMin = vals.length ? Math.floor(Math.min(...vals) - 1) : 0;
  const yMax = vals.length ? Math.ceil(Math.max(...vals) + 1) : 50;
  const markerPoint = data.find((p) => p.date === marker);

  const clamp = (s: number, e: number): [number, number] => {
    const len = e - s;
    if (s < 0) { s = 0; e = Math.min(total - 1, len); }
    if (e > total - 1) { e = total - 1; s = Math.max(0, e - len); }
    return [s, e];
  };
  const centerIdx = () => {
    const i = data.findIndex((p) => p.date === today);
    return i >= 0 ? i : Math.round((start + end) / 2);
  };
  const setDays = (days: number | null) => {
    if (days == null) return setRange([0, total - 1]);
    const c = centerIdx();
    setRange(clamp(c - Math.round(days / 2), c + Math.round(days / 2)));
  };
  const zoom = (factor: number) => {
    const len = end - start;
    const newLen = Math.min(total - 1, Math.max(6, Math.round(len * factor)));
    const mid = Math.round((start + end) / 2);
    setRange(clamp(mid - Math.round(newLen / 2), mid + Math.round(newLen / 2)));
  };
  const pan = (dir: -1 | 1) => {
    const shift = Math.max(1, Math.round((end - start) / 3)) * dir;
    setRange(clamp(start + shift, end + shift));
  };

  const btn = "px-2.5 py-1 rounded-md bg-surface-2 text-[12px] text-ink-2";

  return (
    <>
      <div className="flex gap-1.5 flex-wrap items-center mb-2">
        {RANGES.map((r) => (
          <button key={r.label} className={btn} onClick={() => setDays(r.days)}>{r.label}</button>
        ))}
        <span className="w-2" />
        <button className={btn} onClick={() => pan(-1)} aria-label="Earlier">←</button>
        <button className={btn} onClick={() => pan(1)} aria-label="Later">→</button>
        <button className={btn} onClick={() => zoom(0.5)} aria-label="Zoom in">+</button>
        <button className={btn} onClick={() => zoom(2)} aria-label="Zoom out">−</button>
      </div>
      <div className="flex gap-4 flex-wrap mb-2">
        <LegendSwatch color={C_PLAN} label="Original plan" />
        <LegendSwatch color={C_ACTUAL} label="Actual" />
        <LegendSwatch color={C_PROJ} label="Projected" />
      </div>
      <p className="text-[12px] text-ink-2 mb-1 min-h-[18px]">
        {markerPoint
          ? `${shortDate(marker)}${marker === today ? " (today)" : ""} — ` +
            [
              markerPoint.plan != null && `plan ${markerPoint.plan.toFixed(1)}`,
              markerPoint.actual != null && `actual ${markerPoint.actual.toFixed(1)}`,
              markerPoint.projected != null && `projected ${markerPoint.projected.toFixed(1)}`,
            ].filter(Boolean).join(" · ")
          : "Tap the chart to move the marker"}
      </p>
      <div className="h-[280px] md:h-[460px]">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={visible}
            margin={{ top: 8, right: 8, bottom: 0, left: -22 }}
            onClick={(e) => {
              const label = (e as { activeLabel?: string } | undefined)?.activeLabel;
              if (label) setMarker(String(label));
            }}
          >
            <CartesianGrid stroke="var(--grid)" strokeWidth={1} vertical={false} />
            <XAxis
              dataKey="date"
              ticks={ticks}
              tickFormatter={shortDate}
              tick={{ fill: "var(--muted)", fontSize: 11 }}
              axisLine={{ stroke: "var(--grid)" }}
              tickLine={false}
            />
            <YAxis
              domain={[yMin, yMax]}
              allowDataOverflow
              tickCount={6}
              allowDecimals={false}
              tick={{ fill: "var(--muted)", fontSize: 11 }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              labelFormatter={(l) => shortDate(String(l))}
              formatter={(value, name) => [Number(value).toFixed(1), String(name)]}
            />
            <ReferenceArea y1={40} y2={44} fill="var(--accent)" fillOpacity={0.08} />
            <ReferenceLine
              x={raceDate}
              stroke="var(--ink-2)"
              strokeDasharray="3 3"
              label={{ value: "RACE", position: "insideTopRight", fill: "var(--ink-2)", fontSize: 10 }}
            />
            <ReferenceLine
              x={marker}
              stroke="var(--ink)"
              strokeWidth={1}
              label={{ value: marker === today ? "TODAY" : shortDate(marker), position: "insideTopLeft", fill: "var(--ink)", fontSize: 10 }}
            />
            <Line type="monotone" dataKey="plan" name="Original plan" stroke={C_PLAN} strokeWidth={1.25} dot={false} isAnimationActive={false} />
            <Line type="monotone" dataKey="actual" name="Actual" stroke={C_ACTUAL} strokeWidth={1.25} dot={false} isAnimationActive={false} />
            <Line type="monotone" dataKey="projected" name="Projected" stroke={C_PROJ} strokeWidth={1.25} dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </>
  );
}

function DplusChart({ data }: { data: DplusChartPoint[] }) {
  return (
    <>
      <div className="flex gap-4 flex-wrap mb-2">
        <LegendSwatch color="var(--muted)" label="Planned (weekend)" />
        <LegendSwatch color="var(--accent)" label="Actual (weekend)" />
      </div>
      <div className="h-[280px] md:h-[460px]">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -18 }} barGap={2}>
          <CartesianGrid stroke="var(--grid)" strokeWidth={1} vertical={false} />
          <XAxis dataKey="week" tick={{ fill: "var(--muted)", fontSize: 11 }} axisLine={{ stroke: "var(--grid)" }} tickLine={false} />
          <YAxis tick={{ fill: "var(--muted)", fontSize: 11 }} axisLine={false} tickLine={false} />
          <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: "rgba(255,255,255,0.04)" }} />
          <Bar dataKey="planned" name="Planned" fill="var(--muted)" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false} />
          <Bar dataKey="actual" name="Actual" fill="var(--accent)" radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
      </div>
    </>
  );
}

export function ChartSection({
  ctlData,
  dplusData,
  raceDate,
}: {
  ctlData: CtlChartPoint[];
  dplusData: DplusChartPoint[];
  raceDate: string;
}) {
  const [view, setView] = useState<"ctl" | "dplus">("ctl");
  return (
    <section className="rounded-2xl bg-surface border border-[var(--hairline)] p-4">
      <div className="flex rounded-lg bg-surface-2 p-0.5 mb-3 text-[13px] font-medium">
        <button
          onClick={() => setView("ctl")}
          className={`flex-1 rounded-md py-1.5 ${view === "ctl" ? "bg-surface text-ink" : "text-muted"}`}
        >
          CTL trajectory
        </button>
        <button
          onClick={() => setView("dplus")}
          className={`flex-1 rounded-md py-1.5 ${view === "dplus" ? "bg-surface text-ink" : "text-muted"}`}
        >
          Weekend D+
        </button>
      </div>
      {view === "ctl" ? <CtlChart data={ctlData} raceDate={raceDate} /> : <DplusChart data={dplusData} />}
    </section>
  );
}
