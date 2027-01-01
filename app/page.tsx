import { ActivityLine } from "@/components/activity-line";
import { ChangedNotice } from "@/components/changed-notice";
import { CheckInCard } from "@/components/check-in";
import { GenerateBriefingButton } from "@/components/generate-briefing-button";
import { MorningBriefingCard } from "@/components/morning-briefing-card";
import { SessionCard } from "@/components/session-card";
import { StatusStrip } from "@/components/status-strip";
import { VerdictCard } from "@/components/verdict-card";
import { loadBriefing, loadCurrentPlan } from "@/lib/data";
import { formatShort } from "@/lib/dates";
import { clock } from "@/lib/health";
import { icuConfigured, type Wellness } from "@/lib/icu";
import { plannedLoadFor, weekFor } from "@/lib/plan-utils";
import { loadToday } from "@/lib/today";

export const dynamic = "force-dynamic";

function latestWithData(wellness: Wellness[], field: keyof Wellness): Wellness | null {
  return [...wellness].reverse().find((w) => w[field] != null) ?? null;
}

export default async function TodayPage() {
  const { today, showHealth, garminDown, wellness: sorted, entry: todayEntry, garmin, checkIn, verdict, lastNight, activities, session, changed } = await loadToday();
  const plan = loadCurrentPlan();
  const briefing = loadBriefing();
  const todaysBriefing = briefing?.date === today ? briefing : null;
  const week = weekFor(plan, today);
  const plannedLoad = plannedLoadFor(plan, today);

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
          <VerdictCard verdict={verdict} metrics={metrics} lastNight={lastNight} warning={garminDown ? "Garmin is not answering. HRV and RHR come from intervals.icu and may be a daytime snapshot, and breathing is not counted. If HRV is low, keep it easy. Reload in a minute." : null}>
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
        <div className="order-2 md:order-none space-y-4">
          {changed && <ChangedNotice changed={changed} />}
          {session ? (
            <SessionCard session={session} />
          ) : (
            <section className="rounded-2xl bg-surface border border-[var(--hairline)] p-4">
              <h2 className="text-lg font-semibold">{plannedLoad === 0 || changed ? "Rest day" : "No session planned"}</h2>
              <p className="text-[13px] text-ink-2 mt-1">
                {plannedLoad === 0 || changed ? "Full rest. Recovery is training." : "No session file for today yet."}
              </p>
            </section>
          )}
          {activities.length > 0 && (
            <section className="rounded-2xl bg-surface border border-[var(--hairline)] p-4 space-y-2">
              <h2 className="text-[11px] uppercase tracking-wide text-muted font-semibold">Done today</h2>
              {activities.map((a) => <ActivityLine key={a.id} activity={a} />)}
            </section>
          )}
        </div>
      </div>

      {!icuConfigured() && (
        <p className="text-[12px] text-muted text-center">
          intervals.icu not connected. Set ICU_API_KEY and ICU_ATHLETE_ID.
        </p>
      )}
    </div>
  );
}
