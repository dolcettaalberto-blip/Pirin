import { CheckInCard } from "@/components/check-in";
import { GenerateBriefingButton } from "@/components/generate-briefing-button";
import { MorningBriefingCard } from "@/components/morning-briefing-card";
import { SessionCard } from "@/components/session-card";
import { StatusStrip } from "@/components/status-strip";
import { VerdictCard } from "@/components/verdict-card";
import { authEnabled } from "@/lib/auth";
import { parseCheckIn } from "@/lib/checkin";
import { loadBriefing, loadCurrentPlan, loadSession } from "@/lib/data";
import { addDays, formatShort, todayIso } from "@/lib/dates";
import { garminConfigured, getHealthDays } from "@/lib/garmin";
import { METRICS, clock, readMetric, type HealthDay, type MetricKey } from "@/lib/health";
import { getWellness, icuConfigured, type Wellness } from "@/lib/icu";
import { plannedLoadFor, weekFor } from "@/lib/plan-utils";
import { computeReadiness } from "@/lib/readiness";
import { computeVerdict } from "@/lib/verdict";

export const dynamic = "force-dynamic";

function latestWithData(wellness: Wellness[], field: keyof Wellness): Wellness | null {
  return [...wellness].reverse().find((w) => w[field] != null) ?? null;
}

export default async function TodayPage() {
  const today = todayIso();
  const plan = loadCurrentPlan();
  const session = loadSession(today);
  const briefing = loadBriefing();
  const todaysBriefing = briefing?.date === today ? briefing : null;
  const week = weekFor(plan, today);
  const plannedLoad = plannedLoadFor(plan, today);

  const showHealth = authEnabled();
  const [icu, garmin] = await Promise.all([
    getWellness(addDays(today, -45), today),
    // Garmin only adds caution, so the page still works when it is down.
    showHealth && garminConfigured()
      ? getHealthDays(today, 90).then((r) => r.days).catch((e) => (console.error(e), [] as HealthDay[]))
      : ([] as HealthDay[]),
  ]);
  const wellness = icu ?? [];
  const sorted = [...wellness].sort((a, b) => a.id.localeCompare(b.id));
  const todayEntry = sorted.find((w) => w.id === today) ?? null;
  const prevEntry = [...sorted].reverse().find((w) => w.id < today && w.hrv != null) ?? null;
  const rhrHistory = sorted.filter((w) => w.id < today && w.restingHR != null).map((w) => w.restingHR as number);
  const rhrBaseline = rhrHistory.length >= 7 ? rhrHistory.reduce((a, b) => a + b, 0) / rhrHistory.length : null;

  const readiness = computeReadiness({
    hrv: todayEntry?.hrv ?? null,
    restingHR: todayEntry?.restingHR ?? null,
    sleepSecs: todayEntry?.sleepSecs ?? null,
    prevHrv: prevEntry?.hrv ?? null,
    rhrBaseline,
  });

  const reading = (key: MetricKey) => (garmin.length ? readMetric(garmin, METRICS.find((m) => m.key === key)!) : null);
  const checkIn = showHealth ? parseCheckIn(todayEntry?.comments) : null;
  const verdict = computeVerdict({ readiness, today, hrv: reading("hrv"), breathing: reading("breathing"), checkIn });
  const night = garmin.at(-1);
  const sleepMins = todayEntry?.sleepSecs != null ? Math.round(todayEntry.sleepSecs / 60) : null;
  const metrics = [
    { label: "HRV", value: todayEntry?.hrv?.toString() ?? "–" },
    { label: "RHR", value: todayEntry?.restingHR?.toString() ?? "–" },
    { label: "Sleep", value: sleepMins != null ? `${Math.floor(sleepMins / 60)}h${String(sleepMins % 60).padStart(2, "0")}` : "–" },
    ...(garmin.length
      ? [
          { label: "Breathing", value: night?.breathing?.toString() ?? "–" },
          { label: "Bed", value: night?.bed != null ? clock(night.bed) : "–" },
          { label: "Battery peak", value: night?.battery?.toString() ?? "–" },
        ]
      : []),
  ];

  const latestCtl = latestWithData(sorted, "ctl");
  const spark = sorted
    .filter((w) => w.ctl != null)
    .slice(-7)
    .map((w) => w.ctl as number);

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-xl font-bold">Today</h1>
        <p className="text-[13px] text-muted truncate">
          {formatShort(today)}
          {week && <> · Wk {week.week} {week.block}</>}
        </p>
      </header>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:items-start">
        <div className="contents md:block md:space-y-4">
          <VerdictCard verdict={verdict} metrics={metrics}>
            {todaysBriefing ? (
              <MorningBriefingCard briefing={todaysBriefing} />
            ) : (
              <p className="text-[13px] text-ink-2">No coach's note yet today.</p>
            )}
            <GenerateBriefingButton hasToday={Boolean(todaysBriefing)} />
          </VerdictCard>
          {showHealth && icuConfigured() && <CheckInCard current={checkIn} />}
          <div className="order-3 md:order-none">
            <StatusStrip ctl={latestCtl?.ctl ?? null} atl={latestWithData(sorted, "atl")?.atl ?? null} spark={spark} />
          </div>
        </div>
        <div className="order-2 md:order-none">
          {session ? (
            <SessionCard session={session} />
          ) : (
            <section className="rounded-2xl bg-surface border border-[var(--hairline)] p-4">
              <h2 className="text-lg font-semibold">{plannedLoad === 0 ? "Rest day" : "No session planned"}</h2>
              <p className="text-[13px] text-ink-2 mt-1">
                {plannedLoad === 0 ? "Full rest — recovery is training." : "No session file for today yet."}
              </p>
            </section>
          )}
        </div>
      </div>

      {!icuConfigured() && (
        <p className="text-[12px] text-muted text-center">
          intervals.icu not connected — set ICU_API_KEY and ICU_ATHLETE_ID.
        </p>
      )}
    </div>
  );
}
