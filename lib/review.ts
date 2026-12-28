import { TAGS, type CheckIn } from "./checkin";
import type { NightFactors } from "./factors";
import { METRICS, readMetric, type HealthDay, type MetricKey } from "./health";

export type Change = { label: string; unit: string; decimals: number; now: number; before: number | null; off: number };
export type Review = { changes: Change[]; logged: string[]; cause: string; action: string };

const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);

/** Last 7 days against the 7 before, with the simplest explanation the data supports. */
export function weeklyReview(args: {
  days: HealthDay[];
  checkIns: CheckIn[];
  /** The same 7 mornings, with what the watch saw the evening before. */
  nights?: NightFactors[];
  loadNow: number;
  loadBefore: number;
  tsb: number | null;
}): Review {
  const { days, checkIns, nights = [], loadNow, loadBefore, tsb } = args;
  const last = days.slice(-7);
  const before = days.slice(-14, -7);
  const values = (list: HealthDay[], key: MetricKey) => list.map((d) => d[key]).filter((v): v is number => v != null);
  const off = {} as Record<MetricKey, number>;
  const changes: Change[] = [];
  for (const m of METRICS) {
    const { usual } = readMetric(days, m);
    const now = values(last, m.key);
    off[m.key] = usual
      ? now.filter((v) => (m.concern === "low" ? +v.toFixed(m.decimals) < usual.low : +v.toFixed(m.decimals) > usual.high)).length
      : 0;
    const avg = mean(now);
    if (avg != null)
      changes.push({ label: m.label, unit: m.unit, decimals: m.decimals, now: avg, before: mean(values(before, m.key)), off: off[m.key] });
  }
  changes.push({ label: "Training load", unit: "", decimals: 0, now: loadNow, before: loadBefore, off: 0 });

  const count = (t: (typeof TAGS)[number]) => checkIns.filter((c) => c.tags.includes(t)).length;
  const seen = (k: NightFactors["keys"][number]) => nights.filter((n) => n.keys.includes(k)).length;
  const logged = [
    ...TAGS.filter((t) => count(t) > 0).map((t) => `${t} ${count(t)}x`),
    ...([["late hard sport", seen("lateHard")], ["late easy sport", seen("lateEasy")], ["late night", seen("lateBed")]] as const)
      .filter(([, n]) => n > 0)
      .map(([label, n]) => `${label} ${n}x`),
  ];
  const strained = off.hrv >= 2 || off.rhr >= 2;

  const say = (cause: string, action: string): Review => ({ changes, logged, cause, action });
  if (count("fever") > 0)
    return say("You logged a fever this week.", "No training until a full day without fever or aches. See a doctor if it lasts more than three days.");
  if (off.hrv >= 2 && off.breathing >= 2 && count("alcohol") > 0)
    return say(
      `HRV was low on ${off.hrv} nights and breathing high on ${off.breathing}. Alcohol, which you logged, and illness can both do this.`,
      "Two evenings without alcohol will tell them apart: if both recover it was the alcohol, if not, treat it as illness."
    );
  if (off.hrv >= 2 && off.breathing >= 2)
    return say(
      `HRV was low on ${off.hrv} nights and breathing high on ${off.breathing}. Together they point to illness more than training.`,
      "Keep every session easy until both are back in range two nights running. See a doctor if a cough or other symptoms continue."
    );
  if (strained && count("alcohol") >= 2)
    return say("Recovery dipped in a week with alcohol on two or more days.", "Try the next 7 days without it and compare.");
  if (strained && seen("lateHard") > 0)
    return say("Recovery dipped in a week with hard sport ending after 21:00.", "Move hard sessions earlier, or keep evenings easy.");
  if (strained && seen("lateBed") >= 2)
    return say("Recovery dipped in a week with two or more late nights.", "Go to bed at your usual time for the next three nights and compare.");
  if (strained && count("travel") >= 2)
    return say("Recovery dipped in a week with travel.", "Keep the first two days at home easy.");
  if (strained && tsb != null && tsb < -10)
    return say(`Fatigue is running ahead of fitness (TSB ${Math.round(tsb)}).`, "Make the next hard session an easy one.");
  if (off.sleepH >= 2)
    return say(`Sleep was short on ${off.sleepH} nights.`, "Go to bed 30 minutes earlier on the next three nights.");
  if (strained)
    return say("Recovery dipped without a clear cause in the data.", "Log a check-in each morning this week, so the next dip can be explained.");
  return say("Nothing stands out: most nights were in your usual range.", "Train as planned.");
}
