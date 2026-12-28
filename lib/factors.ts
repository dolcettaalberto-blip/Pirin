import type { CheckIn } from "./checkin";
import { addDays } from "./dates";
import type { HealthDay } from "./health";

export type TimedActivity = {
  type: string | null;
  start_date_local: string;
  elapsed_time?: number | null;
  moving_time: number | null;
  icu_training_load: number | null;
};

export const FACTORS = {
  lateHard: { label: "Late hard sport", hint: "load 50+, ended after 21:00" },
  lateEasy: { label: "Late easy sport", hint: "load under 50, ended after 21:00" },
  lateBed: { label: "Late night", hint: "in bed 1h+ after your average" },
  alcohol: { label: "Alcohol", hint: "from check-ins" },
  lateMeal: { label: "Late-night meal", hint: "from check-ins" },
} as const;
export type FactorKey = keyof typeof FACTORS;
export type NightFactors = { date: string; keys: FactorKey[]; detail: string[] };
export type Effect = { key: FactorKey; nights: number; hrv: number | null; verdict: "clear" | "early" | "none" | "few" };

const LATE_HOUR = 21;
const HARD_LOAD = 50;
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const hhmm = (h: number) => {
  const m = Math.round(h * 60) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

/** What came before each night, read from the watch and the check-ins. A date is the morning after. */
export function nightFactors(args: {
  dates: string[];
  activities: TimedActivity[];
  days: HealthDay[];
  checkIns: Map<string, CheckIn>;
}): NightFactors[] {
  const late = new Map<string, { end: number; load: number }>();
  for (const a of args.activities) {
    const load = a.icu_training_load ?? 0;
    if (!/run/i.test(a.type ?? "") && load < 20) continue; // walks and commutes
    const date = a.start_date_local.slice(0, 10);
    const [h, m] = a.start_date_local.slice(11, 16).split(":").map(Number);
    const end = h + m / 60 + (a.elapsed_time ?? a.moving_time ?? 0) / 3600;
    if (end < LATE_HOUR) continue;
    const morning = addDays(date, 1);
    const seen = late.get(morning);
    late.set(morning, { end: Math.max(end, seen?.end ?? 0), load: load + (seen?.load ?? 0) });
  }
  const beds = new Map(args.days.flatMap((d) => (d.bed == null ? [] : [[d.date, d.bed] as const])));
  const usualBed = beds.size >= 14 ? mean([...beds.values()]) : null;

  return args.dates.map((date) => {
    const keys: FactorKey[] = [];
    const detail: string[] = [];
    const add = (key: FactorKey, text: string) => { keys.push(key); detail.push(text); };
    const sport = late.get(date);
    if (sport)
      add(sport.load >= HARD_LOAD ? "lateHard" : "lateEasy", `${sport.load >= HARD_LOAD ? "hard" : "easy"} sport until ${hhmm(sport.end)}`);
    const bed = beds.get(date);
    if (bed != null && usualBed != null && bed > usualBed + 1) add("lateBed", `bed at ${hhmm(bed + 24)}`);
    const tags = args.checkIns.get(date)?.tags ?? [];
    if (tags.includes("alcohol")) add("alcohol", "alcohol");
    if (tags.includes("late meal")) add("lateMeal", "late-night meal");
    return { date, keys, detail };
  });
}

/** Next-morning HRV after each factor, against the 28 days before it. */
export function factorEffects(nights: NightFactors[], hrv: Map<string, number>): Effect[] {
  const change = (date: string): number | null => {
    const now = hrv.get(date);
    const before = Array.from({ length: 28 }, (_, i) => hrv.get(addDays(date, -1 - i))).filter((v): v is number => v != null);
    return now == null || before.length < 14 ? null : now - mean(before);
  };
  return (Object.keys(FACTORS) as FactorKey[]).map((key) => {
    const v = nights.filter((n) => n.keys.includes(key)).flatMap((n) => change(n.date) ?? []);
    if (v.length < 5) return { key, nights: v.length, hrv: null, verdict: "few" };
    const m = mean(v);
    const se = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1) / v.length);
    const stands = Math.abs(m) > 2 * se && Math.abs(m) >= 2;
    return { key, nights: v.length, hrv: m, verdict: !stands ? "none" : v.length >= 10 ? "clear" : "early" };
  });
}
