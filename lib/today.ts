import "server-only";
import { adjustSession, trainedToday } from "./adjust";
import { authEnabled } from "./auth";
import { parseCheckIn } from "./checkin";
import { loadSession } from "./data";
import { addDays, todayIso } from "./dates";
import { nightFactors } from "./factors";
import { garminConfigured, getHealthDays } from "./garmin";
import { METRICS, readMetric, type HealthDay, type MetricKey } from "./health";
import { getActivities, getWellness } from "./icu";
import { computeReadiness } from "./readiness";
import { computeVerdict } from "./verdict";

const GARMIN_WAIT = 6_000;

/** Never holds the page up: a slow read carries on in the background and is ready for the next load. */
async function garminHistory(today: string): Promise<HealthDay[]> {
  const read = getHealthDays(today, 90).then((r) => r.days).catch((e) => (console.error(e), [] as HealthDay[]));
  const giveUp = new Promise<HealthDay[]>((resolve) => setTimeout(() => resolve([]), GARMIN_WAIT));
  return Promise.race([read, giveUp]);
}

/** Today's verdict and the session it leads to. Every screen and the watch button read this. */
export async function loadToday() {
  const today = todayIso();
  const showHealth = authEnabled();
  const useGarmin = showHealth && garminConfigured();
  const [icu, acts, garmin] = await Promise.all([
    getWellness(addDays(today, -45), today),
    // Yesterday too: a late session shapes last night.
    getActivities(addDays(today, -1), today),
    // Garmin only adds caution, so the app still works when it is down.
    useGarmin ? garminHistory(today) : ([] as HealthDay[]),
  ]);
  const wellness = [...(icu ?? [])].sort((a, b) => a.id.localeCompare(b.id));
  const entry = wellness.find((w) => w.id === today) ?? null;
  const prev = wellness.findLast((w) => w.id < today && w.hrv != null) ?? null;
  const rhrHistory = wellness.filter((w) => w.id < today && w.restingHR != null).map((w) => w.restingHR as number);
  const readiness = computeReadiness({
    hrv: entry?.hrv ?? null,
    restingHR: entry?.restingHR ?? null,
    sleepSecs: entry?.sleepSecs ?? null,
    prevHrv: prev?.hrv ?? null,
    rhrBaseline: rhrHistory.length >= 7 ? rhrHistory.reduce((a, b) => a + b, 0) / rhrHistory.length : null,
  });
  const reading = (key: MetricKey) => (garmin.length ? readMetric(garmin, METRICS.find((m) => m.key === key)!) : null);
  const checkIn = showHealth ? parseCheckIn(entry?.comments) : null;
  const verdict = computeVerdict({ readiness, today, hrv: reading("hrv"), breathing: reading("breathing"), checkIn });
  const activities = (acts ?? []).filter((a) => a.start_date_local.slice(0, 10) === today);
  const [lastNight] = nightFactors({
    dates: [today],
    activities: acts ?? [],
    days: garmin,
    checkIns: new Map(checkIn ? [[today, checkIn]] : []),
  });
  const { session, changed } = adjustSession(loadSession(today), verdict, trainedToday(activities));
  return { today, showHealth, garminDown: useGarmin && garmin.length === 0, wellness, entry, garmin, checkIn, verdict, lastNight: lastNight.detail, activities, session, changed };
}
