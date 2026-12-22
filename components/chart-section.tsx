"use client";

import { useEffect, useId, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { clampViewport, type Viewport } from "@/lib/chart-viewport";
import { addDays, daysBetween, formatShort, formatWeekday } from "@/lib/dates";
import { useChartGestures } from "./use-chart-gestures";

export type CtlChartPoint = { date: string; plan?: number; actual?: number; projected?: number };
export type ChartWeek = { week: number; start: string; block: string; planned: number; actual: number | null };

type View = "ctl" | "dplus";
type Block = { name: string; from: number; to: number };

const LEFT = 34;
const RIGHT = 10;
const TOP = 24;
const BOTTOM = 24;
const NAV_HEIGHT = 36;
const RANGES: { label: string; days: number | null }[] = [
  { label: "4 wk", days: 28 },
  { label: "8 wk", days: 56 },
  { label: "All", days: null },
];
const HALO = { paintOrder: "stroke", stroke: "var(--surface)", strokeWidth: 4, strokeLinejoin: "round" } as const;

const blockName = (block: string) => block.split(":")[0].trim();
const signed = (n: number, digits: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(digits)}`;

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

function LineKey({ color, dashed }: { color: string; dashed?: boolean }) {
  return (
    <svg width="18" height="4" className="shrink-0" aria-hidden>
      <line x1="0" y1="2" x2="18" y2="2" stroke={color} strokeWidth="2" strokeDasharray={dashed ? "5 3" : undefined} />
    </svg>
  );
}

function BarKey({ color }: { color: string }) {
  return <span className="size-2.5 rounded-[2px] shrink-0" style={{ background: color }} aria-hidden />;
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[12px] text-muted">{label}</p>
      <p className="text-xl font-semibold tabular leading-tight">{value}</p>
    </div>
  );
}

export function ChartSection({
  ctlData,
  weeks,
  raceDate,
  targetCtl,
  today,
}: {
  ctlData: CtlChartPoint[];
  weeks: ChartWeek[];
  raceDate: string;
  targetCtl: number;
  today: string;
}) {
  const origin = ctlData[0].date;
  const dayOf = (date: string) => daysBetween(origin, date);
  const total = dayOf(raceDate);
  const todayDay = Math.min(total, Math.max(0, dayOf(today)));

  const [metric, setMetric] = useState<View>("ctl");
  const [view, setView] = useState<Viewport>({ start: 0, end: total });
  const [marker, setMarker] = useState(todayDay);
  const [plotRef, fullWidth] = useWidth();
  const clipId = useId();

  const width = Math.max(1, fullWidth - LEFT - RIGHT);
  const span = view.end - view.start;
  const perDay = width / span;
  const x = (day: number) => LEFT + (day - view.start) * perDay;

  const { handlers, zoomed, grabbing } = useChartGestures({
    ref: plotRef, left: LEFT, width, total, view, setView, marker, setMarker,
  });

  const points = ctlData.map((p) => ({ ...p, day: dayOf(p.date) }));
  const series = (key: "plan" | "actual" | "projected") =>
    points.flatMap((p) => (p[key] != null ? [{ day: p.day, value: p[key] }] : []));
  const plan = series("plan");
  const actual = series("actual");
  const projected = series("projected");

  // The value scale covers the whole block, so slopes stay comparable while zooming and panning.
  const ctlValues = [...plan, ...actual, ...projected].map((p) => p.value).concat(targetCtl);
  const dplusMax = Math.max(500, ...weeks.flatMap((w) => [w.planned, w.actual ?? 0]));
  const scale =
    metric === "ctl"
      ? { min: Math.floor((Math.min(...ctlValues) - 1) / 5) * 5, max: Math.ceil((Math.max(...ctlValues) + 1) / 5) * 5, step: 5 }
      : { min: 0, max: Math.ceil(dplusMax / 500) * 500, step: 500 };
  if (metric === "ctl" && scale.max - scale.min > 40) scale.step = 10;
  const yTicks: number[] = [];
  for (let v = Math.ceil(scale.min / scale.step) * scale.step; v <= scale.max; v += scale.step) yTicks.push(v);

  const markerDate = addDays(origin, marker);
  const markerPoint = points.find((p) => p.day === marker);
  const markerWeek = weeks.find((w) => marker >= dayOf(w.start) && marker < dayOf(w.start) + 7);

  const blocks: Block[] = [];
  for (const w of weeks) {
    const name = blockName(w.block);
    const from = Math.max(0, dayOf(w.start));
    const last = blocks.at(-1);
    if (last?.name === name) last.to = from + 7;
    else blocks.push({ name, from, to: from + 7 });
  }

  const weekStep = [1, 2, 4, 8].find((n) => n * 7 * perDay >= 54) ?? 8;
  const xTicks = weeks.filter((_, i) => i % weekStep === 0).map((w) => ({ day: dayOf(w.start), label: formatShort(w.start) }));

  const setSpan = (days: number | null) =>
    setView(days == null ? { start: 0, end: total } : clampViewport(marker - days / 2, days, total));
  const goToday = () => {
    setMarker(todayDay);
    setView(clampViewport(todayDay - span / 2, span, total));
  };

  return (
    <section className="rounded-2xl bg-surface border border-[var(--hairline)] p-4">
      <div className="flex rounded-lg bg-page p-1 mb-4 text-[14px] font-medium" role="group" aria-label="Metric">
        {([["ctl", "Fitness (CTL)"], ["dplus", "Weekend D+"]] as const).map(([key, label]) => (
          <button
            key={key}
            aria-pressed={metric === key}
            onClick={() => setMetric(key)}
            className={`flex-1 rounded-md py-2 ${metric === key ? "bg-surface-2 text-ink" : "text-muted"}`}
          >
            {label}
          </button>
        ))}
      </div>

      <Readout
        metric={metric}
        date={markerDate}
        isToday={markerDate === today}
        isRace={markerDate === raceDate}
        point={markerPoint}
        week={markerWeek}
        weekendStarted={markerWeek != null && addDays(markerWeek.start, 5) <= today}
      />

      <div
        ref={plotRef}
        {...handlers}
        tabIndex={0}
        role="group"
        aria-label={`${metric === "ctl" ? "Fitness" : "Weekend climbing"} chart. Arrow keys move the date, plus and minus zoom, 0 shows everything. All values are in the weekly table below.`}
        className={`relative h-[280px] md:h-[420px] -mx-1 mt-3 touch-pan-y select-none rounded-md [-webkit-touch-callout:none] focus-visible:outline-2 focus-visible:outline-accent ${
          grabbing ? "cursor-grabbing" : "cursor-crosshair"
        }`}
      >
        {fullWidth > 0 && (
          <Plot
            clipId={clipId}
            fullWidth={fullWidth}
            plotWidth={width}
            x={x}
            scale={scale}
            yTicks={yTicks}
            xTicks={xTicks}
            blocks={blocks}
            marker={metric === "ctl" ? marker : null}
            today={todayDay}
            race={total}
          >
            {(y, base) =>
              metric === "ctl" ? (
                <FitnessMarks x={x} y={y} base={base} plan={plan} actual={actual} projected={projected} target={targetCtl} right={fullWidth - RIGHT} marker={markerPoint} race={total} />
              ) : (
                <ClimbMarks x={x} y={y} base={base} weeks={weeks} dayOf={dayOf} perDay={perDay} active={markerWeek?.week} />
              )
            }
          </Plot>
        )}
      </div>

      <Navigator line={[...actual, ...projected]} total={total} view={view} setView={setView} />

      <div className="flex items-center gap-2 mt-3">
        {RANGES.map((r) => {
          const active = r.days == null ? !zoomed : Math.abs(span - r.days) < 0.5;
          return (
            <button
              key={r.label}
              aria-pressed={active}
              onClick={() => setSpan(r.days)}
              className={`min-w-14 rounded-lg px-3 py-2 text-[13px] font-medium ${active ? "bg-surface-2 text-ink" : "text-muted"}`}
            >
              {r.label}
            </button>
          );
        })}
        <button
          onClick={goToday}
          disabled={marker === todayDay && todayDay >= view.start && todayDay <= view.end}
          className="ml-auto rounded-lg px-3 py-2 text-[13px] font-medium text-accent disabled:text-muted disabled:opacity-60"
        >
          Go to today
        </button>
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-[12px] text-ink-2">
        {metric === "ctl" ? (
          <>
            <span className="flex items-center gap-1.5"><LineKey color="var(--accent)" />Actual</span>
            <span className="flex items-center gap-1.5"><LineKey color="var(--accent)" dashed />Projected</span>
            <span className="flex items-center gap-1.5"><LineKey color="var(--muted)" />Original plan</span>
          </>
        ) : (
          <>
            <span className="flex items-center gap-1.5"><BarKey color="var(--accent)" />Recorded</span>
            <span className="flex items-center gap-1.5"><BarKey color="var(--planned)" />Planned</span>
          </>
        )}
      </div>
      <p className="text-[12px] text-muted mt-2">
        Pinch to zoom, drag to move, tap a date to read it. When zoomed in, hold then drag to scrub.
      </p>

      <WeeklyTable weeks={weeks} points={points} raceDate={raceDate} />
    </section>
  );
}

function Readout({
  metric, date, isToday, isRace, point, week, weekendStarted,
}: {
  metric: View;
  date: string;
  isToday: boolean;
  isRace: boolean;
  point?: CtlChartPoint;
  week?: ChartWeek;
  weekendStarted: boolean;
}) {
  const fitness = point?.actual ?? point?.projected;
  const gap =
    metric === "ctl"
      ? fitness != null && point?.plan != null ? signed(fitness - point.plan, 1) : "–"
      : week?.actual != null ? signed(week.actual - week.planned, 0) : "–";
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-[13px]">
        <p className="font-medium whitespace-nowrap">
          {metric === "dplus" && week
            ? `${formatShort(week.start)} – ${formatShort(addDays(week.start, 6))}`
            : `${formatWeekday(date)} ${formatShort(date)}`}
          {metric === "ctl" && isToday && <span className="text-accent"> · Today</span>}
          {metric === "ctl" && isRace && <span className="text-accent"> · Race</span>}
        </p>
        {week && <p className="text-muted truncate">Wk {week.week} · {week.block}</p>}
      </div>
      <div className="grid grid-cols-3 gap-2 mt-2">
        {metric === "ctl" ? (
          <>
            <Figure label={point?.actual != null ? "Actual" : "Projected"} value={fitness?.toFixed(1) ?? "–"} />
            <Figure label="Original plan" value={point?.plan?.toFixed(1) ?? "–"} />
          </>
        ) : (
          <>
            <Figure label="Recorded" value={week?.actual != null ? `${week.actual} m` : weekendStarted ? "None" : "–"} />
            <Figure label="Planned" value={week ? `${week.planned} m` : "–"} />
          </>
        )}
        <Figure label="Vs plan" value={gap} />
      </div>
    </div>
  );
}

function Plot({
  clipId, fullWidth, plotWidth, x, scale, yTicks, xTicks, blocks, marker, today, race, children,
}: {
  clipId: string;
  fullWidth: number;
  plotWidth: number;
  x: (day: number) => number;
  scale: { min: number; max: number };
  yTicks: number[];
  xTicks: { day: number; label: string }[];
  blocks: Block[];
  marker: number | null;
  today: number;
  race: number;
  children: (y: (v: number) => number, base: number) => ReactNode;
}) {
  const [ref, height] = useHeight();
  const base = height - BOTTOM;
  const y = (v: number) => base - ((v - scale.min) / (scale.max - scale.min)) * (base - TOP - 8);
  const right = LEFT + plotWidth;
  const inside = (px: number, pad = 0) => px >= LEFT + pad && px <= right - pad;

  return (
    <svg ref={ref} className="block size-full" aria-hidden>
      {height > 0 && (
        <>
          <clipPath id={clipId}>
            <rect x={LEFT} y={0} width={plotWidth} height={height} />
          </clipPath>
          <g clipPath={`url(#${clipId})`}>
            {blocks.map((b, i) => {
              const from = Math.max(LEFT, x(b.from));
              const to = Math.min(right, x(Math.min(b.to, race)));
              if (to <= from) return null;
              return (
                <g key={b.from}>
                  <rect x={from} y={0} width={to - from} height={base} fill="var(--ink)" opacity={i % 2 ? 0.045 : 0} />
                  {to - from > b.name.length * 6.2 + 10 && (
                    <text x={(from + to) / 2} y={14} textAnchor="middle" fontSize={11} fill="var(--muted)">{b.name}</text>
                  )}
                </g>
              );
            })}
          </g>
          {yTicks.map((v) => (
            <g key={v}>
              <line x1={LEFT} x2={right} y1={y(v)} y2={y(v)} stroke="var(--grid)" />
              <text x={LEFT - 6} y={y(v) + 4} textAnchor="end" fontSize={11} fill="var(--muted)" className="tabular">{v.toLocaleString("en-GB", { useGrouping: false })}</text>
            </g>
          ))}
          {xTicks.filter((t) => inside(x(t.day)) && x(t.day) <= fullWidth - 20).map((t) => (
            <text key={t.day} x={x(t.day)} y={height - 7} textAnchor="middle" fontSize={11} fill="var(--muted)">{t.label}</text>
          ))}
          <g clipPath={`url(#${clipId})`}>
            <line x1={x(today)} x2={x(today)} y1={TOP} y2={base} stroke="var(--muted)" strokeDasharray="2 3" />
          </g>
          {marker != null && inside(x(marker)) && <line x1={x(marker)} x2={x(marker)} y1={TOP} y2={base} stroke="var(--ink-2)" />}
          <g clipPath={`url(#${clipId})`}>{children(y, base)}</g>
          {inside(x(today)) && (
            <text x={x(today) + (x(today) > right - 44 ? -5 : 5)} y={base - 6} textAnchor={x(today) > right - 44 ? "end" : "start"} fontSize={11} fill="var(--ink-2)" style={HALO}>Today</text>
          )}
          {x(race) <= right + 1 && (
            <>
              <line x1={x(race)} x2={x(race)} y1={TOP} y2={base} stroke="var(--ink-2)" />
              <text x={x(race) - 5} y={base - 6} textAnchor="end" fontSize={11} fill="var(--ink-2)" style={HALO}>Race</text>
            </>
          )}
        </>
      )}
    </svg>
  );
}

function useHeight() {
  const ref = useRef<SVGSVGElement>(null);
  const [height, setHeight] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => setHeight(entry.contentRect.height));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, height] as const;
}

type Pt = { day: number; value: number };
const path = (pts: Pt[], x: (d: number) => number, y: (v: number) => number) =>
  pts.map((p, i) => `${i ? "L" : "M"}${x(p.day).toFixed(1)},${y(p.value).toFixed(1)}`).join("");

function FitnessMarks({
  x, y, base, plan, actual, projected, target, right, marker, race,
}: {
  x: (d: number) => number;
  y: (v: number) => number;
  base: number;
  plan: Pt[];
  actual: Pt[];
  projected: Pt[];
  target: number;
  right: number;
  marker?: CtlChartPoint & { day: number };
  race: number;
}) {
  const line = { fill: "none", strokeLinejoin: "round", strokeLinecap: "round" } as const;
  const end = projected.at(-1);
  const markerValue = marker?.actual ?? marker?.projected;
  return (
    <>
      <line x1={LEFT} x2={right} y1={y(target)} y2={y(target)} stroke="var(--ink-2)" strokeWidth={1.5} strokeDasharray="6 4" />
      {actual.length > 1 && (
        <path d={`${path(actual, x, y)}L${x(actual.at(-1)!.day)},${base}L${x(actual[0].day)},${base}Z`} fill="var(--accent)" opacity={0.1} />
      )}
      <path d={path(plan, x, y)} {...line} stroke="var(--muted)" strokeWidth={1.5} />
      <path d={path(projected, x, y)} {...line} strokeLinecap="butt" stroke="var(--accent)" strokeWidth={2} strokeDasharray="5 3" />
      <path d={path(actual, x, y)} {...line} stroke="var(--accent)" strokeWidth={2} />
      <text x={LEFT + 6} y={y(target) - 6} fontSize={11} fill="var(--ink-2)" style={HALO}>Race target {target}</text>
      {end && end.day === race && marker?.day !== race && (
        <circle cx={x(end.day) - 4} cy={y(end.value)} r={4} fill="var(--accent)" stroke="var(--surface)" strokeWidth={2} />
      )}
      {marker?.plan != null && <circle cx={x(marker.day)} cy={y(marker.plan)} r={4} fill="var(--muted)" stroke="var(--surface)" strokeWidth={2} />}
      {marker && markerValue != null && <circle cx={x(marker.day)} cy={y(markerValue)} r={5} fill="var(--accent)" stroke="var(--surface)" strokeWidth={2} />}
    </>
  );
}

function ClimbMarks({
  x, y, base, weeks, dayOf, perDay, active,
}: {
  x: (d: number) => number;
  y: (v: number) => number;
  base: number;
  weeks: ChartWeek[];
  dayOf: (date: string) => number;
  perDay: number;
  active?: number;
}) {
  const slot = perDay * 7;
  const wide = Math.min(24, slot * 0.72);
  const narrow = wide / 2;
  const bar = (cx: number, w: number, value: number) => {
    const top = y(value);
    const r = Math.min(4, w / 2, base - top);
    return `M${cx - w / 2},${base}V${top + r}q0,${-r} ${r},${-r}h${w - 2 * r}q${r},0 ${r},${r}V${base}Z`;
  };
  return (
    <>
      {weeks.map((w) => {
        const start = dayOf(w.start);
        const cx = x(start + 3.5);
        return (
          <g key={w.week}>
            {active === w.week && <rect x={x(start)} y={TOP} width={slot} height={base - TOP} fill="var(--ink)" opacity={0.07} />}
            {w.planned > 0 && <path d={bar(cx, wide, w.planned)} fill="var(--planned)" />}
            {w.actual != null && w.actual > 0 && (
              <path d={bar(cx, narrow, w.actual)} fill="var(--accent)" stroke="var(--surface)" strokeWidth={2} paintOrder="stroke" />
            )}
          </g>
        );
      })}
    </>
  );
}

/** Whole block in miniature: shows where the zoomed window sits, and drags it. */
function Navigator({
  line, total, view, setView,
}: {
  line: Pt[];
  total: number;
  view: Viewport;
  setView: (v: Viewport) => void;
}) {
  const [ref, fullWidth] = useWidth();
  const drag = useRef<number | null>(null);
  const width = Math.max(1, fullWidth - LEFT - RIGHT);
  const values = line.map((p) => p.value);
  const min = Math.min(...values);
  const range = Math.max(...values) - min || 1;
  const x = (d: number) => LEFT + (d / total) * width;
  const y = (v: number) => NAV_HEIGHT - 6 - ((v - min) / range) * (NAV_HEIGHT - 12);
  const span = view.end - view.start;

  const dayAt = (e: PointerEvent) =>
    ((e.clientX - e.currentTarget.getBoundingClientRect().left - LEFT) / width) * total;
  const onPointerDown = (e: PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const day = dayAt(e);
    const grab = day >= view.start && day <= view.end ? day - view.start : span / 2;
    drag.current = grab;
    setView(clampViewport(day - grab, span, total));
  };
  const onPointerMove = (e: PointerEvent) => {
    if (drag.current != null) setView(clampViewport(dayAt(e) - drag.current, span, total));
  };
  const stop = () => { drag.current = null; };

  return (
    <div
      ref={ref}
      data-testid="chart-navigator"
      className="-mx-1 py-1 touch-pan-y select-none cursor-grab"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={stop}
      onPointerCancel={stop}
      aria-hidden
    >
      <svg className="block w-full" height={NAV_HEIGHT}>
        {fullWidth > 0 && (
          <>
            <rect x={LEFT} width={width} height={NAV_HEIGHT} rx={6} fill="var(--page)" />
            <rect x={x(view.start)} width={(span / total) * width} height={NAV_HEIGHT} rx={6} fill="var(--accent)" opacity={0.22} />
            <path d={path(line, x, y)} fill="none" stroke="var(--ink-2)" strokeWidth={1.5} strokeLinejoin="round" />
          </>
        )}
      </svg>
    </div>
  );
}

function WeeklyTable({ weeks, points, raceDate }: { weeks: ChartWeek[]; points: CtlChartPoint[]; raceDate: string }) {
  const byDate = new Map(points.map((p) => [p.date, p]));
  return (
    <details className="mt-3 border-t border-[var(--hairline)] pt-3 text-[13px]">
      <summary className="cursor-pointer text-ink-2">Weekly numbers</summary>
      <div className="overflow-x-auto mt-2">
        <table className="w-full tabular text-right">
          <thead className="text-[12px] text-muted">
            <tr>
              <th className="text-left font-normal py-1">Week of</th>
              <th className="font-normal px-2">CTL</th>
              <th className="font-normal px-2">Plan</th>
              <th className="font-normal px-2">D+</th>
              <th className="font-normal pl-2">Plan</th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((w) => {
              const weekEnd = addDays(w.start, 6);
              const p = byDate.get(weekEnd < raceDate ? weekEnd : raceDate);
              const projected = p?.actual == null && p?.projected != null;
              return (
                <tr key={w.week} className="border-t border-[var(--hairline)]">
                  <th scope="row" className="text-left font-normal py-1.5">{formatShort(w.start)}</th>
                  <td className={`px-2 ${projected ? "text-ink-2" : ""}`}>{(p?.actual ?? p?.projected)?.toFixed(1) ?? "–"}{projected && "*"}</td>
                  <td className="px-2 text-muted">{p?.plan?.toFixed(1) ?? "–"}</td>
                  <td className="px-2">{w.actual ?? "–"}</td>
                  <td className="pl-2 text-muted">{w.planned}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-[12px] text-muted mt-2">CTL at the end of each week, * projected. D+ is Saturday and Sunday, in metres.</p>
    </details>
  );
}
