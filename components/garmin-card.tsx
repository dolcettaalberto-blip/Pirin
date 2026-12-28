import Link from "next/link";
import { authEnabled } from "@/lib/auth";
import { garminConfigured, getGarminRaw, toNight, type GarminNight } from "@/lib/garmin";

const hm = (secs: number | null) => {
  if (secs == null) return "–";
  const mins = Math.round(secs / 60);
  return `${Math.floor(mins / 60)}h${String(mins % 60).padStart(2, "0")}`;
};

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <section className="rounded-2xl bg-surface border border-[var(--hairline)] p-4">
      <h2 className="text-[11px] uppercase tracking-wide text-muted font-semibold">Garmin · last night</h2>
      {children}
    </section>
  );
}

const note = (text: string) => <p className="text-[13px] text-ink-2 leading-snug mt-1">{text}</p>;

export async function GarminCard({ date }: { date: string }) {
  if (!garminConfigured()) return null;
  // Sleep times and stages are never rendered on an open URL.
  if (!authEnabled()) return <Shell>{note("Connected. Add APP_PASSWORD in Railway to show it.")}</Shell>;

  let night: GarminNight;
  try {
    night = toNight(date, await getGarminRaw(date));
  } catch (e) {
    console.error(e);
    return <Shell>{note(e instanceof Error ? e.message : "Garmin unreachable")}</Shell>;
  }
  if (night.asleepSecs == null && night.hrvLastNight == null) {
    return <Shell>{note("No data for last night yet. Sync the watch.")}</Shell>;
  }

  const metrics: [string, string][] = [
    ["Bed", night.bedtime ?? "–"],
    ["Wake", night.wakeTime ?? "–"],
    ["Asleep", hm(night.asleepSecs)],
    ["Deep", hm(night.deepSecs)],
    ["REM", hm(night.remSecs)],
    ["Awake", hm(night.awakeSecs)],
    ["HRV night", night.hrvLastNight?.toString() ?? "–"],
    ["HRV 7d", night.hrvWeekly?.toString() ?? "–"],
    ["Breathing", night.respiration?.toString() ?? "–"],
  ];
  return (
    <Shell>
      <div className="grid grid-cols-3 gap-3 mt-2">
        {metrics.map(([label, value]) => (
          <div key={label} className="flex flex-col items-center">
            <span className="text-lg font-semibold tabular">{value}</span>
            <span className="text-[11px] uppercase tracking-wide text-muted">{label}</span>
          </div>
        ))}
      </div>
      <Link href="/health" className="block mt-3 pt-3 border-t border-[var(--hairline)] text-[13px] text-accent">
        See health trends
      </Link>
    </Shell>
  );
}
