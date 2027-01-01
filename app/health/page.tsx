import Link from "next/link";
import { EffectsCard } from "@/components/effects-card";
import { MetricCard, SleepWindow } from "@/components/health-charts";
import { WeeklyReview } from "@/components/weekly-review";
import { authEnabled } from "@/lib/auth";
import { parseCheckIn } from "@/lib/checkin";
import { addDays, formatShort, todayIso } from "@/lib/dates";
import { garminConfigured, getHealthDays } from "@/lib/garmin";
import { METRICS, headline, readMetric, withOvernight } from "@/lib/health";
import { factorEffects, nightFactors } from "@/lib/factors";
import { getActivityTimes, getWellness } from "@/lib/icu";
import { weeklyReview } from "@/lib/review";

export const dynamic = "force-dynamic";

const BASELINE_DAYS = 90;
const YEAR = 365;
const RANGES = [28, 90];

function Notice({ text }: { text: string }) {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">Health</h1>
      <p className="rounded-2xl bg-surface border border-[var(--hairline)] p-4 text-[13px] text-ink-2">{text}</p>
    </div>
  );
}

export default async function HealthPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  if (!garminConfigured()) return <Notice text="Add GARMIN_PERSONAL_API_KEY in Railway to see health trends." />;
  if (!authEnabled()) return <Notice text="Add APP_PASSWORD in Railway first. Health data is never shown on an open link." />;

  const asked = Number((await searchParams).days);
  const range = RANGES.includes(asked) ? asked : RANGES[0];
  const today = todayIso();
  let data: Awaited<ReturnType<typeof getHealthDays>>;
  let wellness: Awaited<ReturnType<typeof getWellness>>;
  let activities: Awaited<ReturnType<typeof getActivityTimes>>;
  const weekStart = addDays(today, -6);
  try {
    [data, wellness, activities] = await Promise.all([
      getHealthDays(today, BASELINE_DAYS),
      getWellness(addDays(today, -YEAR), today),
      getActivityTimes(addDays(today, -YEAR), today),
    ]);
  } catch (e) {
    console.error(e);
    return <Notice text={e instanceof Error ? e.message : "Garmin is unreachable."} />;
  }
  const { days, missing } = data;
  const nightly = withOvernight(wellness ?? [], days);
  const shown = days.slice(-range);
  const top = headline(days, today);
  const load = (inWeek: boolean) =>
    (activities ?? [])
      .filter((a) => {
        const date = a.start_date_local.slice(0, 10);
        return inWeek ? date >= weekStart : date < weekStart && date >= addDays(today, -13);
      })
      .reduce((sum, a) => sum + (a.icu_training_load ?? 0), 0);
  const fitness = [...(wellness ?? [])].sort((a, b) => a.id.localeCompare(b.id)).findLast((w) => w.ctl != null && w.atl != null);
  const checkIns = new Map((wellness ?? []).flatMap((w) => { const c = parseCheckIn(w.comments); return c ? [[w.id, c] as const] : []; }));
  const nights = nightFactors({ dates: Array.from({ length: YEAR }, (_, i) => addDays(today, i + 1 - YEAR)), activities: activities ?? [], days, checkIns });
  const effects = factorEffects(nights, new Map(nightly.flatMap((w) => (w.hrv == null ? [] : [[w.id, w.hrv] as const]))));
  const review = weeklyReview({
    days,
    checkIns: [...checkIns].filter(([date]) => date >= weekStart).map(([, c]) => c),
    nights: nights.slice(-7),
    loadNow: load(true),
    loadBefore: load(false),
    tsb: fitness ? fitness.ctl! - fitness.atl! : null,
  });
  const cell = (v: number | null, decimals: number) => (v == null ? "–" : v.toFixed(decimals));

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Health</h1>
        <nav aria-label="Range" className="flex rounded-xl bg-surface border border-[var(--hairline)] p-0.5 text-[13px]">
          {RANGES.map((r) => (
            <Link
              key={r}
              href={`/health?days=${r}`}
              aria-current={r === range ? "page" : undefined}
              className={`rounded-[10px] px-3 py-1.5 ${r === range ? "bg-surface-2 font-semibold" : "text-muted"}`}
            >
              {r} days
            </Link>
          ))}
        </nav>
      </header>

      <section className="rounded-2xl bg-surface border border-[var(--hairline)] p-4">
        <p className="text-lg font-semibold leading-tight">
          {top.alert && <span aria-hidden className="inline-block size-2.5 rounded-full bg-warn mr-2 align-middle" />}
          {top.title}
        </p>
        <p className="text-[13px] text-ink-2 mt-1">{top.detail}</p>
        {missing.length > 0 && <p className="text-[13px] text-ink-2 mt-1">Garmin did not return: {missing.join(", ")}.</p>}
      </section>

      <WeeklyReview review={review} />
      <EffectsCard effects={effects} />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {METRICS.map((def) => (
          <MetricCard key={def.key} def={def} reading={readMetric(days, def)} days={shown} />
        ))}
      </div>
      <SleepWindow days={shown} />
      <p className="text-[12px] text-muted">Shaded band: your usual range, the average of the last 90 days plus or minus one standard deviation.</p>

      <Link href="/health/long-term" className="block rounded-2xl bg-surface border border-[var(--hairline)] p-4 text-[13px] font-semibold text-accent">
        Long term: VO2 max, weight, blood tests
      </Link>

      <details className="rounded-2xl bg-surface border border-[var(--hairline)] p-4">
        <summary className="text-[13px] font-semibold cursor-pointer">All numbers</summary>
        <div className="overflow-x-auto mt-3">
          <table className="w-full text-[12px] tabular text-right">
            <thead className="text-muted">
              <tr>
                <th className="text-left font-medium pr-3 py-1">Date</th>
                {METRICS.map((m) => (
                  <th key={m.key} className="font-medium pl-3 whitespace-nowrap">{m.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...shown].reverse().map((d) => (
                <tr key={d.date} className="border-t border-[var(--hairline)]">
                  <th scope="row" className="text-left font-normal text-ink-2 pr-3 py-1 whitespace-nowrap">{formatShort(d.date)}</th>
                  {METRICS.map((m) => (
                    <td key={m.key} className="pl-3">{cell(d[m.key], m.decimals)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
