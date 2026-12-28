import Link from "next/link";
import { BloodTests } from "@/components/blood-form";
import { TrendCard } from "@/components/trend-card";
import { authEnabled } from "@/lib/auth";
import { parseBlood } from "@/lib/checkin";
import { addDays, todayIso } from "@/lib/dates";
import { getWellness } from "@/lib/icu";

export const dynamic = "force-dynamic";

export default async function LongTermPage() {
  const today = todayIso();
  const rows = authEnabled() ? await getWellness(addDays(today, -730), today) : null;
  const sorted = [...(rows ?? [])].sort((a, b) => a.id.localeCompare(b.id));
  const yearAgo = addDays(today, -365);
  const series = (key: "vo2max" | "weight") =>
    sorted.flatMap((w) => (w.id >= yearAgo && w[key] ? [{ date: w.id, value: w[key] as number }] : []));
  return (
    <div className="space-y-4">
      <header>
        <Link href="/health" className="text-[13px] text-accent">Back to Health</Link>
        <h1 className="text-xl font-bold mt-1">Long term</h1>
      </header>
      {rows ? (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <TrendCard label="VO2 max" unit="" decimals={0} points={series("vo2max")} />
            <TrendCard label="Weight" unit="kg" decimals={1} points={series("weight")} />
          </div>
          <BloodTests results={sorted.flatMap((w) => parseBlood(w.id, w.comments))} today={today} />
        </>
      ) : (
        <p className="rounded-2xl bg-surface border border-[var(--hairline)] p-4 text-[13px] text-ink-2">
          {authEnabled() ? "intervals.icu is unreachable. Try again in a minute." : "Add APP_PASSWORD in Railway first."}
        </p>
      )}
    </div>
  );
}
