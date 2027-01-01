// Same rule as withOvernight in lib/health.ts: intervals.icu can hold a daytime
// Health Snapshot in hrv/restingHR, so Garmin's overnight values replace it.
export function applyOvernight(wellness, json) {
  const nights = JSON.parse(json || "[]");
  const byDate = new Map(nights.map((n) => [n.date, n]));
  const hasHrv = nights.some((n) => n.hrv != null);
  const hasRhr = nights.some((n) => n.rhr != null);
  return wellness.map((w) => {
    const n = byDate.get(w.id);
    if (!n) return w;
    return { ...w, hrv: hasHrv ? n.hrv : w.hrv, restingHR: hasRhr ? n.rhr : w.restingHR };
  });
}
