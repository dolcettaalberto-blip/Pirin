import { addDays } from "./dates";

type Json = Record<string, unknown>;

export type HealthDay = {
  date: string;
  hrv: number | null;
  rhr: number | null;
  breathing: number | null;
  sleepH: number | null;
  battery: number | null;
  stress: number | null;
  /** Hours relative to midnight: 23:30 is -0.5, 07:30 is 7.5. */
  bed: number | null;
  wake: number | null;
};

export type MetricKey = "hrv" | "rhr" | "breathing" | "sleepH" | "battery" | "stress";

export type MetricDef = {
  key: MetricKey;
  label: string;
  unit: string;
  hint: string;
  decimals: number;
  /** Which side of the usual range deserves attention. */
  concern: "low" | "high";
  overnight: boolean;
};

export const METRICS: MetricDef[] = [
  { key: "hrv", label: "HRV", unit: "ms", hint: "Overnight average", decimals: 0, concern: "low", overnight: true },
  { key: "rhr", label: "Resting HR", unit: "bpm", hint: "Daily", decimals: 0, concern: "high", overnight: true },
  { key: "breathing", label: "Breathing", unit: "/min", hint: "Asleep, average", decimals: 1, concern: "high", overnight: true },
  { key: "sleepH", label: "Sleep", unit: "h", hint: "Time asleep", decimals: 1, concern: "low", overnight: false },
  { key: "battery", label: "Body Battery", unit: "", hint: "Daily peak", decimals: 0, concern: "low", overnight: false },
  { key: "stress", label: "Stress", unit: "", hint: "Daily average, full days only", decimals: 0, concern: "high", overnight: false },
];

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const obj = (v: unknown) => (v && typeof v === "object" ? (v as Json) : {});
/** Garmin uses 0 and negative values for "not measured" on these metrics. */
const pos = (v: unknown) => {
  const n = num(v);
  return n != null && n > 0 ? n : null;
};

function hoursFromMidnight(v: unknown, date: string): number | null {
  const ms = typeof v === "number" ? v : typeof v === "string" ? Date.parse(v.slice(0, 19).replace(" ", "T") + "Z") : NaN;
  return Number.isFinite(ms) ? (ms - Date.parse(`${date}T00:00:00Z`)) / 3_600_000 : null;
}

export function mergeHealth(args: {
  oldest: string;
  today: string;
  sleep: Json[];
  hrv: Json[];
  summaries: Json[];
}): HealthDay[] {
  const index = (rows: Json[]) => new Map(rows.map((r) => [String(r.calendarDate), r]));
  const sleep = index(args.sleep);
  const hrv = index(args.hrv);
  const summaries = index(args.summaries);
  const days: HealthDay[] = [];
  for (let date = args.oldest; date <= args.today; date = addDays(date, 1)) {
    const s = sleep.get(date) ?? {};
    const d = summaries.get(date) ?? {};
    const secs = pos(s.sleepTimeSeconds);
    days.push({
      date,
      hrv: pos(hrv.get(date)?.lastNightAvg),
      rhr: pos(obj(d.heartRate).restingValue),
      breathing: pos(s.averageRespirationValue),
      sleepH: secs == null ? null : secs / 3600,
      battery: pos(obj(d.bodyBattery).maxValue),
      stress: date === args.today ? null : pos(obj(d.stress).avgLevel),
      bed: secs == null ? null : hoursFromMidnight(s.sleepStartTimestampLocal, date),
      wake: secs == null ? null : hoursFromMidnight(s.sleepEndTimestampLocal, date),
    });
  }
  return days;
}

/**
 * Put Garmin's overnight HRV and daily resting HR over the intervals.icu values.
 * intervals.icu also syncs Health Snapshots into the same two fields, so a
 * daytime reading can replace the night there. Once Garmin has returned a
 * metric, a night it did not measure stays empty rather than using that value.
 */
export function withOvernight<T extends { id: string; hrv: number | null; restingHR: number | null }>(
  rows: T[],
  days: HealthDay[]
): T[] {
  const byDate = new Map(days.map((d) => [d.date, d]));
  const hasHrv = days.some((d) => d.hrv != null);
  const hasRhr = days.some((d) => d.rhr != null);
  return rows.map((row) => {
    const day = byDate.get(row.id);
    if (!day) return row;
    return { ...row, hrv: hasHrv ? day.hrv : row.hrv, restingHR: hasRhr ? day.rhr : row.restingHR };
  });
}

export type Reading = {
  latest: { date: string; value: number } | null;
  /** Mean ± 1 SD of the days before the latest reading; null until there are 14. */
  usual: { low: number; high: number } | null;
  status: "usual" | "concern" | "better" | "unknown";
};

export function readMetric(days: HealthDay[], def: MetricDef): Reading {
  const points = days.flatMap((d) => (d[def.key] == null ? [] : [{ date: d.date, value: d[def.key] as number }]));
  const latest = points.at(-1) ?? null;
  const prior = points.slice(0, -1).map((p) => p.value);
  if (!latest || prior.length < 14) return { latest, usual: null, status: "unknown" };
  const mean = prior.reduce((a, b) => a + b, 0) / prior.length;
  const sd = Math.sqrt(prior.reduce((a, b) => a + (b - mean) ** 2, 0) / (prior.length - 1));
  // Compare at the precision shown, so the label never contradicts the number beside it.
  const r = (n: number) => +n.toFixed(def.decimals);
  const usual = { low: r(mean - sd), high: r(mean + sd) };
  const v = r(latest.value);
  const side = v < usual.low ? "low" : v > usual.high ? "high" : null;
  return { latest, usual, status: side == null ? "usual" : side === def.concern ? "concern" : "better" };
}

export function headline(days: HealthDay[], today: string): { title: string; detail: string; alert: boolean } {
  const read = METRICS.filter((m) => m.overnight).map((m) => ({ m, r: readMetric(days, m) }));
  const fresh = read.filter(({ r }) => r.latest?.date === today && r.status !== "unknown");
  if (fresh.length === 0) return { title: "Waiting for last night", detail: "Sync the watch to update.", alert: false };
  const off = fresh.filter(({ r }) => r.status === "concern").map(({ m }) => m.label);
  if (off.length === 0)
    return { title: "Within your usual range", detail: `${fresh.map(({ m }) => m.label).join(", ")} checked.`, alert: false };
  return {
    title: `${off.length} of ${fresh.length} recovery signals off`,
    detail: `Outside your 90-day usual: ${off.join(", ")}.`,
    alert: true,
  };
}

/** Hours from midnight to a wall-clock time. */
export const clock = (h: number) => {
  const mins = ((Math.round(h * 60) % 1440) + 1440) % 1440;
  return `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
};
